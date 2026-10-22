use crate::protocol::{self, Fields};
use serde::Serialize;
use std::{
    mem::size_of,
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};
use windows_sys::Win32::{Devices::Bluetooth::*, Foundation::{GetLastError,CloseHandle}, Networking::WinSock::*};
#[derive(Clone, Serialize)]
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
    pub eq: Option<u8>,
    pub presets: Vec<u8>,
    pub sampled: u64,
}
pub fn devices() -> Result<Vec<Device>, String> {
    if crate::UI_PREVIEW.load(std::sync::atomic::Ordering::Relaxed){return Ok(vec![])}
    unsafe {
        let rp=BLUETOOTH_FIND_RADIO_PARAMS{dwSize:size_of::<BLUETOOTH_FIND_RADIO_PARAMS>() as u32};
        let mut radio=std::ptr::null_mut();let rh=BluetoothFindFirstRadio(&rp,&mut radio);
        if rh.is_null(){return Err("Windows 未返回可用的蓝牙适配器，请检查蓝牙和访问权限".into())}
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
            return if e == 259 {
                Ok(vec![])
            } else {
                Err(format!("Windows 蓝牙枚举失败 ({e})"))
            };
        }
        let mut out = vec![];
        loop {
            let n = String::from_utf16_lossy(
                &d.szName[..d.szName.iter().position(|x| *x == 0).unwrap_or(248)],
            );
            let kind = match n.as_str() {
                "HUAWEI FreeClip" => Some("freeclip"),
                "HUAWEI FreeBuds Studio" => Some("studio"),
                _ => None,
            };
            if let Some(k) = kind {
                out.push(Device {
                    id: format!("{:012X}", d.Address.Anonymous.ullLong),
                    name: n,
                    kind: k.into(),
                    connected: d.fConnected != 0,
                });
            }
            if BluetoothFindNextDevice(h, &mut d) == 0 {
                break;
            }
        }
        BluetoothFindDeviceClose(h);
        Ok(out)
    }
}
// An exclusive Windows file handle also covers CLI diagnostics and other builds.
// The file stays on disk; ownership ends with the handle, including process exit.
fn control_lease(path:&std::path::Path)->Result<std::fs::File,String>{
 use std::os::windows::fs::OpenOptionsExt;
 std::fs::OpenOptions::new().read(true).write(true).create(true).truncate(false).share_mode(0).open(path)
 .map_err(|e|format!("耳机控制通道正在使用或不可访问；请等待当前读取/观察结束 ({e})"))
}
pub(crate) struct Session(SOCKET,Option<std::fs::File>,std::cell::Cell<bool>);
impl Drop for Session {
    fn drop(&mut self) {
        unsafe {
            closesocket(self.0);
            WSACleanup();
        }
        self.1.take();
        crate::transport_trace::record("closed","RFCOMM session released".into());
    }
}
fn err() -> String {
    format!("蓝牙通信失败 ({})", unsafe { WSAGetLastError() })
}
impl Session {
    pub(crate) fn open(id: &str) -> Result<Self, String> {
        if crate::UI_PREVIEW.load(std::sync::atomic::Ordering::Relaxed){return Err("预览模式禁止真实耳机通信".into())}
        let lease=control_lease(&std::env::temp_dir().join("earpan-control-channel.lock"))?;
        crate::transport_trace::record("connecting","RFCOMM channel 1; nonblocking connect deadline 4s".into());
        unsafe {
            let addr = u64::from_str_radix(id, 16).map_err(|_| "无效设备标识")?;
            let mut data = std::mem::zeroed();
            let startup=WSAStartup(0x202, &mut data);
            if startup != 0 {
                return Err(format!("Winsock 初始化失败 ({startup})"));
            }
            let s = socket(32, SOCK_STREAM, 3);
            if s == INVALID_SOCKET {
                let error=err();
                WSACleanup();
                return Err(error);
            }
            let this = Self(s,Some(lease),std::cell::Cell::new(true));
            let mut nonblock = 1;
            if ioctlsocket(s, FIONBIO, &mut nonblock) != 0 {
                return Err(err());
            }
            let a = SOCKADDR_BTH {
                addressFamily: 32,
                btAddr: addr,
                serviceClassId: windows_sys::core::GUID::from_u128(0),
                port: 1,
            };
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
                let ready=select(0, std::ptr::null_mut(), &mut set, &mut errors, &tv);
                if ready<0{return Err(format!("连接就绪检查失败；{}",err()))}
                if ready==0{return Err("RFCOMM 连接等待超过4秒；尚未发送身份查询".into())}
                let mut code = 0i32;
                let mut len = 4;
                if getsockopt(
                    s,
                    SOL_SOCKET,
                    SO_ERROR,
                    (&mut code as *mut i32).cast(),
                    &mut len,
                ) != 0{return Err(format!("连接状态读取失败；{}",err()))}
                if code!=0{return Err(format!("RFCOMM 连接被拒绝或失败 (WSA {code})"))}
                if errors.fd_count>0{return Err("RFCOMM 连接异常就绪，SO_ERROR未提供错误码".into())}
            }
            nonblock = 0;
            if ioctlsocket(s, FIONBIO, &mut nonblock) != 0 {
                return Err(err());
            }
            crate::transport_trace::record("connected","RFCOMM channel 1".into());Ok(this)
        }
    }
    pub(crate) fn send(&self, f: &[u8]) -> Result<(), String> {
        if !self.2.get(){return Err("控制会话已失效，必须重新建立连接".into())}
        let result=self.send_inner(f);if result.is_err(){self.2.set(false)}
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
        if !self.2.get(){return Err("控制会话已失效，必须重新建立连接".into())}
        let start=Instant::now();let result=self.response_inner(cmd);if result.is_err(){self.2.set(false)}
        crate::transport_trace::record("response",format!("{:02X}{:02X}, {}ms, {}",cmd[0],cmd[1],start.elapsed().as_millis(),result.as_ref().err().map(String::as_str).unwrap_or("matched")));result
    }
    fn response_inner(&self, cmd:[u8;2])->Result<Fields,String>{
        let end = Instant::now() + Duration::from_secs(5);
        for _ in 0..20 {
            let (c,v)=self.next(end)?;
            if c == cmd {
                return Ok(v);
            }
            crate::transport_trace::record("unrelated-frame",format!("{:02X}{:02X}; ignored while awaiting {:02X}{:02X}",c[0],c[1],cmd[0],cmd[1]));
        }
        Err("收到过多无关通知".into())
    }
    pub(crate) fn next(&self,end:Instant)->Result<([u8;2],Fields),String>{
        if !self.2.get(){return Err("控制会话已失效，必须重新建立连接".into())}
        let result=self.next_inner(end);if result.is_err(){self.2.set(false)}result
    }
    fn next_inner(&self,end:Instant)->Result<([u8;2],Fields),String>{
        let mut f=self.exact(4,end)?;let n=u16::from_be_bytes([f[1],f[2]]) as usize;
        if f[0]!=0x5a||f[3]!=0||!(3..=4096).contains(&n){return Err("无效协议头".into())}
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
        Err("需要已连接的一代 FreeClip；Studio 协议尚未验证".into())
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
    Ok((model,text(&f,7),crate::appearance::decode(&f)))
}
pub fn read(id: &str) -> Result<Reading, String> {
    if devices()?.iter().any(|d|d.id==id&&d.kind=="studio"){return crate::studio::read(id)}
    eligible(id)?;
    let s = Session::open(id)?;
    let (model, firmware, appearance) = identity_details(&s)?;
    let b = s.read([1, 8], &[1, 2, 3])?;
    let mut battery = [None; 4];
    if let Some(v) = b.get(&1).filter(|v| v.len() == 1) {
        battery[0] = (v[0] <= 100).then_some(v[0]);
    }
    if let Some(v) = b.get(&2).filter(|v| v.len() == 3) {
        for i in 0..3 {
            battery[i + 1] = (v[i] <= 100).then_some(v[i]);
        }
    }
    let e = s
        .read([0x2b, 0x4a], &[1, 2, 3, 4, 5, 6, 7, 8])
        .unwrap_or_default();
    Ok(Reading {
        model, appearance,
        firmware,
        battery,
        eq: e.get(&2).filter(|v| v.len() == 1).map(|v| v[0]),
        presets: e.get(&3).cloned().unwrap_or_default(),
        sampled: SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_millis() as u64,
    })
}
pub fn set_eq(id: &str, preset: u8) -> Result<Reading, String> {
    eligible(id)?;
    let s = Session::open(id)?;
    identity(&s)?;
    let before = s.read([0x2b, 0x4a], &[1, 2, 3, 4, 5, 6, 7, 8])?;
    if before.get(&1) != Some(&vec![1])
        || !before
            .get(&3)
            .is_some_and(|v| v.contains(&preset))
    {
        return Err("设备未报告支持的 EQ 能力".into());
    }
    if before.get(&2) != Some(&vec![preset]) {
        s.send(&protocol::frame([0x2b, 0x49], &[(1, vec![preset])]))
            .map_err(|e| format!("写入结果未确认，请先只读刷新；{e}"))?;
        let _ack = s.response([0x2b, 0x49]);
    }
    drop(s);
    let after = read(id).map_err(|e| format!("写入后未能回读，请勿重复操作；{e}"))?;
    if after.eq != Some(preset) {
        return Err("读回不匹配，未确认成功；请刷新当前状态".into());
    }
    Ok(after)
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
  (Session(client.into_raw_socket() as SOCKET,None,std::cell::Cell::new(true)),peer)
 }
 #[test]fn idle_observation_is_empty_not_failure(){let(s,_peer)=pair();assert!(s.next_event(Instant::now()+Duration::from_millis(60)).unwrap().is_none());}
 #[test]fn partial_frame_and_closed_channel_are_errors(){let(s,mut peer)=pair();peer.write_all(&[0x5a]).unwrap();assert!(s.next_event(Instant::now()+Duration::from_millis(60)).is_err());drop(peer);assert!(s.next_event(Instant::now()+Duration::from_millis(60)).is_err());}
 #[test]fn passive_event_keeps_crc_and_frame_validation(){let(s,mut peer)=pair();peer.write_all(&protocol::frame([0x2b,3],&[(8,vec![1])])).unwrap();let event=s.next_event(Instant::now()+Duration::from_secs(1)).unwrap().unwrap();assert_eq!(event.0,[0x2b,3]);assert_eq!(event.1[&8],vec![1]);}
 #[test]fn failed_session_cannot_send_or_receive_again(){let(s,mut peer)=pair();peer.write_all(&[0,0,0,0]).unwrap();assert!(s.next_event(Instant::now()+Duration::from_secs(1)).is_err());assert!(s.send(&[1,2]).unwrap_err().contains("失效"));assert!(s.response([1,7]).unwrap_err().contains("失效"));}
 #[test]fn exclusive_handle_releases_after_error_scope(){let path=std::env::temp_dir().join(format!("earpan-test-lease-{}",std::process::id()));let lease=control_lease(&path).unwrap();assert!(control_lease(&path).is_err());drop(lease);let next=control_lease(&path).unwrap();drop(next);std::fs::remove_file(path).unwrap();}
}
