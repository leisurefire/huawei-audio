use crate::protocol::{self, Fields};
use serde::Serialize;
use std::{
    mem::size_of,
    time::{Duration, Instant},
};
use windows_sys::Win32::{Devices::Bluetooth::*, Foundation::{GetLastError,CloseHandle,ERROR_NO_MORE_ITEMS,ERROR_ACCESS_DENIED}, Networking::WinSock::*};
#[derive(Clone, Serialize, PartialEq, Eq)]
pub struct Device {
    pub id: String,
    pub name: String,
    pub kind: String,
    pub connected: bool,
}
#[derive(Clone, Serialize)]
pub struct Reading {
    pub model: String,
    pub appearance:Option<crate::appearance::Identity>,
    pub firmware: String,
    pub battery: [Option<u8>; 4],
    pub charging: Option<bool>,
    pub eq: Option<u8>,
    pub presets: Vec<u8>,
    pub sampled: u64,
}
pub fn devices() -> Result<Vec<Device>, String> {
    if crate::UI_PREVIEW.load(std::sync::atomic::Ordering::Relaxed){return Ok(vec![])}
    unsafe {
        let rp=BLUETOOTH_FIND_RADIO_PARAMS{dwSize:size_of::<BLUETOOTH_FIND_RADIO_PARAMS>() as u32};
        let mut radio=std::ptr::null_mut();let rh=BluetoothFindFirstRadio(&rp,&mut radio);
        if rh.is_null(){
            let code=GetLastError();
            return Err(if code==ERROR_NO_MORE_ITEMS {
                "Windows 暂未提供可用的蓝牙适配器。请确认系统蓝牙已开启，然后重新检测（259）".into()
            }else{discovery_error("检测蓝牙适配器",code)});
        }
        BluetoothFindRadioClose(rh);CloseHandle(radio);
        let p = BLUETOOTH_DEVICE_SEARCH_PARAMS {
            dwSize: size_of::<BLUETOOTH_DEVICE_SEARCH_PARAMS>() as u32,
            fReturnAuthenticated: 1,
            fReturnRemembered: 1,
            fReturnConnected: 1,
            ..Default::default()
        };
        let mut d = BLUETOOTH_DEVICE_INFO {
            dwSize: size_of::<BLUETOOTH_DEVICE_INFO>() as u32,
            ..Default::default()
        };
        let h = BluetoothFindFirstDevice(&p, &mut d);
        if h.is_null() {
            let e = GetLastError();
            return if e == ERROR_NO_MORE_ITEMS {
                Ok(vec![])
            } else {
                Err(discovery_error("读取已配对设备",e))
            };
        }
        let mut out = vec![];
        loop {
            let n = String::from_utf16_lossy(
                &d.szName[..d.szName.iter().position(|x| *x == 0).unwrap_or(248)],
            );
            let kind = crate::catalog::by_name(&n).map(|p| p.kind.as_str());
            if let Some(k) = kind {
                out.push(Device {
                    id: format!("{:012X}", d.Address.Anonymous.ullLong),
                    name: n,
                    kind: k.into(),
                    connected: d.fConnected != 0,
                });
            }
            if BluetoothFindNextDevice(h, &mut d) == 0 {
                // Capture before closing: a failed enumeration is not a complete snapshot.
                let code=GetLastError();
                if code!=ERROR_NO_MORE_ITEMS {
                    BluetoothFindDeviceClose(h);
                    return Err(discovery_error("继续读取已配对设备",code));
                }
                break;
            }
        }
        BluetoothFindDeviceClose(h);
        Ok(out)
    }
}
fn discovery_error(stage:&str,code:u32)->String {
    crate::diagnostics::record("bluetooth_discovery_error",serde_json::json!({"stage":stage,"windowsError":code}));
    if code==ERROR_ACCESS_DENIED {
        format!("Windows 拒绝访问蓝牙；请检查系统访问限制（{stage}，{code}）")
    }else {
        format!("Windows 蓝牙检测未完成，请重试（{stage}，{code}）")
    }
}
// An exclusive Windows file handle also covers CLI diagnostics and other builds.
// The file stays on disk; ownership ends with the handle, including process exit.
fn control_lease(path:&std::path::Path)->Result<std::fs::File,String>{
 use std::os::windows::fs::OpenOptionsExt;
 std::fs::OpenOptions::new().read(true).write(true).create(true).truncate(false).share_mode(0).open(path)
 .map_err(|e|format!("耳机控制通道正在使用或不可访问；请等待当前读取/观察结束 ({e})"))
}
pub(crate) struct Session(SOCKET,Option<std::fs::File>,std::cell::Cell<bool>,String,std::cell::RefCell<Option<String>>,u64);
impl Drop for Session {
    fn drop(&mut self) {
        unsafe {
            closesocket(self.0);
            WSACleanup();
        }
        self.1.take();
        crate::diagnostics::record("rfcomm_closed",serde_json::json!({"session":self.5}));
        crate::transport_trace::record("closed","RFCOMM session released".into());
    }
}
fn err() -> String {
    let code=unsafe { WSAGetLastError() };
    crate::diagnostics::record("winsock_error",serde_json::json!({"wsa":code}));
    connect_error(code)
}
fn connect_error(code:i32)->String {
    match code {
        10048=>"蓝牙控制通道被占用 (WSA 10048)；华为电脑管家等程序可能正在使用通道，请退出后稍候重试；仍失败可重新连接系统蓝牙".into(),
        10061=>"蓝牙控制连接被拒绝 (WSA 10061)".into(),
        _=>format!("蓝牙控制通道失败 (WSA {code})"),
    }
}
// A write ACK can share the read opcode on some devices. In that case
// isolate the confirmation on a new verified link. Never replay the write.
pub(crate) fn readback<S,T>(session:S,reuse:bool,open:impl FnOnce()->Result<S,String>,read:impl Fn(&S)->Result<T,String>)->Result<T,String>{
    if reuse {
        if let Ok(value)=read(&session){return Ok(value)}
    }
    drop(session);
    read(&open()?)
}
impl Session {
    pub(crate) fn authorize_events(&self, model: &str) { *self.4.borrow_mut() = Some(model.into()); }
    pub(crate) fn open(id: &str) -> Result<Self, String> {
        Self::open_profile(id,1,0)
    }
    pub(crate) fn open_profile(id: &str, port: u32, settle_ms: u64) -> Result<Self, String> {
        static NEXT:std::sync::atomic::AtomicU64=std::sync::atomic::AtomicU64::new(1);
        let session=NEXT.fetch_add(1,std::sync::atomic::Ordering::Relaxed);let start=Instant::now();let mut stage="checkpoint";
        crate::diagnostics::record("rfcomm_connect_start",serde_json::json!({"session":session,"channel":port,"settleMs":settle_ms}));
        let result=Self::open_inner(id,port,settle_ms,session,&mut stage);
        crate::diagnostics::record("rfcomm_connect_result",serde_json::json!({"session":session,"channel":port,"stage":stage,"elapsedMs":start.elapsed().as_millis(),"success":result.is_ok(),"failure":result.as_ref().err().map(|e|crate::diagnostics::failure(e))}));
        result
    }
    fn open_inner(id: &str, port: u32, settle_ms: u64,session:u64,stage:&mut &'static str) -> Result<Self, String> {
        crate::device_io::checkpoint()?;
        if crate::UI_PREVIEW.load(std::sync::atomic::Ordering::Relaxed){return Err("预览模式禁止真实耳机通信".into())}
        if ![0,1,16].contains(&port)||settle_ms>2000{return Err("无效的设备通道配置".into())}
        *stage="control_lease";
        let lease=control_lease(&std::env::temp_dir().join("earpan-control-channel.lock"))?;
        crate::transport_trace::record("connecting",format!("RFCOMM channel {port}; nonblocking connect deadline 4s"));
        unsafe {
            let addr = u64::from_str_radix(id, 16).map_err(|_| "无效设备标识")?;
            let mut data = std::mem::zeroed();
            *stage="winsock_startup";
            let startup=WSAStartup(0x202, &mut data);
            if startup != 0 {
                return Err(format!("Winsock 初始化失败 ({startup})"));
            }
            *stage="socket";
            let s = socket(32, SOCK_STREAM, 3);
            if s == INVALID_SOCKET {
                let error=err();
                WSACleanup();
                return Err(error);
            }
            let this = Self(s,Some(lease),std::cell::Cell::new(true),id.into(),std::cell::RefCell::new(None),session);
            *stage="nonblocking_mode";
            let mut nonblock = 1;
            if ioctlsocket(s, FIONBIO, &mut nonblock) != 0 {
                return Err(err());
            }
            let a = SOCKADDR_BTH {
                addressFamily: 32,
                btAddr: addr,
                serviceClassId: windows_sys::core::GUID::from_u128(if port==0{0x00001101_0000_1000_8000_00805f9b34fb}else{0}),
                port,
            };
            *stage="connect";
            if connect(
                s,
                (&a as *const SOCKADDR_BTH).cast(),
                size_of::<SOCKADDR_BTH>() as i32,
            ) != 0
            {
                if WSAGetLastError() != WSAEWOULDBLOCK {
                    return Err(err());
                }
                let mut set = FD_SET {
                    fd_count: 1,
                    fd_array: [0; 64],
                };
                set.fd_array[0] = s;
                let mut errors = set;
                let tv = TIMEVAL {
                    tv_sec: 4,
                    tv_usec: 0,
                };
                *stage="connect_wait";
                let ready=select(0, std::ptr::null_mut(), &mut set, &mut errors, &tv);
                if ready<0{return Err(format!("连接就绪检查失败；{}",err()))}
                if ready==0{return Err("RFCOMM 连接等待超过4秒；尚未发送身份查询".into())}
                *stage="connect_so_error";
                let mut code = 0i32;
                let mut len = 4;
                if getsockopt(
                    s,
                    SOL_SOCKET,
                    SO_ERROR,
                    (&mut code as *mut i32).cast(),
                    &mut len,
                ) != 0{return Err(format!("连接状态读取失败；{}",err()))}
                if code!=0{return Err(connect_error(code))}
                if errors.fd_count>0{return Err("RFCOMM 连接异常就绪，SO_ERROR未提供错误码".into())}
            }
            *stage="blocking_mode";
            nonblock = 0;
            if ioctlsocket(s, FIONBIO, &mut nonblock) != 0 {
                return Err(err());
            }
            if settle_ms>0 { std::thread::sleep(Duration::from_millis(settle_ms)); }
            *stage="connected";
            crate::transport_trace::record("connected",format!("RFCOMM channel {port}"));Ok(this)
        }
    }
    pub(crate) fn send(&self, f: &[u8]) -> Result<(), String> {
        if !self.2.get(){return Err("控制会话已失效，必须重新建立连接".into())}
        let result=self.send_inner(f);if result.is_err(){self.2.set(false)}
        crate::diagnostics::record("rfcomm_send",serde_json::json!({"session":self.5,"command":f.get(4..6),"bytes":f.len(),"success":result.is_ok(),"failure":result.as_ref().err().map(|e|crate::diagnostics::failure(e))}));
        crate::transport_trace::record("send",format!("command {:?}, {} bytes, {}",f.get(4..6),f.len(),result.as_ref().err().map(String::as_str).unwrap_or("sent")));result
    }
    fn send_inner(&self, f:&[u8])->Result<(),String>{
        unsafe {
            let timeout = 3000u32;
            if setsockopt(
                self.0,
                SOL_SOCKET,
                SO_SNDTIMEO,
                (&timeout as *const u32).cast(),
                4,
            ) != 0
            {
                return Err(err());
            }
            let mut p = 0;
            while p < f.len() {
                let n = send(self.0, f[p..].as_ptr(), (f.len() - p) as i32, 0);
                if n <= 0 {
                    return Err(err());
                }
                p += n as usize;
            }
            Ok(())
        }
    }
    fn exact(&self, n: usize, deadline: Instant) -> Result<Vec<u8>, String> {
        let mut b = vec![0; n];
        let mut p = 0;
        while p < n {
            let ms = deadline
                .saturating_duration_since(Instant::now())
                .as_millis()
                .min(5000) as u32;
            if ms == 0 {
                return Err("响应超时".into());
            }
            unsafe {
                if setsockopt(
                    self.0,
                    SOL_SOCKET,
                    SO_RCVTIMEO,
                    (&ms as *const u32).cast(),
                    4,
                ) != 0
                {
                    return Err(err());
                }
                let got = recv(self.0, b[p..].as_mut_ptr(), (n - p) as i32, 0);
                if got == 0 { return Err("耳机控制通道已关闭；不代表蓝牙音频已断开".into()); }
                if got < 0 {
                    let code=WSAGetLastError();
                    return Err(format!("耳机控制通道接收失败 (WSA {code}，已接收 {p}/{n} 字节)；蓝牙音频连接状态单独显示"));
                }
                p += got as usize;
            }
        }
        Ok(b)
    }
    pub(crate) fn response(&self, cmd: [u8; 2]) -> Result<Fields, String> {
        self.response_where(cmd, |_| true)
    }
    pub(crate) fn response_where(&self,cmd:[u8;2],accept:impl Fn(&Fields)->bool)->Result<Fields,String>{
        if !self.2.get(){return Err("控制会话已失效，必须重新建立连接".into())}
        let start=Instant::now();let result=self.response_inner(cmd,accept);if result.is_err(){self.2.set(false)}
        crate::diagnostics::record("rfcomm_response",serde_json::json!({"session":self.5,"command":cmd,"elapsedMs":start.elapsed().as_millis(),"success":result.is_ok(),"failure":result.as_ref().err().map(|e|crate::diagnostics::failure(e))}));
        crate::transport_trace::record("response",format!("{:02X}{:02X}, {}ms, {}",cmd[0],cmd[1],start.elapsed().as_millis(),result.as_ref().err().map(String::as_str).unwrap_or("matched")));result
    }
    fn response_inner(&self, cmd:[u8;2],accept:impl Fn(&Fields)->bool)->Result<Fields,String>{
        let end = Instant::now() + Duration::from_secs(5);
        for _ in 0..20 {
            let (c,v)=self.next(end)?;
            if c == cmd && accept(&v) {
                return Ok(v);
            }
            crate::transport_trace::record("unrelated-frame",format!("{:02X}{:02X}; ignored while awaiting {:02X}{:02X}",c[0],c[1],cmd[0],cmd[1]));
        }
        Err("收到过多无关通知".into())
    }
    pub(crate) fn next(&self,end:Instant)->Result<([u8;2],Fields),String>{
        if !self.2.get(){return Err("控制会话已失效，必须重新建立连接".into())}
        let result=self.next_inner(end);if result.is_err(){self.2.set(false)}
        if let (Ok((cmd,fields)),Some(model))=(&result,self.4.borrow().as_ref()) { crate::events::capture(&self.3,model,*cmd,fields); }
        result
    }
    fn next_inner(&self,end:Instant)->Result<([u8;2],Fields),String>{
        let mut f=self.exact(4,end)?;let n=protocol::payload_len(&f)?;
        f.extend(self.exact(n+1,end)?);protocol::parse(&f)
    }
    // A passive observation deadline is not a request/response failure. Only an
    // entirely idle socket returns None; EOF, malformed and partial frames fail.
    pub(crate) fn next_event(&self,end:Instant)->Result<Option<([u8;2],Fields)>,String>{
        if !self.2.get(){return Err("控制会话已失效，必须重新建立连接".into())}
        let remaining=end.saturating_duration_since(Instant::now());
        if remaining.is_zero(){return Ok(None)}
        let mut ready=FD_SET{fd_count:1,fd_array:[0;64]};ready.fd_array[0]=self.0;
        let timeout=TIMEVAL{tv_sec:remaining.as_secs() as i32,tv_usec:remaining.subsec_micros() as i32};
        let result=unsafe{select(0,&mut ready,std::ptr::null_mut(),std::ptr::null_mut(),&timeout)};
        if result<0{self.2.set(false);return Err(err())}
        if result==0{return Ok(None)}
        self.next(end).map(Some)
    }
    pub(crate) fn read(&self, cmd: [u8; 2], tags: &[u8]) -> Result<Fields, String> {
        crate::device_io::checkpoint()?;
        self.send(&protocol::query(cmd, tags)).map_err(|e|format!("发送命令 {:02X}{:02X}：{e}",cmd[0],cmd[1]))?;
        self.response(cmd).map_err(|e|format!("等待命令 {:02X}{:02X} 回执：{e}",cmd[0],cmd[1]))
    }
}
fn text(f: &Fields, t: u8) -> String {
    f.get(&t)
        .map(|v| String::from_utf8_lossy(v).trim_end_matches('\0').into())
        .unwrap_or_default()
}
pub(crate) fn eligible(id: &str) -> Result<(), String> {
    if devices()?
        .iter()
        .any(|d| d.id == id && d.kind == "freeclip" && d.connected)
    {
        Ok(())
    } else {
        Err("此控制仅支持已连接且身份校验通过的一代 FreeClip".into())
    }
}
pub(crate) fn identity(s: &Session) -> Result<(String, String), String> {
    let (model,firmware,_)=identity_details(s)?;Ok((model,firmware))
}
fn identity_details(s:&Session)->Result<(String,String,Option<crate::appearance::Identity>),String>{
    let f=s.read([1,7],&[2,3,7,10,15,25])?;
    let model = text(&f, 15);
    if model != "BTFT0017" {
        return Err("型号未通过一代 FreeClip 校验".into());
    }
    s.authorize_events(&model);
    Ok((model,text(&f,7),crate::appearance::decode(&f)))
}
fn connected_kind(id:&str)->Result<String,String>{
    devices()?.into_iter().find(|d|d.id==id&&d.connected).map(|d|d.kind)
        .ok_or_else(||"请先在 Windows 蓝牙设置中连接设备".into())
}
pub fn battery_only(id:&str)->Result<Reading,String>{
    let kind=connected_kind(id)?;
    if let Some(p)=crate::catalog::by_kind(&kind).filter(|p|p.extended()){return crate::supported::read(id,p)}
    if kind=="studio"{return crate::studio::read(id)}
    if kind!="freeclip"{return Err("此控制仅支持已连接且身份校验通过的一代 FreeClip".into())}
    crate::device_io::battery(id,||{
        let s=Session::open(id)?;let(model,firmware,appearance)=identity_details(&s)?;
        let b=s.read([1,8],&[1,2,3])?;
        Ok(Reading{model,firmware,appearance,battery:crate::events::battery(&b,true),charging:crate::events::charging(&b),eq:None,presets:vec![],sampled:crate::events::now()})
    })
}
pub fn read(id: &str) -> Result<Reading, String> {
    let kind=connected_kind(id)?;
    if let Some(p)=crate::catalog::by_kind(&kind).filter(|p|p.extended()){return crate::supported::read(id,p)}
    if kind=="studio"{return crate::studio::read(id)}
    if kind!="freeclip"{return Err("此控制仅支持已连接且身份校验通过的一代 FreeClip".into())}
    let s = Session::open(id)?;
    let (model, firmware, appearance) = identity_details(&s)?;
    let mut reading=crate::device_io::battery(id,||{
        let b=s.read([1,8],&[1,2,3])?;
        Ok(Reading{model,firmware,appearance,battery:crate::events::battery(&b,true),charging:crate::events::charging(&b),eq:None,presets:vec![],sampled:crate::events::now()})
    })?;
    let e = s
        .read([0x2b, 0x4a], &[1, 2, 3, 4, 5, 6, 7, 8])
        .unwrap_or_default();
    reading.eq=e.get(&2).filter(|v|v.len()==1).map(|v|v[0]);
    reading.presets=e.get(&3).cloned().unwrap_or_default();Ok(reading)
}
#[derive(Clone,Serialize)]
pub struct EqUpdate{pub eq:u8,pub presets:Vec<u8>}
pub fn set_eq(id: &str, preset: u8) -> Result<EqUpdate, String> {
    eligible(id)?;
    let s = Session::open(id)?;
    identity(&s)?;
    let query=|s:&Session|s.read([0x2b,0x4a], &[1,2,3]);
    let before=query(&s)?;
    if before.get(&1) != Some(&vec![1])
        || !before
            .get(&3)
            .is_some_and(|v| v.contains(&preset))
    {
        return Err("设备未报告支持的 EQ 能力".into());
    }
    let after=if before.get(&2) != Some(&vec![preset]) {
        s.send(&protocol::frame([0x2b, 0x49], &[(1, vec![preset])]))
            .map_err(|e| format!("写入结果未确认，请先只读刷新；{e}"))?;
        readback(s,true,||{eligible(id)?;let s=Session::open(id)?;identity(&s)?;Ok(s)},query)
            .map_err(|e|format!("写入后未能回读，请勿重复操作；{e}"))?
    }else{before};
    if after.get(&2).map(Vec::as_slice)!=Some(&[preset][..]){
        return Err("读回不匹配，未确认成功；请刷新当前状态".into())
    }
    Ok(EqUpdate{eq:preset,presets:after.get(&3).cloned().unwrap_or_default()})
}

