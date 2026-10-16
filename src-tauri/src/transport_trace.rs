//! Explicit CLI diagnostics only; no addresses, names or response payloads.
use std::{sync::Mutex,time::Instant};
static TRACE:Mutex<(Option<Instant>,Vec<serde_json::Value>)>=Mutex::new((None,Vec::new()));
pub fn start(){if let Ok(mut trace)=TRACE.lock(){*trace=(Some(Instant::now()),Vec::new())}}
pub fn record(event:&str,detail:String){if let Ok(mut trace)=TRACE.lock(){if let Some(start)=trace.0{if trace.1.len()<256{trace.1.push(serde_json::json!({"elapsedMs":start.elapsed().as_millis(),"event":event,"detail":detail}));}}}}
pub fn write(path:&str,result:&impl serde::Serialize){
 let mut value=serde_json::to_value(result).expect("诊断编码失败");
 if let Ok(trace)=TRACE.lock(){value["transportTrace"]=serde_json::json!(trace.1)}
 std::fs::write(path,serde_json::to_vec_pretty(&value).unwrap()).expect("诊断文件写入失败");
}
