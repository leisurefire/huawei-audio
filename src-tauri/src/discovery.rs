//! Serialize explicit scans with the periodic poll. Both must update the same
//! baseline so even a transient manual scan error is cleared by the next poll.
use crate::{
    bluetooth::{self, Device},
    device_io, diagnostics,
};
use std::sync::Mutex;
use tauri::Emitter;

type Inventory = Result<Vec<Device>, String>;
static LAST: Mutex<Option<Inventory>> = Mutex::new(None);

fn publish(last: &mut Option<Inventory>, result: &Inventory, send: impl FnOnce() -> bool) {
    if last.as_ref() != Some(result) {
        // If delivery failed, retry even if the next result returns to the old state.
        *last = send().then(|| result.clone());
    }
}

pub fn scan(app: &tauri::AppHandle) -> Inventory {
    let mut last = LAST.lock().unwrap_or_else(|e| e.into_inner());
    let result = bluetooth::devices();
    if let Ok(ds) = &result {
        device_io::retain_connected(
            &ds.iter()
                .filter(|d| d.connected)
                .map(|d| d.id.as_str())
                .collect::<Vec<_>>(),
        );
    }
    publish(&mut last, &result, || {
        let summary = match &result {
            Ok(ds) => {
                serde_json::json!({"success":true,"devices":ds.iter().map(|d|serde_json::json!({"kind":d.kind,"connected":d.connected})).collect::<Vec<_>>()})
            }
            Err(e) => serde_json::json!({"success":false,"failure":diagnostics::failure(e)}),
        };
        diagnostics::record("bluetooth_inventory", summary);
        app.emit("devices", &result).is_ok()
    });
    result
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn stable_polls_are_silent_but_recovery_identity_and_reconnect_are_visible() {
        let mut last = None;
        let mut sent = 0;
        let mut poll = |result: Inventory| {
            publish(&mut last, &result, || {
                sent += 1;
                true
            })
        };
        let device = |id: &str, connected| {
            Ok(vec![Device {
                id: id.into(),
                name: "HUAWEI FreeClip".into(),
                kind: "freeclip".into(),
                connected,
            }])
        };
        for _ in 0..721 {
            poll(device("A", true));
        }
        assert_eq!(sent, 1);
        for result in [
            Err("adapter".into()),
            Err("adapter".into()),
            device("A", true),
            device("B", true),
            device("B", false),
            device("B", true),
            Ok(vec![]),
        ] {
            publish(&mut last, &result, || {
                sent += 1;
                true
            });
        }
        assert_eq!(sent, 7);
        publish(&mut last, &device("C", true), || false);
        publish(&mut last, &Ok(vec![]), || {
            sent += 1;
            true
        });
        assert_eq!(sent, 8);
    }
}