#[cfg(test)]
mod event_tests {
 use super::*;
 use std::{net::{TcpListener,TcpStream},os::windows::io::IntoRawSocket,io::Write};
 fn pair()->(Session,TcpStream){
  let listener=TcpListener::bind("127.0.0.1:0").unwrap();
  let client=TcpStream::connect(listener.local_addr().unwrap()).unwrap();
  let (peer,_)=listener.accept().unwrap();
  unsafe{let mut data=std::mem::zeroed();assert_eq!(WSAStartup(0x202,&mut data),0)}
  (Session(client.into_raw_socket() as SOCKET,None,std::cell::Cell::new(true),"transport-fixture".into(),std::cell::RefCell::new(None),0),peer)
 }
 #[test]fn readback_reuses_healthy_links_and_isolates_shared_opcodes(){
  use std::cell::RefCell;
  for(reuse,broken,expected)in [(true,false,vec![1]),(true,true,vec![1,2]),(false,false,vec![2])]{
   let reads=RefCell::new(Vec::new());
   let result=readback(1,reuse,||Ok(2),|link|{
    reads.borrow_mut().push(*link);
    if broken&&*link==1{Err("closed".into())}else{Ok(42)}
   });
   assert_eq!(result,Ok(42));assert_eq!(reads.into_inner(),expected);
  }
 }
 #[test]fn shared_command_ack_and_other_subfeature_do_not_satisfy_readback(){
  let(s,mut peer)=pair();
  for fields in [vec![(0x7f,vec![0])],vec![(1,vec![11]),(2,vec![1]),(3,vec![1]),(4,vec![2])],vec![(1,vec![24]),(2,vec![2]),(3,vec![1])]] {peer.write_all(&protocol::frame([0x2b,0xb4],&fields)).unwrap();}
  let state=s.response_where([0x2b,0xb4],|f|crate::clip2::accepts("spatial",f)).unwrap();assert_eq!(state[&1],vec![24]);assert_eq!(state[&2],vec![2]);
 }
 #[test]fn occupied_channel_has_actionable_distinct_error(){assert!(connect_error(10048).contains("被占用"));assert!(!connect_error(10048).contains("被拒绝"));assert!(connect_error(10061).contains("被拒绝"));}
 #[test]fn idle_observation_is_empty_not_failure(){let(s,_peer)=pair();assert!(s.next_event(Instant::now()+Duration::from_millis(60)).unwrap().is_none());}
 #[test]fn interleaved_events_are_captured_only_after_identity_and_do_not_replace_reply(){
  let(s,mut peer)=pair();let cursor=crate::events::since(None).cursor;
  let event=protocol::frame([1,0x27],&[(1,vec![64]),(3,vec![1])]);
  peer.write_all(&event).unwrap();s.next(Instant::now()+Duration::from_secs(1)).unwrap();
  assert!(!crate::events::since(Some(cursor)).events.iter().any(|e|e.id=="transport-fixture"));
  s.authorize_events("BTFT0017");peer.write_all(&event).unwrap();peer.write_all(&protocol::frame([0x2b,0x4a],&[(2,vec![9])])).unwrap();
  assert_eq!(s.response([0x2b,0x4a]).unwrap()[&2],vec![9]);
  let batch=crate::events::since(Some(cursor));let events:Vec<_>=batch.events.iter().filter(|e|e.id=="transport-fixture").collect();assert_eq!(events.len(),1);assert_eq!(events[0].charging,Some(true));assert_eq!(events[0].battery.unwrap()[0],Some(64));
  let mut corrupt=event;let n=corrupt.len();corrupt[n-1]^=1;peer.write_all(&corrupt).unwrap();assert!(s.next(Instant::now()+Duration::from_secs(1)).is_err());
  assert!(!crate::events::since(Some(batch.cursor)).events.iter().any(|e|e.id=="transport-fixture"));
 }
 #[test]fn partial_frame_and_closed_channel_are_errors(){let(s,mut peer)=pair();peer.write_all(&[0x5a]).unwrap();assert!(s.next_event(Instant::now()+Duration::from_millis(60)).is_err());drop(peer);assert!(s.next_event(Instant::now()+Duration::from_millis(60)).is_err());}
 #[test]fn passive_event_keeps_crc_and_frame_validation(){let(s,mut peer)=pair();peer.write_all(&protocol::frame([0x2b,3],&[(8,vec![1])])).unwrap();let event=s.next_event(Instant::now()+Duration::from_secs(1)).unwrap().unwrap();assert_eq!(event.0,[0x2b,3]);assert_eq!(event.1[&8],vec![1]);}
 #[test]fn failed_session_cannot_send_or_receive_again(){let(s,mut peer)=pair();peer.write_all(&[0,0,0,0]).unwrap();assert!(s.next_event(Instant::now()+Duration::from_secs(1)).is_err());assert!(s.send(&[1,2]).unwrap_err().contains("失效"));assert!(s.response([1,7]).unwrap_err().contains("失效"));}
 #[test]fn exclusive_handle_releases_after_error_scope(){let path=std::env::temp_dir().join(format!("earpan-test-lease-{}",std::process::id()));let lease=control_lease(&path).unwrap();assert!(control_lease(&path).is_err());drop(lease);let next=control_lease(&path).unwrap();drop(next);std::fs::remove_file(path).unwrap();}
}
