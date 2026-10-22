//! Silent native Windows toasts. Preview mode never registers or shows a toast.
use std::{collections::HashMap,sync::{Mutex,OnceLock,atomic::Ordering},time::{Duration,Instant}};
use serde::{Deserialize,Serialize};
use tauri::Manager;
use windows::{core::*,Data::Xml::Dom::XmlDocument,UI::Notifications::*,Win32::{Foundation::*,System::Com::*,UI::Notifications::*}};
pub const APP_ID:&str="dev.leisure.huawei-audio";
pub const CLSID_TEXT:&str="{781EB134-313E-4A2D-A7F4-6DBCD467D00C}";
const CLSID:GUID=GUID::from_u128(0x781eb134_313e_4a2d_a7f4_6dbcd467d00c);
#[derive(Clone,Deserialize,Serialize)]
pub struct Notice{pub kind:String,pub title:String,pub detail:String,#[serde(default)]pub device_id:String,#[serde(default)]pub device_kind:String,#[serde(default)]pub battery:Vec<Option<u8>>}
#[derive(Serialize)]pub struct Prepared{pub xml:String,pub tag:String,pub group:String,pub silent:bool,pub battery:String}
fn esc(s:&str)->String{s.replace('&',"&amp;").replace('<',"&lt;").replace('>',"&gt;").replace('"',"&quot;").replace('\'',"&apos;")}
fn percent(v:Option<u8>)->String{v.filter(|v|*v<=100).map(|v|format!("{v}%")).unwrap_or("—".into())}
pub fn battery_text(v:&[Option<u8>])->String{format!("左耳 {} · 右耳 {} · 充电盒 {}",percent(v.get(1).copied().flatten()),percent(v.get(2).copied().flatten()),percent(v.get(3).copied().flatten()))}
fn tag(id:&str)->String{let mut h=0xcbf29ce484222325u64;for b in id.bytes(){h=(h^b as u64).wrapping_mul(0x100000001b3)}format!("{h:016x}")}
pub fn prepare(n:&Notice,image:&str)->std::result::Result<Prepared,String>{
 if !["connected","disconnected","low"].contains(&n.kind.as_str())||n.device_id.is_empty(){return Err("无效通知事件".into())}
 let group=if n.kind=="low"{"battery"}else{"connection"}.to_string();
 let xml=format!("<toast launch=\"open-center\" activationType=\"foreground\" duration=\"short\"><visual><binding template=\"ToastGeneric\"><text>{}</text><text>{}</text><text>{{battery}}</text><image placement=\"appLogoOverride\" src=\"{}\"/></binding></visual><actions><action content=\"打开控制中心\" arguments=\"open-center\" activationType=\"foreground\"/></actions><audio silent=\"true\"/></toast>",esc(&n.title),esc(&n.detail),esc(image));
 Ok(Prepared{xml,tag:tag(&n.device_id),group,silent:true,battery:battery_text(&n.battery)})
}
fn resolved_exe()->std::io::Result<std::path::PathBuf>{std::fs::canonicalize(std::env::current_exe()?)}
fn same_executable(path:&str)->bool{std::fs::canonicalize(path).ok().zip(resolved_exe().ok()).is_some_and(|(a,b)|a==b)}
fn server_command()->std::result::Result<String,String>{Ok(format!("\"{}\" --toast-activate",resolved_exe().map_err(|e|e.to_string())?.display()))}
fn server_matches(command:&str)->bool{command.strip_suffix(" --toast-activate").and_then(|v|v.strip_prefix('"')).and_then(|v|v.strip_suffix('"')).is_some_and(same_executable)}
fn com_path_matches()->bool{let hk=winreg::RegKey::predef(winreg::enums::HKEY_CURRENT_USER);hk.open_subkey(format!("Software\\Classes\\CLSID\\{CLSID_TEXT}\\LocalServer32")).and_then(|k|k.get_value::<String,_>("")).ok().is_some_and(|actual|server_matches(&actual))}
#[derive(Default,Serialize)]
#[serde(rename_all="camelCase")]
pub struct Registration{com_path_matches:bool,app_id_matches:bool,shortcut_exists:bool,shortcut_target_matches:bool,shortcut_app_id_matches:bool,shortcut_clsid_matches:bool,errors:Vec<String>}
impl Registration{fn complete(&self)->bool{self.com_path_matches&&self.app_id_matches&&self.shortcut_exists&&self.shortcut_target_matches&&self.shortcut_app_id_matches&&self.shortcut_clsid_matches}}
fn registration()->Registration{
 use windows::Win32::{UI::Shell::{IShellLinkW,ShellLink,PropertiesSystem::IPropertyStore},Storage::EnhancedStorage::*,System::Variant::*};
 let mut r=Registration{com_path_matches:com_path_matches(),..Default::default()};
 let hk=winreg::RegKey::predef(winreg::enums::HKEY_CURRENT_USER);
 let key=hk.open_subkey(format!("Software\\Classes\\AppUserModelId\\{APP_ID}"));
 let mut shortcut=None;
 if let Ok(k)=key{r.app_id_matches=k.get_value::<String,_>("CustomActivator").ok().as_deref()==Some(CLSID_TEXT)&&k.get_value::<String,_>("DisplayName").ok().as_deref()==Some("耳畔");shortcut=k.get_value::<String,_>("ShortcutPath").ok();}
 let shortcut=shortcut.map(std::path::PathBuf::from).or_else(||std::env::var_os("APPDATA").map(|p|std::path::PathBuf::from(p).join("Microsoft/Windows/Start Menu/Programs/耳畔.lnk")));
 if let Some(path)=shortcut{r.shortcut_exists=path.is_file();if r.shortcut_exists{let checked=(||->Result<()>{let _com=ComGuard::init()?;unsafe{let link:IShellLinkW=CoCreateInstance(&ShellLink,None,CLSCTX_INPROC_SERVER)?;let file:IPersistFile=link.cast()?;file.Load(&HSTRING::from(path.to_string_lossy().as_ref()),STGM_READ)?;let mut target=[0u16;32768];link.GetPath(&mut target,std::ptr::null_mut(),0)?;let target=String::from_utf16_lossy(&target[..target.iter().position(|x|*x==0).unwrap_or(target.len())]);r.shortcut_target_matches=same_executable(&target);let props:IPropertyStore=link.cast()?;let id=props.GetValue(&PKEY_AppUserModel_ID)?;r.shortcut_app_id_matches=id.vt()==VT_LPWSTR&&id.Anonymous.Anonymous.Anonymous.pwszVal.to_string()?==APP_ID;let clsid=props.GetValue(&PKEY_AppUserModel_ToastActivatorCLSID)?;r.shortcut_clsid_matches=clsid.vt()==VT_CLSID&&!clsid.Anonymous.Anonymous.Anonymous.puuid.is_null()&&*clsid.Anonymous.Anonymous.Anonymous.puuid==CLSID;}Ok(())})();if let Err(e)=checked{r.errors.push(e.to_string())}}}
 r
}
pub fn initialize()->Result<ComGuard>{let hr=unsafe{CoInitializeEx(None,COINIT_APARTMENTTHREADED)};let guard=if hr==RPC_E_CHANGED_MODE{ComGuard(false)}else{hr.ok()?;ComGuard(true)};unsafe{windows::Win32::UI::Shell::SetCurrentProcessExplicitAppUserModelID(&HSTRING::from(APP_ID))?;}Ok(guard)}
pub fn registered()->bool{registration().complete()}
pub fn status()->serde_json::Value{let r=registration();let complete=r.complete();let result=ClosureSetting::read();let permission=permission_state(result.as_ref().map(|v|NotificationSetting(*v)).map_err(|e|e.code()));let setting=result.as_ref().ok().copied();let setting_error=result.err().map(|e|format!("通知状态查询失败 (HRESULT 0x{:08X}): {e}",e.code().0 as u32));serde_json::json!({"registeredForThisExecutable":complete,"resolvedExecutable":resolved_exe().ok(),"registration":r,"windowsNotificationSetting":setting,"permissionState":permission,"appUserModelId":APP_ID,"windowsNotificationError":setting_error,"deliveryVerified":false,"silent":true,"preview":crate::UI_PREVIEW.load(Ordering::Relaxed),"transport":"Windows.UI.Notifications + COM activation"})}
// Unpackaged apps can lack a notification settings record before their first real toast.
// Do not create a hidden/dummy toast to initialize it. Windows enforces permissions on Show.
fn permission_state(value:std::result::Result<NotificationSetting,HRESULT>)->&'static str{
 match value{Ok(NotificationSetting::Enabled)=>"enabled",Ok(_)=>"disabled",Err(code) if code.0 as u32==0x80070490=>"not-initialized",Err(_)=>"query-failed"}
}
fn check_permission(value:Result<NotificationSetting>)->Result<()>{
 match value{Ok(NotificationSetting::Enabled)=>Ok(()),Ok(_)=>Err(Error::new(E_ACCESSDENIED,"Windows 已禁用此应用通知")),Err(e) if e.code().0 as u32==0x80070490=>Ok(()),Err(e)=>Err(e)}
}
struct ClosureSetting;
impl ClosureSetting{fn read()->Result<i32>{let _com=ComGuard::init()?;let notifier=ToastNotificationManager::CreateToastNotifierWithId(&HSTRING::from(APP_ID)).map_err(|e|Error::new(e.code(),format!("创建通知发送器：{e}")))?;Ok(notifier.Setting().map_err(|e|Error::new(e.code(),format!("读取通知权限：{e}")))?.0)}}

