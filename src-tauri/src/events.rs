//! Bounded, read-only event mailbox. Only identity-validated sessions publish.
use crate::protocol::Fields;
use serde::Serialize;
use std::{collections::VecDeque, sync::Mutex, time::{SystemTime, UNIX_EPOCH}};

pub fn now() -> u64 { SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_millis() as u64 }
pub fn charging(fields: &Fields) -> Option<bool> {
    let values = fields.get(&3)?;
    if values.is_empty() || !values.iter().all(|v| *v <= 1) { return None }
    Some(values.contains(&1))
}
pub fn battery(fields: &Fields, tws: bool) -> [Option<u8>; 4] {
    let mut out = [None; 4];
    if let Some(v) = fields.get(&1).filter(|v| v.len() == 1) { out[0] = (v[0] <= 100).then_some(v[0]); }
    if tws { if let Some(v) = fields.get(&2).filter(|v| v.len() == 3) {
        for i in 0..3 { out[i+1] = (v[i] <= 100).then_some(v[i]); }
    }}
    out
}
#[derive(Clone, Serialize, Debug)]
pub struct DeviceEvent {
    pub sequence: u64, pub id: String, pub model: String, pub sampled: u64,
    pub battery: Option<[Option<u8>; 4]>, pub charging: Option<bool>,
    pub anc: Option<crate::studio::Anc>, pub in_ear: Option<u8>, pub peers_changed: bool,
}
fn decode(id: &str, model: &str, cmd: [u8;2], fields: &Fields) -> Option<DeviceEvent> {
    if !["BTFT0017", "BTFM0001"].contains(&model) { return None }
    let mut event = DeviceEvent { sequence: 0, id: id.into(), model: model.into(), sampled: now(), battery: None, charging: None, anc: None, in_ear: None, peers_changed: false };
    match cmd {
        [1, 0x27] => {
            let values = battery(fields, model == "BTFT0017");
            if values.iter().any(Option::is_some) { event.battery = Some(values); }
            event.charging = charging(fields);
            if event.battery.is_none() && event.charging.is_none() { return None }
        },
        [0x2b, 0x2a] if model == "BTFM0001" => {
            event.anc = crate::studio::decode_anc(fields).filter(|a| a.mode <= 2 && (a.mode == 0 || (a.mode == 1 && a.level <= 3) || (a.mode == 2 && [1,2].contains(&a.level))));
            event.anc.as_ref()?;
        },
        [0x2b, 3] if model == "BTFT0017" => {
            let value = fields.get(&8).or_else(|| fields.get(&9))?;
            if value.len() != 1 || value[0] > 1 { return None }
            event.in_ear = Some(value[0]);
        },
        [0x2b, 0x36] => event.peers_changed = true,
        _ => return None,
    }
    Some(event)
}
#[derive(Default)]
struct Mailbox { sequence: u64, events: VecDeque<DeviceEvent> }
#[derive(Serialize)]
pub struct Batch { pub cursor: u64, pub events: Vec<DeviceEvent> }
impl Mailbox {
    fn push(&mut self, mut event: DeviceEvent) {
        self.sequence += 1; event.sequence = self.sequence;
        self.events.push_back(event);
        while self.events.len() > 128 { self.events.pop_front(); }
    }
    fn since(&self, after: Option<u64>) -> Batch {
        let mut batch = Batch { cursor: self.sequence, events: vec![] };
        if let Some(n) = after.filter(|n| *n < self.sequence) {
            let time = now();
            batch.events.extend(self.events.iter().filter(|e| e.sequence > n && time.saturating_sub(e.sampled) <= 60_000).cloned());
        }
        batch
    }
}
static MAILBOX: Mutex<Mailbox> = Mutex::new(Mailbox { sequence: 0, events: VecDeque::new() });
static WAKE: std::sync::OnceLock<Box<dyn Fn() + Send + Sync>> = std::sync::OnceLock::new();
pub fn on_change(wake: impl Fn() + Send + Sync + 'static) {
    let _ = WAKE.set(Box::new(wake));
}
pub fn capture(id: &str, model: &str, cmd: [u8;2], fields: &Fields) {
    let Some(event) = decode(id, model, cmd, fields) else { return };
    if let Ok(mut mailbox) = MAILBOX.lock() { mailbox.push(event); }
    // Broadcast only a wake-up, outside the lock. Each window owns its cursor.
    if let Some(wake) = WAKE.get() { wake(); }
}
pub fn since(after: Option<u64>) -> Batch { MAILBOX.lock().map(|m| m.since(after)).unwrap_or(Batch { cursor: after.unwrap_or(0), events: vec![] }) }

#[cfg(test)] mod tests {
    use super::*;
    #[test] fn charging_is_optional_and_strict() {
        for (values, expected) in [(vec![],None),(vec![0],Some(false)),(vec![0,1,0],Some(true)),(vec![1,255],None),(vec![2],None)] { assert_eq!(charging(&[(3,values)].into()),expected); }
        assert_eq!(charging(&Fields::new()),None);
    }
    #[test] fn partial_battery_and_model_boundaries() {
        let fields: Fields = [(1,vec![101]),(2,vec![20,255,80]),(3,vec![1])].into();
        let e=decode("fixture","BTFT0017",[1,0x27],&fields).unwrap(); assert_eq!(e.battery,Some([None,Some(20),None,Some(80)])); assert_eq!(e.charging,Some(true));
        assert!(decode("fixture","unknown",[1,0x27],&fields).is_none());
        assert_eq!(decode("fixture","BTFM0001",[1,0x27],&fields).unwrap().battery,None);
        assert!(decode("fixture","BTFM0001",[0x2b,3],&[(8,vec![1])].into()).is_none());
        assert!(decode("fixture","BTFT0017",[0x2b,3],&[(8,vec![7])].into()).is_none());
    }
    #[test] fn valid_anc_and_peer_events_only() {
        assert!(decode("fixture","BTFM0001",[0x2b,0x2a],&[(1,vec![3,2])].into()).is_none());
        assert_eq!(decode("fixture","BTFM0001",[0x2b,0x2a],&[(1,vec![3,1])].into()).unwrap().anc.unwrap().level,3);
        assert!(decode("fixture","BTFT0017",[0x2b,0x36],&Fields::new()).unwrap().peers_changed);
    }
    #[test] fn mailbox_is_bounded_non_destructive_and_does_not_replay_initial_history() {
        let mut m=Mailbox::default(); for _ in 0..140 { m.push(decode("fixture","BTFT0017",[0x2b,0x36],&Fields::new()).unwrap()); }
        assert_eq!(m.events.len(),128); assert!(m.since(None).events.is_empty());
        assert_eq!(m.since(Some(138)).events.len(),2); assert_eq!(m.since(Some(138)).events.len(),2); assert!(m.since(Some(140)).events.is_empty());
    }
}
