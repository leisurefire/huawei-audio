//! Serialize WebView requests; background reads yield at protocol boundaries.
//! Never cancel or retry a foreground write/readback transaction.
use std::{
    any::Any,
    cell::Cell,
    collections::HashMap,
    marker::PhantomData,
    rc::Rc,
    sync::{Arc, Condvar, LazyLock, Mutex},
    time::{Duration, Instant},
};
pub const DEFERRED: &str = "EARPAN_IO_DEFERRED";
const MIN_READ_INTERVAL: Duration = Duration::from_secs(15);
thread_local! {static BACKGROUND:Cell<bool>=const{Cell::new(false)};static YIELDED:Cell<bool>=const{Cell::new(false)};}
struct Cached {
    at: Instant,
    value: Arc<dyn Any + Send + Sync>,
}
#[derive(Default)]
struct State {
    active: bool,
    writers: usize,
    cache: HashMap<String, Cached>,
}
#[derive(Default)]
struct Gate {
    state: Mutex<State>,
    changed: Condvar,
}
static GATE: LazyLock<Gate> = LazyLock::new(Gate::default);
pub struct Guard<'a> {
    gate: &'a Gate,
    _same_thread: PhantomData<Rc<()>>,
}
impl Gate {
    fn enter(&self, write: bool) -> Result<Guard<'_>, String> {
        let deadline = Instant::now() + Duration::from_secs(30);
        let mut s = self.state.lock().unwrap_or_else(|e| e.into_inner());
        if write {
            s.writers += 1;
        }
        while s.active || (!write && s.writers > 0) {
            let remaining = deadline.saturating_duration_since(Instant::now());
            if remaining.is_zero() {
                if write {
                    s.writers -= 1;
                }
                self.changed.notify_all();
                return Err(DEFERRED.into());
            }
            s = self
                .changed
                .wait_timeout(s, remaining)
                .unwrap_or_else(|e| e.into_inner())
                .0;
        }
        if write {
            s.writers -= 1;
        }
        s.active = true;
        BACKGROUND.set(!write);
        YIELDED.set(false);
        Ok(Guard {
            gate: self,
            _same_thread: PhantomData,
        })
    }
    fn checkpoint(&self) -> Result<(), String> {
        if BACKGROUND.get()
            && (YIELDED.get() || self.state.lock().unwrap_or_else(|e| e.into_inner()).writers > 0)
        {
            YIELDED.set(true);
            Err(DEFERRED.into())
        } else {
            Ok(())
        }
    }
    fn invalidate(&self, id: &str) {
        self.state
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .cache
            .retain(|key, _| key.starts_with("battery:") || !key.ends_with(&format!(":{id}")));
    }
    fn retain_connected(&self, ids: &[&str]) {
        self.state
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .cache
            .retain(|key, c| {
                c.at.elapsed() < MIN_READ_INTERVAL
                    && (key.starts_with("battery:")
                        || key
                            .rsplit_once(':')
                            .is_some_and(|(_, id)| ids.contains(&id)))
            });
    }
    fn read<T: Clone + Send + Sync + 'static>(
        &self,
        key: String,
        operation: impl FnOnce() -> Result<T, String>,
    ) -> Result<T, String> {
        if key.starts_with("battery:") {
            let s = self.state.lock().unwrap_or_else(|e| e.into_inner());
            if let Some(value) = s
                .cache
                .get(&key)
                .filter(|c| c.at.elapsed() < MIN_READ_INTERVAL)
                .and_then(|c| c.value.downcast_ref::<Result<T, String>>())
            {
                return value.clone();
            }
        }
        let _guard = self.enter(false)?;
        self.sample(key, operation)
    }
    fn sample<T: Clone + Send + Sync + 'static>(
        &self,
        key: String,
        operation: impl FnOnce() -> Result<T, String>,
    ) -> Result<T, String> {
        {
            let mut s = self.state.lock().unwrap_or_else(|e| e.into_inner());
            s.cache.retain(|_, c| c.at.elapsed() < MIN_READ_INTERVAL);
            if let Some(value) = s
                .cache
                .get(&key)
                .and_then(|c| c.value.downcast_ref::<Result<T, String>>())
            {
                return value.clone();
            }
        }
        let started=Instant::now();
        let result = operation();
        // Queue keys end in a Bluetooth address; log only the fixed operation prefix.
        let operation=match key.split(':').next().unwrap_or("") {
            "battery"=>"battery", "reading"=>"reading", "probe_supported"=>"probe_supported",
            "probe_features"=>"probe_features", "probe_studio"=>"probe_studio",
            "refresh_freeclip_connections"=>"freeclip_connections", "refresh_studio_connections"=>"studio_connections", _=>"other",
        };
        crate::diagnostics::record("device_read",serde_json::json!({"operation":operation,"elapsedMs":started.elapsed().as_millis(),"success":result.is_ok(),"failure":result.as_ref().err().map(|e|crate::diagnostics::failure(e))}));
        if !key.starts_with("battery:") {
            self.checkpoint()?;
        }
        if !result
            .as_ref()
            .err()
            .is_some_and(|e| e.contains(DEFERRED) || e.contains("操作正在进行"))
        {
            self.state
                .lock()
                .unwrap_or_else(|e| e.into_inner())
                .cache
                .insert(
                    key,
                    Cached {
                        at: Instant::now(),
                        value: Arc::new(result.clone()),
                    },
                );
        }
        self.checkpoint()?;
        result
    }
    fn fresh<T: Clone + Send + Sync + 'static>(
        &self, key: String, operation: impl FnOnce() -> Result<T, String>,
    ) -> Result<T, String> {
        let _guard = self.enter(false)?;
        // Recovery must observe a transition, not replay a cached pre-transition
        // list (or error). Evict only this query after taking the queue slot.
        self.state.lock().unwrap_or_else(|e| e.into_inner()).cache.remove(&key);
        self.sample(key, operation)
    }
}
impl Drop for Guard<'_> {
    fn drop(&mut self) {
        BACKGROUND.set(false);
        YIELDED.set(false);
        self.gate
            .state
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .active = false;
        self.gate.changed.notify_all();
    }
}
pub fn foreground(id: &str) -> Result<Guard<'static>, String> {
    let guard = GATE.enter(true)?;
    GATE.invalidate(id);
    Ok(guard)
}
pub fn retain_connected(ids: &[&str]) {
    GATE.retain_connected(ids);
}
pub fn read<T: Clone + Send + Sync + 'static>(
    key: String,
    operation: impl FnOnce() -> Result<T, String>,
) -> Result<T, String> {
    GATE.read(key, operation)
}
pub fn fresh_peer_read<T: Clone + Send + Sync + 'static>(
    key: String, operation: impl FnOnce() -> Result<T, String>,
) -> Result<T, String> {
    if !key.starts_with("refresh_studio_connections:") && !key.starts_with("refresh_freeclip_connections:") {
        return Err("仅允许设备连接列表执行新鲜回读".into());
    }
    GATE.fresh(key, operation)
}
// Called inside an already serialized background transaction. Foreground
// verification and explicit CLI diagnostics always use a fresh hardware read.
pub fn battery(
    id: &str,
    operation: impl FnOnce() -> Result<crate::bluetooth::Reading, String>,
) -> Result<crate::bluetooth::Reading, String> {
    if BACKGROUND.get() {
        GATE.sample(format!("battery:{id}"), operation)
    } else {
        operation()
    }
}
pub fn checkpoint() -> Result<(), String> {
    GATE.checkpoint()
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn peer_recovery_reads_fresh_without_evicting_battery_or_other_devices() {
        let gate=Gate::default();
        assert_eq!(gate.read("battery:a".into(),||Ok(80u8)),Ok(80));
        assert_eq!(gate.read("refresh_studio_connections:b".into(),||Ok(7u8)),Ok(7));
        assert!(gate.read::<u8>("refresh_studio_connections:a".into(),||Err("temporary".into())).is_err());
        assert_eq!(gate.fresh("refresh_studio_connections:a".into(),||Ok(1u8)),Ok(1));
        assert_eq!(gate.fresh("refresh_studio_connections:a".into(),||Ok(9u8)),Ok(9));
        assert_eq!(gate.read::<u8>("refresh_studio_connections:a".into(),||panic!("reuse refreshed list")),Ok(9));
        assert_eq!(gate.read::<u8>("battery:a".into(),||panic!("preserve battery cooldown")),Ok(80));
        assert_eq!(gate.read::<u8>("refresh_studio_connections:b".into(),||panic!("preserve other device")),Ok(7));
        assert!(fresh_peer_read::<u8>("battery:a".into(),||panic!("not permitted")).is_err());
    }
    use std::{
        sync::{
            atomic::{AtomicUsize, Ordering},
            mpsc,
        },
        thread,
    };
    #[test]
    fn identical_reads_share_result_and_invalidation_is_device_scoped() {
        let gate = Gate::default();
        let reads = AtomicUsize::new(0);
        for _ in 0..2 {
            assert_eq!(
                gate.read(
                    "probe:a".into(),
                    || Ok(reads.fetch_add(1, Ordering::SeqCst))
                ),
                Ok(0)
            );
        }
        assert_eq!(reads.load(Ordering::SeqCst), 1);
        gate.invalidate("b");
        assert_eq!(
            gate.read::<usize>("probe:a".into(), || panic!(
                "another device must not evict this snapshot"
            )),
            Ok(0)
        );
        gate.invalidate("a");
        assert_eq!(
            gate.read(
                "probe:a".into(),
                || Ok(reads.fetch_add(1, Ordering::SeqCst))
            ),
            Ok(1)
        );
    }
    #[test]
    fn shared_read_pool_enforces_interval_then_allows_new_sample() {
        let gate = Gate::default();
        assert_eq!(gate.read("probe:a".into(), || Ok(1u8)), Ok(1));
        gate.state
            .lock()
            .unwrap()
            .cache
            .get_mut("probe:a")
            .unwrap()
            .at = Instant::now() - Duration::from_secs(14);
        assert_eq!(
            gate.read::<u8>("probe:a".into(), || panic!("minimum interval")),
            Ok(1)
        );
        gate.state
            .lock()
            .unwrap()
            .cache
            .get_mut("probe:a")
            .unwrap()
            .at = Instant::now() - Duration::from_secs(16);
        assert_eq!(gate.read("probe:a".into(), || Ok(2u8)), Ok(2));
    }
    #[test]
    fn concurrent_windows_share_one_in_flight_read() {
        let gate = Arc::new(Gate::default());
        let a = gate.clone();
        let b = gate.clone();
        let (started, wait) = mpsc::channel();
        let (release, blocked) = mpsc::channel();
        let first = thread::spawn(move || {
            a.read("probe:a".into(), || {
                started.send(()).unwrap();
                blocked.recv_timeout(Duration::from_secs(2)).unwrap();
                Ok(42u8)
            })
        });
        wait.recv_timeout(Duration::from_secs(2)).unwrap();
        let second = thread::spawn(move || {
            b.read::<u8>("probe:a".into(), || panic!("duplicate hardware read"))
        });
        release.send(()).unwrap();
        assert_eq!(first.join().unwrap(), Ok(42));
        assert_eq!(second.join().unwrap(), Ok(42));
    }
    #[test]
    fn rapid_reconnect_and_setting_changes_do_not_bypass_battery_cooldown() {
        let gate = Gate::default();
        assert_eq!(gate.read("battery:a".into(), || Ok(42u8)), Ok(42));
        assert_eq!(gate.read("probe:a".into(), || Ok(1u8)), Ok(1));
        gate.retain_connected(&[]);
        gate.invalidate("a");
        assert_eq!(
            gate.read::<u8>("battery:a".into(), || panic!(
                "opening case again must reuse battery"
            )),
            Ok(42)
        );
        assert_eq!(gate.read("probe:a".into(), || Ok(2u8)), Ok(2));
        gate.state
            .lock()
            .unwrap()
            .cache
            .get_mut("battery:a")
            .unwrap()
            .at = Instant::now() - Duration::from_secs(16);
        assert_eq!(gate.read("battery:a".into(), || Ok(41u8)), Ok(41));
    }
    #[test]
    fn waiting_write_preempts_background_at_boundary_and_runs_once() {
        let gate = Arc::new(Gate::default());
        let read = gate.enter(false).unwrap();
        let clone = gate.clone();
        let (tx, rx) = mpsc::channel();
        let writer = thread::spawn(move || {
            let _write = clone.enter(true).unwrap();
            assert!(clone.checkpoint().is_ok());
            tx.send(()).unwrap();
        });
        let deadline = Instant::now() + Duration::from_secs(2);
        while gate.state.lock().unwrap().writers == 0 {
            assert!(Instant::now() < deadline);
            thread::yield_now();
        }
        assert_eq!(gate.checkpoint(), Err(DEFERRED.into()));
        assert!(rx.try_recv().is_err());
        drop(read);
        rx.recv_timeout(Duration::from_secs(2)).unwrap();
        writer.join().unwrap();
        assert_eq!(gate.read("next".into(), || Ok(7)), Ok(7));
    }
    #[test]
    fn failed_reads_observe_cooldown_and_preemption_does_not_poison_the_pool() {
        let gate = Gate::default();
        assert!(gate
            .read::<u8>("x".into(), || Err("timeout".into()))
            .is_err());
        assert!(gate
            .read::<u8>("x".into(), || panic!("repeated request during cooldown"))
            .is_err());
        assert!(gate
            .read::<u8>("y".into(), || Err(DEFERRED.into()))
            .is_err());
        assert_eq!(gate.read("y".into(), || Ok(2u8)), Ok(2));
    }
}
