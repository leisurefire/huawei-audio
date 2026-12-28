use crate::protocol::Fields;
use serde::{Serialize,Deserialize};
use windows_sys::Win32::Networking::WinHttp::*;
use std::{ffi::c_void,ptr::{null,null_mut}};
#[derive(Clone,Debug,Serialize,Deserialize,PartialEq)]
pub struct Identity{pub model_id:String,pub color_id:String}
// Explicit CLI only. A single identity query; no serial/name/MAC in the report.
pub fn diagnose(id:&str,kind:&str)->Result<serde_json::Value,String>{
 let p=crate::catalog::by_kind(kind).ok_or("未知机型")?;
 if p.choice(){return Err("此机型不支持配色查询".into())}
 let s=crate::bluetooth::Session::open_profile(id,p.port,p.settle_ms)?;
 let tags=[2,7,10,15,25];
 let fields=s.read([1,7],&tags)?;
 drop(s);
 let safe:Fields=fields.into_iter().filter(|(tag,_)|tags.contains(tag)).collect();
 let identity=decode(&safe);
 let lookup_result=identity.as_ref().map(|i|lookup(kind,i));
 let remote_result=identity.as_ref().map(|i|lookup_remote(kind,i));
 Ok(serde_json::json!({"kind":kind,"command":"0107","requestedTags":tags,"fields":safe,"identity":identity,"lookup":lookup_result,"remoteLookup":remote_result,"settingsWrites":0}))
}
pub fn decode(f:&Fields)->Option<Identity>{
 let model=std::str::from_utf8(f.get(&10)?).ok()?.trim_end_matches('\0');
 let(prefix,id)=model.rsplit_once('-')?;let code=f.get(&2)?;let color=f.get(&25)?;
 if id.len()!=6||!id.bytes().all(|b|b.is_ascii_hexdigit())||id.eq_ignore_ascii_case("00000A")||color.len()!=1||f.get(&15)?.as_slice()!=prefix.as_bytes(){return None}
 // Studio firmware 1.0.0.162 reports 0x3B as one byte, alongside BTFM0001-00003B.
 // Accept only this observed model's short code; retain full cross-field validation.
 let matches=match code.as_slice(){
  [hi,lo]=>format!("{hi:02X}{lo:02X}")==id[2..].to_ascii_uppercase(),
  [0x3b]=>prefix=="BTFM0001"&&id.eq_ignore_ascii_case("00003B"),
  _=>false,
 };
 if !matches{return None}
 Some(Identity{model_id:id.to_ascii_uppercase(),color_id:format!("{:02X}",color[0])})
}
pub fn color_name(json:&str,kind:&str,id:&Identity)->Result<String,String>{
 let root:serde_json::Value=serde_json::from_str(json).map_err(|_|"配色资源无效")?;
 let p=crate::catalog::by_kind(kind).ok_or("未知机型")?;
 let official_alias=kind=="freeclip"&&id.model_id=="00014B"&&root["marketingName"]=="Dove"&&root["internalName"]=="Dove"&&root["productId"]=="ZAAI";
 if !p.resource_ids.contains(&id.model_id)||root["modelId"].as_str()!=Some(&id.model_id)||!(official_alias||root["marketingName"].as_str().is_some_and(|name|p.names.iter().any(|n|n==name))){return Err("配色资源与机型不符".into())}
 let name=root["resourceMap"][&id.color_id]["resourceDesc"].as_str().filter(|s|!s.is_empty()&&s.chars().count()<=80&&!s.chars().any(char::is_control)).ok_or("未收录此配色")?;
 Ok(name.strip_suffix("产品资源").filter(|s|!s.is_empty()).unwrap_or(name).into())
}
struct Handle(*mut c_void);
impl Drop for Handle{fn drop(&mut self){unsafe{WinHttpCloseHandle(self.0);}}}
fn handle(p:*mut c_void)->Result<Handle,String>{if p.is_null(){Err("无法连接配色资源".into())}else{Ok(Handle(p))}}
fn wide(s:&str)->Vec<u16>{s.encode_utf16().chain(Some(0)).collect()}
// Only a public model/color pair leaves the machine; no MAC, serial or device name.
pub fn lookup(kind:&str,id:&Identity)->Result<String,String>{
 // Exact entries verified against Huawei's 00003B.json (configUpdateTime 2024101801).
 // Keep known Studio colors available offline; unknown identities still use official lookup.
 if kind=="studio"&&id.model_id=="00003B"{match id.color_id.as_str(){"02"=>return Ok("黑色".into()),"0D"=>return Ok("金色".into()),_=>{}}}
 lookup_remote(kind,id)
}
fn lookup_remote(kind:&str,id:&Identity)->Result<String,String>{
 if !crate::catalog::by_kind(kind).is_some_and(|p|p.resource_ids.contains(&id.model_id)){return Err("机型与配色身份尚未核实".into())}
 if id.model_id.len()!=6||id.color_id.len()!=2||!id.model_id.bytes().chain(id.color_id.bytes()).all(|b|b.is_ascii_hexdigit()){return Err("配色代号无效".into())}
 unsafe{
  let session=handle(WinHttpOpen(wide("Earpan/0.1").as_ptr(),WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY,null(),null(),0))?;
  if WinHttpSetTimeouts(session.0,3000,3000,3000,3000)==0{return Err("配色查询初始化失败".into())}
  let connection=handle(WinHttpConnect(session.0,wide("smarthome-drcn.dbankcdn.cn").as_ptr(),443,0))?;
  let path=format!("/device/guide/AAM001/{0}/{0}.json",id.model_id);
  let request=handle(WinHttpOpenRequest(connection.0,wide("GET").as_ptr(),wide(&path).as_ptr(),null(),null(),null(),WINHTTP_FLAG_SECURE))?;
  let policy=WINHTTP_OPTION_REDIRECT_POLICY_NEVER;
  if WinHttpSetOption(request.0,WINHTTP_OPTION_REDIRECT_POLICY,(&policy as *const u32).cast(),4)==0{return Err("配色查询初始化失败".into())}
  if WinHttpSendRequest(request.0,null(),0,null(),0,0,0)==0{return Err(format!("配色资源请求失败 (WinHTTP {})",windows_sys::Win32::Foundation::GetLastError()))}
  if WinHttpReceiveResponse(request.0,null_mut())==0{return Err(format!("配色资源响应失败 (WinHTTP {})",windows_sys::Win32::Foundation::GetLastError()))}
  let mut status=0u32;let mut size=4;
  if WinHttpQueryHeaders(request.0,WINHTTP_QUERY_STATUS_CODE|WINHTTP_QUERY_FLAG_NUMBER,null(),(&mut status as *mut u32).cast(),&mut size,null_mut())==0||status!=200{return Err("未找到官方配色资源".into())}
  let mut bytes=vec![];let started=std::time::Instant::now();
  loop{let mut buffer=[0u8;8192];let mut read=0;if started.elapsed().as_secs()>10{return Err("配色查询超时".into())}if WinHttpReadData(request.0,buffer.as_mut_ptr().cast(),buffer.len() as u32,&mut read)==0{return Err("配色资源读取失败".into())}if read==0{break}bytes.extend_from_slice(&buffer[..read as usize]);if bytes.len()>512*1024{return Err("配色资源过大".into())}}
  color_name(std::str::from_utf8(&bytes).map_err(|_|"配色资源编码无效")?.trim_start_matches('\u{feff}'),kind,id)
 }
}
#[cfg(test)]mod tests{use super::*;
 #[test]fn expanded_color_requires_exact_catalog_product_and_name(){
  let json=r#"{"modelId":"000174","marketingName":"HUAWEI FreeBuds 7","resourceMap":{"02":{"resourceDesc":"测试色产品资源"}}}"#;
  let id=Identity{model_id:"000174".into(),color_id:"02".into()};
  assert_eq!(color_name(json,"buds7",&id).unwrap(),"测试色");
  assert!(color_name(json,"buds7i",&id).is_err());
  assert!(color_name(&json.replace("FreeBuds 7","FreeBuds 7i"),"buds7",&id).is_err());
  assert!(lookup_remote("buds7i",&id).is_err());
 }
 #[test]fn studio_live_identity_accepts_only_the_observed_short_model_code(){
  let mut f:Fields=[(2,vec![0x3b]),(10,b"BTFM0001-00003B".to_vec()),(15,b"BTFM0001".to_vec()),(25,vec![2])].into();
  assert_eq!(decode(&f),Some(Identity{model_id:"00003B".into(),color_id:"02".into()}));
  f.insert(2,vec![0x3c]);assert!(decode(&f).is_none());f.insert(2,vec![]);assert!(decode(&f).is_none());
  f.insert(2,vec![0x3b]);f.insert(10,b"BTFM0001-01003B".to_vec());assert!(decode(&f).is_none());
  f.insert(10,b"BTFT0017-00003B".to_vec());f.insert(15,b"BTFT0017".to_vec());assert!(decode(&f).is_none());
 }
 #[test]fn studio_official_color_is_selected_by_reported_code_not_default(){
  let json=r#"{"modelId":"00003B","marketingName":"HUAWEI FreeBuds Studio","defaultSubModelId":"02","resourceMap":{"02":{"resourceDesc":"黑色产品资源"},"0D":{"resourceDesc":"金色产品资源"}}}"#;
  for(code,name)in [("02","黑色"),("0D","金色")]{let identity=Identity{model_id:"00003B".into(),color_id:code.into()};assert_eq!(color_name(json,"studio",&identity).unwrap(),name);assert_eq!(lookup("studio",&identity).unwrap(),name)}
  assert!(color_name(json,"studio",&Identity{model_id:"00003B".into(),color_id:"03".into()}).is_err());
 }
 // Synthetic parser input; not a hardware capture or an authorization mapping.
 #[test]fn identity_needs_consistent_model_and_color(){let mut f:Fields=[(2,vec![0x34,0x56]),(10,b"TEST0001-123456".to_vec()),(15,b"TEST0001".to_vec()),(25,vec![2])].into();assert_eq!(decode(&f),Some(Identity{model_id:"123456".into(),color_id:"02".into()}));f.insert(2,vec![1,0x52]);assert!(decode(&f).is_none());f.remove(&25);assert!(decode(&f).is_none())}
 #[test]fn never_uses_default_color_or_another_model(){let id=Identity{model_id:"00014B".into(),color_id:"13".into()};let json=r#"{"modelId":"00014B","marketingName":"Dove","internalName":"Dove","productId":"ZAAI","defaultSubModelId":"0E","resourceMap":{"07":{"resourceDesc":"紫色"},"13":{"resourceDesc":"米色"}}}"#;assert_eq!(color_name(json,"freeclip",&id).unwrap(),"米色");assert!(color_name(json,"studio",&id).is_err());assert!(color_name(json,"freeclip",&Identity{color_id:"03".into(),..id.clone()}).is_err());assert!(color_name(&json.replace("ZAAI","unknown"),"freeclip",&id).is_err());assert!(color_name(&json.replace("00014B","000151"),"freeclip",&Identity{model_id:"000151".into(),..id}).is_err())}
}
