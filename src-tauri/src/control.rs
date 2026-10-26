//! One logical operation owns the gate across every socket/reconnect it needs.
//! Local namespace deliberately scopes cooperating builds to this Windows session.
use std::{marker::PhantomData,rc::Rc};
use windows_sys::Win32::{Foundation::{CloseHandle,GetLastError,HANDLE,WAIT_ABANDONED,WAIT_OBJECT_0,WAIT_TIMEOUT},System::Threading::{CreateMutexW,ReleaseMutex,WaitForSingleObject}};

pub struct Operation {handle:HANDLE,_same_thread:PhantomData<Rc<()>>}
impl Operation {
 pub fn acquire()->Result<Self,String>{Self::named("Local\\EarPan.ControlOperation.v1")}
 fn named(name:&str)->Result<Self,String>{
  let name:Vec<u16>=name.encode_utf16().chain(Some(0)).collect();
  unsafe{
   let handle=CreateMutexW(std::ptr::null(),0,name.as_ptr());
   if handle.is_null(){return Err(format!("无法建立控制操作保护 (Windows {})",GetLastError()))}
   match WaitForSingleObject(handle,0){
    WAIT_OBJECT_0|WAIT_ABANDONED=>Ok(Self{handle,_same_thread:PhantomData}),
    WAIT_TIMEOUT=>{CloseHandle(handle);crate::diagnostics::record("control_operation_busy",serde_json::json!({"connected":false}));Err("另一个耳畔读取、观察或控制操作正在进行；本次未连接耳机，请稍后重试".into())},
    _=>{let code=GetLastError();CloseHandle(handle);Err(format!("控制操作保护失败 (Windows {code})"))}
   }
  }
 }
}
impl Drop for Operation{fn drop(&mut self){unsafe{ReleaseMutex(self.handle);CloseHandle(self.handle);}}}

#[cfg(test)]mod tests{
 use super::*;
 #[test]fn child_gate_probe(){let Ok(name)=std::env::var("EARPAN_TEST_GATE")else{return};let result=Operation::named(&name);if std::env::var("EARPAN_TEST_EXPECT").unwrap()=="busy"{assert!(result.is_err())}else{assert!(result.is_ok())}}
 fn child(name:&str,expected:&str){let out=std::process::Command::new(std::env::current_exe().unwrap()).args(["--exact","control::tests::child_gate_probe","--nocapture"]).env("EARPAN_TEST_GATE",name).env("EARPAN_TEST_EXPECT",expected).output().unwrap();assert!(out.status.success(),"{}",String::from_utf8_lossy(&out.stdout));}
 #[test]fn whole_operation_blocks_other_process_between_sessions_and_releases_on_error(){
  let name=format!("Local\\EarPan.Test.Operation.{}",std::process::id());
  let result:Result<(),&str>=(||{let _operation=Operation::named(&name).unwrap();child(&name,"busy");/* first socket is already closed: gate still held */child(&name,"busy");Err("simulated readback error")})();
  assert!(result.is_err());child(&name,"free");
 }
}