type Sent=HashMap<(String,String),(Instant,String)>;
static SENT:OnceLock<Mutex<Sent>>=OnceLock::new();
pub(crate) struct ComGuard(bool);
impl ComGuard{pub(crate) fn init()->Result<Self>{let hr=unsafe{CoInitializeEx(None,COINIT_MULTITHREADED)};if hr==RPC_E_CHANGED_MODE{return Ok(Self(false))}hr.ok()?;Ok(Self(true))}}
impl Drop for ComGuard{fn drop(&mut self){if self.0{unsafe{CoUninitialize()}}}}
fn duplicate_policy(previous:Option<&(Instant,String)>,signature:&str)->(bool,bool){let recent=previous.filter(|(at,_)|at.elapsed()<Duration::from_secs(30));(recent.is_some_and(|(_,s)|s==signature),recent.is_some())}
fn data(text:&str)->Result<NotificationData>{let d=NotificationData::new()?;d.Values()?.Insert(&HSTRING::from("battery"),&HSTRING::from(text))?;d.SetSequenceNumber(0)?;Ok(d)}
pub fn send(app:&tauri::AppHandle,n:Notice)->std::result::Result<String,String>{
 if crate::UI_PREVIEW.load(Ordering::Relaxed){return Err("演示模式禁止发送系统通知".into())}
 if !registered(){return Err("系统通知尚未注册：请使用当前用户安装版；开发/便携版不冒用其他应用身份".into())}
 let dir=app.path().app_local_data_dir().map_err(|e|e.to_string())?.join("notification-images");std::fs::create_dir_all(&dir).map_err(|e|e.to_string())?;
 let (name,bytes):(&str,&[u8])=if n.device_kind=="studio"{("studio-black.png",include_bytes!("../../public/products/studio-black.png"))}else{("freeclip.png",include_bytes!("../../public/products/freeclip-left.png"))};
 let path=dir.join(name);if !path.exists(){std::fs::write(&path,bytes).map_err(|e|e.to_string())?}
 let p=prepare(&n,url::Url::from_file_path(path).map_err(|_|"产品图路径无效")?.as_str())?;
 let mut sent=SENT.get_or_init(Default::default).lock().map_err(|_|"通知状态不可用")?;let key=(p.tag.clone(),p.group.clone());let signature=format!("{}{}",p.xml,p.battery);
 let (duplicate,suppress)=duplicate_policy(sent.get(&key),&signature);
 if duplicate{return Ok("deduplicated".into())}

 (||->Result<()>{let _com=ComGuard::init()?;let doc=XmlDocument::new()?;doc.LoadXml(&HSTRING::from(&p.xml))?;let toast=ToastNotification::CreateToastNotification(&doc)?;toast.SetTag(&HSTRING::from(&p.tag))?;toast.SetGroup(&HSTRING::from(&p.group))?;toast.SetData(&data(&p.battery)?)?;toast.SetSuppressPopup(suppress)?;let notifier=ToastNotificationManager::CreateToastNotifierWithId(&HSTRING::from(APP_ID))?;check_permission(notifier.Setting())?;notifier.Show(&toast)})().map_err(|e|e.to_string())?;
 sent.insert(key,(Instant::now(),signature));Ok(if suppress{"replaced-silently"}else{"submitted-to-windows"}.into())
}

