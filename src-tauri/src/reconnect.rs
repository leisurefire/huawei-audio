//! Explicit audio reconnect, not a control-channel connection or service installation.
//! https://learn.microsoft.com/windows-hardware/drivers/audio/ksproperty-oneshot-reconnect
use windows::{core::{PCWSTR,PWSTR},Win32::{Media::{Audio::*,KernelStreaming::*},System::Com::{*,StructuredStorage::*},Devices::FunctionDiscovery::PKEY_Device_InstanceId}};

fn matches_address(instance:&str,id:&str)->bool{
    if id.len()!=12||!id.bytes().all(|b|b.is_ascii_hexdigit()){return false}
    let instance=instance.to_ascii_uppercase();
    if !instance.starts_with("BTHENUM\\")&&!instance.starts_with("BTHHFENUM\\"){return false}
    let needle=format!("DEV_{}",id.to_ascii_uppercase());
    let dev=instance.match_indices(&needle).any(|(offset,_)|instance.as_bytes().get(offset+needle.len()).is_none_or(|c|!c.is_ascii_hexdigit()));
    // A2DP filter instance IDs use ...\7&parent&0&<address>_C00000000.
    // Restrict matching to a complete instance token, never a name or GUID substring.
    let tail=instance.rsplit('\\').next().unwrap_or("");
    dev || tail.split('&').any(|token|token.split('_').next()==Some(id.to_ascii_uppercase().as_str()))
}
unsafe fn take_string(value:PWSTR)->windows::core::Result<String>{let result=value.to_string();CoTaskMemFree(Some(value.0.cast()));Ok(result?)}
unsafe fn filters(enumerator:&IMMDeviceEnumerator,id:&str)->Result<Vec<IMMDevice>,String>{
        let endpoints=enumerator.EnumAudioEndpoints(eRender,DEVICE_STATE(DEVICE_STATE_ACTIVE.0|DEVICE_STATE_UNPLUGGED.0)).map_err(|e|e.to_string())?;
        let mut filters=Vec::new();let mut seen=std::collections::HashSet::new();
        for index in 0..endpoints.GetCount().map_err(|e|e.to_string())?{
            let adapter=(||->windows::core::Result<IMMDevice>{
                let endpoint=endpoints.Item(index)?;
                let topology:IDeviceTopology=endpoint.Activate(CLSCTX_ALL,None)?;
                let path=take_string(topology.GetConnector(0)?.GetDeviceIdConnectedTo()?)?;
                let wide:Vec<u16>=path.encode_utf16().chain(Some(0)).collect();
                if !seen.insert(path){return Err(windows::core::Error::from_hresult(windows::Win32::Foundation::E_FAIL))}
                enumerator.GetDevice(PCWSTR(wide.as_ptr()))
            })();
            let Ok(adapter)=adapter else{continue};
            let instance=(||->windows::core::Result<String>{
                let props=adapter.OpenPropertyStore(STGM_READ)?;
                let mut value=props.GetValue(&PKEY_Device_InstanceId)?;
                let result=PropVariantToStringAlloc(&value).and_then(|p|take_string(p));
                let _=PropVariantClear(&mut value);result
            })();
            if instance.is_ok_and(|instance|matches_address(&instance,id)){filters.push(adapter)}
        }
        Ok(filters)

}
// Read-only diagnostic; never sends KSPROPERTY_ONESHOT_RECONNECT.
pub fn availability()->Result<Vec<serde_json::Value>,String>{
 let _com=crate::notifications::ComGuard::init().map_err(|e|e.to_string())?;
 unsafe{let enumerator:IMMDeviceEnumerator=CoCreateInstance(&MMDeviceEnumerator,None,CLSCTX_INPROC_SERVER).map_err(|e|e.to_string())?;
 crate::bluetooth::devices()?.into_iter().map(|d|{let matches=filters(&enumerator,&d.id)?;let control=matches.iter().any(|a|a.Activate::<IKsControl>(CLSCTX_ALL,None).is_ok());Ok(serde_json::json!({"kind":d.kind,"audioFilters":matches.len(),"controlInterface":control,"reconnectRequests":0}))}).collect()
 }
}
pub fn connect(id:&str)->Result<(),String>{
    let _guard=crate::IO.try_lock().map_err(|_|"设备正在更新，请稍后连接")?;
    let _operation=crate::control::Operation::acquire()?;
    let devices=crate::bluetooth::devices()?;
    let target=devices.iter().find(|d|d.id==id).ok_or("设备已不在配对列表，请先在 Windows 蓝牙设置中配对")?;
    if target.connected{return Ok(())}
    if crate::catalog::by_kind(&target.kind).is_none(){return Err("此设备尚不支持连接".into())}
    let _com=crate::notifications::ComGuard::init().map_err(|e|e.to_string())?;
    unsafe{
        let enumerator:IMMDeviceEnumerator=CoCreateInstance(&MMDeviceEnumerator,None,CLSCTX_INPROC_SERVER).map_err(|e|e.to_string())?;
        let mut last_error=None;
        for adapter in filters(&enumerator,id)?{
            let result=(||->windows::core::Result<()>{
                let control:IKsControl=adapter.Activate(CLSCTX_ALL,None)?;
                let property=KSIDENTIFIER{Anonymous:KSIDENTIFIER_0{Anonymous:KSIDENTIFIER_0_0{Set:KSPROPSETID_BtAudio,Id:KSPROPERTY_ONESHOT_RECONNECT.0 as u32,Flags:KSPROPERTY_TYPE_GET}}};
                let mut returned=0;
                control.KsProperty(&property,std::mem::size_of_val(&property) as u32,std::ptr::null_mut(),0,&mut returned)
            })();
            match result{Ok(())=>return Ok(()),Err(e)=>last_error=Some(e.to_string())}
        }
        Err(last_error.map(|e|format!("Windows 未能发起连接：{e}")).unwrap_or_else(||"未找到该耳机可重连的音频服务，请在 Windows 蓝牙设置中连接一次后重试".into()))
    }
}
#[cfg(test)]mod tests{
 use super::*;
 #[test]fn matches_only_exact_bluetooth_hardware_address(){
  assert!(matches_address("BTHENUM\\DEV_AABBCCDDEEFF\\7&1","aabbccddeeff"));
  assert!(!matches_address("BTHENUM\\DEV_AABBCCDDEEFF0\\7","AABBCCDDEEFF"));
  assert!(!matches_address("USB\\DEV_AABBCCDDEEFF","AABBCCDDEEFF"));
  assert!(!matches_address("BTHENUM\\DEV_112233445566","AABBCCDDEEFF"));
  assert!(!matches_address("HUAWEI FreeClip","AABBCCDDEEFF"));
  assert!(matches_address("BTHENUM\\{0000110B-0000-1000-8000-00805F9B34FB}_VID&0001027D_PID&4113\\7&ABC&0&AABBCCDDEEFF_C00000000","AABBCCDDEEFF"));
  assert!(!matches_address("BTHENUM\\{0000110B-0000-1000-8000-AABBCCDDEEFF}\\7&ABC&0&112233445566_C00000000","AABBCCDDEEFF"));
 }
}
