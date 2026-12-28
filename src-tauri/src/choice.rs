//! HONOR CHOICE X5 / X5 Pro. The SPP framing is shared, the queries are not.
//! No product identity, firmware, Huawei event subscription or write capability.
use super::{Control, Fields, Profile, Reading, Session, Snapshot, State};
use crate::{device_io, events, protocol};
use std::time::{Duration, Instant};

const BATTERY: [u8; 2] = [1, 8];
const CHANGED: [u8; 2] = [1, 0x27];
const ANC: [u8; 2] = [0x2b, 0x2a];

fn decode_battery(fields: &Fields, pro: bool) -> Result<Reading, String> {
    let invalid = "未取得有效的荣耀亲选电量数据";
    let values = fields.get(&2).filter(|v| v.len() == 3).ok_or(invalid)?;
    let mut battery = [None; 4];
    for (slot, raw) in battery[1..].iter_mut().zip(values) {
        let value = if pro { raw & 0x7f } else { *raw };
        // Missing or out-of-range components must not cause low-battery alerts.
        *slot = (1..=100).contains(&value).then_some(value);
    }
    if battery.iter().all(Option::is_none) {
        return Err(invalid.into());
    }
    let charging = fields
        .get(&3)
        .filter(|v| v.len() == 3 && v.iter().all(|&b| b <= 1 || (pro && b == 2)))
        .map(|v| v.iter().any(|&b| b != 0));
    Ok(Reading {
        model: String::new(),
        firmware: String::new(),
        appearance: None,
        battery,
        charging,
        eq: None,
        presets: vec![],
        sampled: events::now(),
    })
}

fn battery_response(
    pro: bool,
    mut next: impl FnMut() -> Result<([u8; 2], Fields), String>,
) -> Result<Reading, String> {
    for _ in 0..20 {
        let (cmd, fields) = next()?;
        if cmd == BATTERY || cmd == CHANGED {
            return decode_battery(&fields, pro);
        }
    }
    Err("未取得有效的荣耀亲选电量数据".into())
}

fn battery(id: &str, p: &Profile, link: &mut Option<Session>) -> Result<Reading, String> {
    device_io::battery(id, || {
        let s = Session::open_profile(id, p.port, p.settle_ms)?;
        device_io::checkpoint()?;
        s.send(&protocol::query(BATTERY, &[]))?;
        let deadline = Instant::now() + Duration::from_secs(5);
        let reading = battery_response(p.kind == "choicex5pro", || s.next(deadline))?;
        *link = Some(s);
        Ok(reading)
    })
}

pub(super) fn read(id: &str, p: &Profile) -> Result<Reading, String> {
    battery(id, p, &mut None)
}

fn snapshot(reading: Reading, result: Result<Fields, String>) -> Snapshot {
    let mode = result
        .as_ref()
        .ok()
        .and_then(|f| f.get(&1))
        .and_then(|v| v.last())
        .copied()
        .filter(|&v| v <= 2);
    let error = if mode.is_some() {
        None
    } else {
        Some(
            result
                .err()
                .unwrap_or_else(|| "未取得有效的荣耀亲选降噪模式".into()),
        )
    };
    // Keep only the documented mode, never infer a Huawei ANC level.
    let fields = mode
        .map(|v| Fields::from([(1, vec![v])]))
        .unwrap_or_default();
    Snapshot {
        reading,
        identity_verified: false,
        states: vec![State {
            key: "anc".into(),
            fields,
            error,
        }],
        controls: vec![Control {
            key: "anc_mode".into(),
            value: mode,
            options: vec![],
        }],
        peers: vec![],
        peers_complete: false,
        peers_error: None,
    }
}

pub(super) fn probe(id: &str, p: &Profile) -> Result<Snapshot, String> {
    let mut link = None;
    let reading = battery(id, p, &mut link)?;
    let result = link
        .map(Ok)
        .unwrap_or_else(|| Session::open_profile(id, p.port, p.settle_ms))
        .and_then(|s| s.read(ANC, &[]));
    Ok(snapshot(reading, result))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::catalog::by_name;

    #[test]
    fn exact_routes_never_authorize_writes_or_invent_identity() {
        for name in ["HONOR CHOICE Earbuds X5", "honor choice earbuds x5 pro"] {
            let p = by_name(name).unwrap();
            assert!(p.choice() && p.extended() && p.resource_ids.is_empty());
            assert_eq!(p.port, 0);
            assert!(crate::supported::identify("unused", p).is_err());
            let reading = decode_battery(&[(2, vec![71, 63, 255])].into(), false).unwrap();
            for raw in [vec![2], vec![0, 2]] {
                let s = snapshot(reading.clone(), Ok([(1, raw)].into()));
                assert!(
                    !s.identity_verified
                        && s.reading.model.is_empty()
                        && s.reading.firmware.is_empty()
                );
                assert_eq!(s.controls[0].value, Some(2));
                assert!(s.controls[0].options.is_empty());
                assert!(
                    crate::supported::plan(p, &s.states[0], true, "anc_mode", 1, 2, None).is_err()
                );
            }
            let s = snapshot(reading, Ok([(1, vec![9])].into()));
            assert!(s.states[0].error.is_some() && s.controls[0].value.is_none());
            assert_eq!(s.reading.battery, [None, Some(71), Some(63), None]);
        }
        for name in [
            "HONOR Earbuds X5",
            "HONOR CHOICE Earbuds X5e",
            "HONOR Earbuds 3 Pro",
            "MOECEN",
        ] {
            assert!(by_name(name).is_none());
        }
    }

    #[test]
    fn tagless_requests_and_both_reply_types_are_bounded() {
        for cmd in [BATTERY, ANC] {
            let request = protocol::query(cmd, &[]);
            assert_eq!(&request[..6], &[0x5a, 0, 3, 0, cmd[0], cmd[1]]);
            assert_eq!(request.len(), 8);
        }
        for cmd in [BATTERY, CHANGED] {
            let frame = protocol::frame(cmd, &[(2, vec![0x80 | 81, 0, 60]), (3, vec![0, 2, 0])]);
            let mut replies = [protocol::frame(ANC, &[]), frame].into_iter();
            let r = battery_response(true, || protocol::parse(&replies.next().unwrap())).unwrap();
            assert_eq!(r.battery, [None, Some(81), None, Some(60)]);
            assert_eq!(r.charging, Some(true));
        }
        for data in [vec![], vec![1, 2], vec![255, 0, 101]] {
            assert!(decode_battery(&[(2, data)].into(), false).is_err());
        }
        let mut count = 0;
        assert!(battery_response(false, || {
            count += 1;
            Ok((ANC, Fields::new()))
        })
        .is_err());
        assert_eq!(count, 20);
    }
}