#[derive(Serialize)]pub struct UpdateOutcome{group:String,status:String}
fn update_status(result:NotificationUpdateResult)->&'static str{match result{NotificationUpdateResult::Succeeded=>"updated",NotificationUpdateResult::NotificationNotFound=>"not-found",_=>"failed"}}
pub fn update(id:&str,battery:&[Option<u8>])->std::result::Result<Vec<UpdateOutcome>,String>{
 if crate::UI_PREVIEW.load(Ordering::Relaxed){return Ok(vec![UpdateOutcome{group:String::new(),status:"preview-skipped".into()}])}
 if !registered(){return Ok(vec![UpdateOutcome{group:String::new(),status:"registration-incomplete".into()}])}
 let mut sent=SENT.get_or_init(Default::default).lock().map_err(|_|"通知状态不可用")?;
 (||->Result<Vec<UpdateOutcome>>{let _com=ComGuard::init()?;let notifier=ToastNotificationManager::CreateToastNotifierWithId(&HSTRING::from(APP_ID))?;let mut out=vec![];for group in ["connection","battery"]{let t=tag(id);let key=(t.clone(),group.into());let state=if sent.contains_key(&key){let result=notifier.UpdateWithTagAndGroup(&data(&battery_text(battery))?,&HSTRING::from(t),&HSTRING::from(group))?;let state=update_status(result);if state=="not-found"{sent.remove(&key);}state}else{"not-tracked"};out.push(UpdateOutcome{group:group.into(),status:state.into()});}Ok(out)})().map_err(|e|e.to_string())
}

