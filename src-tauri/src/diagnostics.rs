//! Opt-in, bounded local diagnostics. Callers pass metadata, never device payloads.
use serde::Serialize;
use serde_json::{json, Value};
use std::{fs, io::Write, path::PathBuf, sync::{LazyLock, Mutex}, time::{Instant, SystemTime, UNIX_EPOCH}};

const LIMIT: u64 = 1024 * 1024;
const FILES: usize = 3;
static LOGGER: LazyLock<Mutex<Option<Logger>>> = LazyLock::new(|| Mutex::new(None));

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Status {
    enabled: bool,
    directory: String,
    bytes: u64,
    max_bytes: u64,
    last_error: Option<String>,
}
struct Logger {
    root: PathBuf,
    enabled: bool,
    error: Option<String>,
    start: Instant,
    run: String,
    limit: u64,
}
fn now() -> u64 { SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_millis() as u64 }
fn io_error(e: std::io::Error) -> String { format!("本地日志无法读写，请检查目录权限或磁盘空间（系统错误 {:?}）", e.raw_os_error()) }
impl Logger {
    fn load(root: PathBuf, limit: u64) -> Self {
        let (enabled,error)=match fs::read(root.join("enabled")) {
            Ok(v)=>(v==b"enabled",None),
            Err(e) if e.kind()==std::io::ErrorKind::NotFound=>(false,None),
            Err(e)=>(false,Some(io_error(e))),
        };
        Self { root, enabled, error, start:Instant::now(), run:format!("{}-{}", now(), std::process::id()), limit }
    }
    fn file(&self, n:usize)->PathBuf { self.root.join(format!("diagnostics-{n}.jsonl")) }
    fn status(&self)->Status {
        Status { enabled:self.enabled, directory:self.root.to_string_lossy().into_owned(), bytes:(0..FILES).filter_map(|i|fs::metadata(self.file(i)).ok().map(|m|m.len())).sum(), max_bytes:self.limit*FILES as u64, last_error:self.error.clone() }
    }
    fn append(&mut self, event:&str, data:Value)->std::io::Result<()> {
        if !self.enabled {return Ok(())}
        let mut line=serde_json::to_vec(&json!({"schema":1,"timestampMs":now(),"elapsedMs":self.start.elapsed().as_millis(),"run":self.run,"pid":std::process::id(),"thread":format!("{:?}",std::thread::current().id()),"version":env!("CARGO_PKG_VERSION"),"build":option_env!("EARPAN_BUILD_REVISION").unwrap_or("development"),"event":event,"data":data}))?;
        // A programming mistake must not allow unbounded payloads into the log.
        if line.len()>4096 {return Err(std::io::Error::new(std::io::ErrorKind::InvalidData,"diagnostic event exceeds metadata limit"))}
        line.push(b'\n');
        fs::create_dir_all(&self.root)?;
        let len=match fs::metadata(self.file(0)) {Ok(m)=>m.len(),Err(e) if e.kind()==std::io::ErrorKind::NotFound=>0,Err(e)=>return Err(e)};
        if len+line.len() as u64>self.limit {
            for i in (1..FILES).rev() {
                match fs::remove_file(self.file(i)) {Ok(())=>(),Err(e) if e.kind()==std::io::ErrorKind::NotFound=>(),Err(e)=>return Err(e)};
                match fs::rename(self.file(i-1),self.file(i)) {Ok(())=>(),Err(e) if e.kind()==std::io::ErrorKind::NotFound=>(),Err(e)=>return Err(e)};
            }
        }
        let mut file=fs::OpenOptions::new().create(true).append(true).open(self.file(0))?;
        file.write_all(&line)?;
        file.flush()
    }
    fn record(&mut self,event:&str,data:Value) {
        if !self.enabled {return}
        if let Err(e)=self.append(event,data) {self.error=Some(io_error(e));}
    }
    fn set(&mut self,enabled:bool)->Result<Status,String> {
        // Persist before accepting the change. No records can race a successful disable.
        let result=if enabled {fs::create_dir_all(&self.root).and_then(|_|fs::write(self.root.join("enabled"),b"enabled"))} else {
            match fs::remove_file(self.root.join("enabled")) {Err(e) if e.kind()==std::io::ErrorKind::NotFound=>Ok(()),other=>other}
        };
        if let Err(e)=result {let message=io_error(e);self.error=Some(message.clone());return Err(message)}
        self.enabled=enabled;
        self.error=None;
        if enabled {self.record("logging_enabled",environment());}
        Ok(self.status())
    }
}
fn environment()->Value {
    use winreg::{RegKey,enums::HKEY_LOCAL_MACHINE};
    let build=RegKey::predef(HKEY_LOCAL_MACHINE).open_subkey("SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion").ok().and_then(|key|key.get_value::<String,_>("CurrentBuildNumber").ok());
    json!({"os":"windows","arch":std::env::consts::ARCH,"windowsBuild":build,"autostart":std::env::args().any(|a|a=="--autostart")})
}
pub fn init() {
    if crate::UI_PREVIEW.load(std::sync::atomic::Ordering::Relaxed) {return}
    if let Some(local)=std::env::var_os("LOCALAPPDATA") {
        let mut logger=Logger::load(PathBuf::from(local).join("dev.leisure.huawei-audio").join("diagnostics"),LIMIT);
        logger.record("app_started",environment());
        *LOGGER.lock().unwrap_or_else(|e|e.into_inner())=Some(logger);
    }
}
pub fn record(event:&str,data:Value) {
    if let Some(logger)=LOGGER.lock().unwrap_or_else(|e|e.into_inner()).as_mut() {logger.record(event,data);}
}
// Never serialize arbitrary OS/device errors: they may contain user paths or names.
pub fn failure(error:&str)->Value {
    let wsa=error.split_once("WSA ").and_then(|(_,s)|s.split(|c:char|!c.is_ascii_digit()).next()).and_then(|s|s.parse::<u32>().ok());
    let category=if wsa.is_some(){"winsock"}else if error.contains("超时")||error.contains("超过4秒"){"timeout"}else if error.contains("EARPAN_IO_DEFERRED")||error.contains("操作正在进行"){"deferred"}else if error.contains("控制通道正在使用"){"control_lease"}else if error.contains("已关闭"){"peer_closed"}else if error.contains("身份")||error.contains("型号"){"identity"}else if error.contains("回读"){"readback_unconfirmed"}else{"failed"};
    json!({"category":category,"wsa":wsa})
}
pub fn status()->Result<Status,String> {
    LOGGER.lock().unwrap_or_else(|e|e.into_inner()).as_ref().map(Logger::status).ok_or("此环境未启用本地诊断服务".into())
}
pub fn set(enabled:bool)->Result<Status,String> {
    LOGGER.lock().unwrap_or_else(|e|e.into_inner()).as_mut().ok_or("此环境未启用本地诊断服务")?.set(enabled)
}
pub fn open_directory()->Result<(),String> {
    let guard=LOGGER.lock().unwrap_or_else(|e|e.into_inner());
    let logger=guard.as_ref().ok_or("此环境未启用本地诊断服务")?;
    fs::create_dir_all(&logger.root).map_err(io_error)?;
    // Only the app-owned directory is accepted, never a path from the WebView.
    std::process::Command::new("explorer.exe").arg(&logger.root).spawn().map_err(io_error)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test] fn error_metadata_does_not_leak_identifiers_or_paths() {
        let result=failure("private device AABBCCDDEEFF C:\\Users\\Someone (WSA 10048)").to_string();
        assert!(result.contains("10048"));assert!(!result.contains("Someone"));assert!(!result.contains("AABB"));
        assert_eq!(failure("unknown private text"),json!({"category":"failed","wsa":null}));
    }
    fn fixture()->PathBuf {
        static NEXT:std::sync::atomic::AtomicU64=std::sync::atomic::AtomicU64::new(0);
        let root=PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../work/runs").join(format!("{}-diagnostics-test-{}-{}",now(),std::process::id(),NEXT.fetch_add(1,std::sync::atomic::Ordering::Relaxed)));
        fs::create_dir_all(&root).unwrap();
        fs::write(root.join("manifest.json"),json!({"owner":"cargo test","task":"local diagnostics fixtures","createdAtUnixMs":now(),"expiresAtUnixMs":now()+14*86400000u64}).to_string()).unwrap();root
    }
    #[test] fn opt_in_persists_and_disable_stops_writes() {
        let root=fixture().join("logs");let mut log=Logger::load(root.clone(),LIMIT);
        log.record("disabled",json!({}));assert!(!root.exists());
        assert!(log.set(true).unwrap().enabled);log.record("connect",json!({"wsa":10048}));
        assert!(Logger::load(root.clone(),LIMIT).enabled);
        log.set(false).unwrap();let bytes=fs::read(log.file(0)).unwrap();log.record("must_not_write",json!({}));assert_eq!(bytes,fs::read(log.file(0)).unwrap());
        assert!(!Logger::load(root,LIMIT).enabled);
    }
    #[test] fn rotation_bounds_storage_and_keeps_newest_complete_json() {
        let mut log=Logger::load(fixture().join("logs"),1024);log.set(true).unwrap();
        for i in 0..100 {log.record("sequence",json!({"n":i}));}
        assert!(log.error.is_none());assert!(log.status().bytes<=3*1024);
        for i in 0..FILES {for line in fs::read_to_string(log.file(i)).unwrap().lines(){serde_json::from_str::<Value>(line).unwrap();}}
        assert!(fs::read_to_string(log.file(0)).unwrap().contains("\"n\":99"));
    }
    #[test] fn filesystem_failure_is_visible_and_does_not_claim_enabled() {
        let root=fixture().join("blocked");fs::write(&root,b"not a directory").unwrap();let mut log=Logger::load(root,LIMIT);
        assert!(log.set(true).is_err());assert!(!log.status().enabled);assert!(log.status().last_error.is_some());
    }
    #[test] fn oversized_records_are_rejected_and_write_failure_is_reported() {
        let mut log=Logger::load(fixture().join("logs"),LIMIT);log.set(true).unwrap();
        let before=log.status().bytes;log.record("bad",json!({"payload":"x".repeat(5000)}));assert!(log.error.is_some());assert_eq!(before,log.status().bytes);
        fs::remove_file(log.file(0)).unwrap();fs::create_dir(log.file(0)).unwrap();log.record("failure",json!({}));assert!(log.status().last_error.is_some());
    }
}