#[implement(INotificationActivationCallback)]struct Activation{app:tauri::AppHandle}
impl INotificationActivationCallback_Impl for Activation_Impl{
 fn Activate(&self,id:&PCWSTR,args:&PCWSTR,_data:*const NOTIFICATION_USER_INPUT_DATA,_count:u32)->Result<()>{
  if unsafe{id.to_string()?}!=APP_ID||unsafe{args.to_string()?}!="open-center"{return Err(Error::from(E_INVALIDARG))}
  let app=self.app.clone();self.app.run_on_main_thread(move||{if let Some(w)=app.get_webview_window("center"){let _=w.show();let _=w.set_focus();}}).map_err(|e|Error::new(E_FAIL,e.to_string()))?;Ok(())
 }
}
#[implement(IClassFactory)]struct Factory{app:tauri::AppHandle}
impl IClassFactory_Impl for Factory_Impl{
 fn CreateInstance(&self,outer:Ref<IUnknown>,iid:*const GUID,out:*mut *mut core::ffi::c_void)->Result<()>{if !outer.is_null(){return Err(Error::from(CLASS_E_NOAGGREGATION))}if iid.is_null()||out.is_null(){return Err(Error::from(E_POINTER))}let a:INotificationActivationCallback=Activation{app:self.app.clone()}.into();unsafe{a.query(iid,out).ok()}}
 fn LockServer(&self,_lock:BOOL)->Result<()>{Ok(())}
}
pub fn start_activation(app:tauri::AppHandle){if crate::UI_PREVIEW.load(Ordering::Relaxed)||!registered(){return}std::thread::spawn(move||{unsafe{if CoInitializeEx(None,COINIT_MULTITHREADED).is_err(){return}let f:IClassFactory=Factory{app}.into();if let Ok(cookie)=CoRegisterClassObject(&CLSID,&f,CLSCTX_LOCAL_SERVER,REGCLS_MULTIPLEUSE){while !crate::EXIT.load(Ordering::Relaxed){std::thread::sleep(Duration::from_millis(200))}let _=CoRevokeClassObject(cookie);}CoUninitialize();}});}
pub fn register(shortcut:&std::path::Path)->std::result::Result<(),String>{
 use windows::Win32::{UI::Shell::{IShellLinkW,ShellLink,PropertiesSystem::IPropertyStore},Storage::EnhancedStorage::*,System::{Com::StructuredStorage::PROPVARIANT,Variant::*}};
 let exe=resolved_exe().map_err(|e|e.to_string())?;
 (||->Result<()>{unsafe{let _com=ComGuard::init()?;let link:IShellLinkW=CoCreateInstance(&ShellLink,None,CLSCTX_INPROC_SERVER)?;let ep=HSTRING::from(exe.to_string_lossy().as_ref());link.SetPath(&ep)?;let props:IPropertyStore=link.cast()?;let mut id:Vec<u16>=APP_ID.encode_utf16().chain(Some(0)).collect();// Borrowed pointers: never let PROPVARIANT free Rust-owned storage.
let mut v=std::mem::ManuallyDrop::new(PROPVARIANT::default());(*v.Anonymous.Anonymous).vt=VT_LPWSTR;(*v.Anonymous.Anonymous).Anonymous.pwszVal=PWSTR(id.as_mut_ptr());props.SetValue(&PKEY_AppUserModel_ID,&*v)?;(*v.Anonymous.Anonymous).vt=VT_CLSID;let mut clsid=CLSID;(*v.Anonymous.Anonymous).Anonymous.puuid=&mut clsid;props.SetValue(&PKEY_AppUserModel_ToastActivatorCLSID,&*v)?;props.Commit()?;let file:IPersistFile=link.cast()?;file.Save(&HSTRING::from(shortcut.to_string_lossy().as_ref()),true)?;Ok(())}})().map_err(|e|e.to_string())?;
 let hk=winreg::RegKey::predef(winreg::enums::HKEY_CURRENT_USER);let (key,_)=hk.create_subkey(format!("Software\\Classes\\CLSID\\{CLSID_TEXT}\\LocalServer32")).map_err(|e|e.to_string())?;key.set_value("",&server_command()?).map_err(|e|e.to_string())?;let (key,_)=hk.create_subkey(format!("Software\\Classes\\AppUserModelId\\{APP_ID}")).map_err(|e|e.to_string())?;key.set_value("DisplayName",&"耳畔").map_err(|e|e.to_string())?;key.set_value("CustomActivator",&CLSID_TEXT).map_err(|e|e.to_string())?;key.set_value("ShortcutPath",&shortcut.to_string_lossy().as_ref()).map_err(|e|e.to_string())?;if !registered(){return Err("通知注册写入后的一致性检查失败".into())}Ok(())
}
pub fn unregister()->std::result::Result<(),String>{if !com_path_matches(){return Ok(())}let hk=winreg::RegKey::predef(winreg::enums::HKEY_CURRENT_USER);for p in [format!("Software\\Classes\\CLSID\\{CLSID_TEXT}"),format!("Software\\Classes\\AppUserModelId\\{APP_ID}")]{hk.delete_subkey_all(p).map_err(|e|e.to_string())?}Ok(())}
#[cfg(test)]mod tests{use super::*;
 #[test]fn first_notification_does_not_require_a_settings_record(){
 let missing=HRESULT(0x80070490u32 as i32);
 assert_eq!(permission_state(Err(missing)),"not-initialized");
 assert!(check_permission(Err(Error::from(missing))).is_ok());
 assert!(check_permission(Ok(NotificationSetting::Enabled)).is_ok());
 for state in [NotificationSetting::DisabledForApplication,NotificationSetting::DisabledForUser,NotificationSetting::DisabledByGroupPolicy,NotificationSetting::DisabledByManifest]{assert!(check_permission(Ok(state)).is_err());}
 assert!(check_permission(Err(Error::from(E_ACCESSDENIED))).is_err());
}
 #[test]fn incomplete_identity_is_never_available(){let mut r=Registration::default();assert!(!r.complete());r.com_path_matches=true;assert!(!r.complete());r.app_id_matches=true;r.shortcut_exists=true;r.shortcut_target_matches=true;r.shortcut_app_id_matches=true;assert!(!r.complete());r.shortcut_clsid_matches=true;assert!(r.complete());r.shortcut_target_matches=false;assert!(!r.complete());}
 #[test]fn update_results_are_not_conflated(){assert_eq!(update_status(NotificationUpdateResult::Succeeded),"updated");assert_eq!(update_status(NotificationUpdateResult::NotificationNotFound),"not-found");assert_eq!(update_status(NotificationUpdateResult::Failed),"failed");assert_eq!(update_status(NotificationUpdateResult(99)),"failed");}
 #[test]fn duplicate_events_and_reconnect_are_coalesced(){let recent=(Instant::now(),"same".to_string());assert_eq!(duplicate_policy(Some(&recent),"same"),(true,true));assert_eq!(duplicate_policy(Some(&recent),"reconnect"),(false,true));let old=(Instant::now()-Duration::from_secs(31),"same".to_string());assert_eq!(duplicate_policy(Some(&old),"same"),(false,false));assert_eq!(duplicate_policy(None,"same"),(false,false));}
 #[test]fn xml_is_silent_escaped_and_action_scoped(){let n=Notice{kind:"connected".into(),title:"A<&".into(),detail:"FreeClip".into(),device_id:"local".into(),device_kind:"freeclip".into(),battery:vec![None,Some(40),Some(255),Some(5)]};let p=prepare(&n,"file:///product.png").unwrap();let _com=ComGuard::init().unwrap();let doc=XmlDocument::new().unwrap();doc.LoadXml(&HSTRING::from(&p.xml)).unwrap();let toast=ToastNotification::CreateToastNotification(&doc).unwrap();toast.SetData(&data(&p.battery).unwrap()).unwrap();assert!(p.xml.contains("<audio silent=\"true\"/>"));assert!(p.xml.contains("A&lt;&amp;"));assert!(!p.xml.contains("protocol"));assert_eq!(p.battery,"左耳 40% · 右耳 — · 充电盒 5%");assert_eq!(p.tag.len(),16);assert_eq!(p.tag,tag("local"));assert_ne!(p.tag,tag("another"));}
}
