//! Silent native Windows toasts. Preview mode never registers or shows a toast.
use std::{collections::HashMap,sync::{Mutex,OnceLock,atomic::Ordering},time::{Duration,Instant}};
use serde::{Deserialize,Serialize};
use tauri::Manager;
use windows::{core::*,Data::Xml::Dom::XmlDocument,UI::Notifications::*,Win32::{Foundation::*,System::Com::*,UI::Notifications::*}};
pub const APP_ID:&str="dev.leisure.huawei-audio";
pub const CLSID_TEXT:&str="{781EB134-313E-4A2D-A7F4-6DBCD467D00C}";
const CLSID:GUID=GUID::from_u128(0x781eb134_313e_4a2d_a7f4_6dbcd467d00c);
#[derive(Clone,Deserialize,Serialize)]
pub struct Notice{pub kind:String,pub title:String,pub detail:String,#[serde(default)]pub device_id:String,#[serde(default)]pub device_kind:String,#[serde(default)]pub device_name:String,#[serde(default)]pub event_id:String,#[serde(default)]pub appearance:Option<crate::appearance::Identity>,#[serde(default)]pub battery:Vec<Option<u8>>}
#[derive(Serialize)]pub struct Prepared{pub xml:String,pub tag:String,pub group:String,pub silent:bool,pub battery:String}
fn esc(s:&str)->String{s.replace('&',"&amp;").replace('<',"&lt;").replace('>',"&gt;").replace('"',"&quot;").replace('\'',"&apos;")}
fn battery_notice(kind:&str,v:&[Option<u8>])->String{
 let slots:&[(usize,&str)]=match crate::catalog::by_kind(kind).map(|p|p.form.as_str()){
  Some("headband"|"neckband")=>&[(0,"catalog.1bc009fa87")],Some("glasses")=>&[(1,"catalog.ef646657bb"),(2,"catalog.f4b34216c6")],_=>&[(1,"catalog.d0b4e02237"),(2,"catalog.ebb778c56e"),(3,"catalog.1bcdbd79bf")],
 };
 let parts:Vec<String>=slots.iter().filter_map(|(i,label)|v.get(*i).copied().flatten().filter(|n|*n<=100).map(|n|format!("{} {n}%",crate::i18n::text(label)))).collect();
 if parts.is_empty(){String::new()}else{format!("🔋 {}",parts.join(" · "))}
}
fn content_key(bytes:&[u8])->String{let mut h=0xcbf29ce484222325u64;for b in bytes{h=(h^*b as u64).wrapping_mul(0x100000001b3)}format!("{h:016x}")}
fn tag(id:&str)->String{content_key(id.as_bytes())}
pub fn prepare(n:&Notice,image:&str)->std::result::Result<Prepared,String>{
 if !["connected","disconnected","low"].contains(&n.kind.as_str())||n.device_id.is_empty(){return Err("无效通知事件".into())}
 let group=if n.kind=="low"{"battery"}else{"connection"}.to_string();
 let xml=format!("<toast launch=\"open-center\" activationType=\"foreground\" duration=\"short\"><visual><binding template=\"ToastGeneric\"><text>{}</text><text>{}</text><text>{{battery}}</text><image placement=\"appLogoOverride\" src=\"{}\"/></binding></visual><actions><action content=\"{}\" arguments=\"open-center\" activationType=\"foreground\"/></actions><audio silent=\"true\"/></toast>",esc(&n.title),esc(&n.detail),esc(image),esc(crate::i18n::text("native.toast.open")));
 Ok(Prepared{xml,tag:tag(&n.device_id),group,silent:true,battery:if n.kind=="disconnected"{String::new()}else{battery_notice(&n.device_kind,&n.battery)}})
}
fn resolved_exe()->std::io::Result<std::path::PathBuf>{std::fs::canonicalize(std::env::current_exe()?)}
// NSIS installs this resource beside the executable. The toast header reads
// IconUri from the AUMID registration, independently of appLogoOverride (device art).
fn notification_icon()->std::io::Result<std::path::PathBuf>{
 let exe=resolved_exe()?;Ok(exe.with_file_name("notification-icon.png"))
}
fn icon_matches(path:&std::path::Path)->bool{
 std::fs::read(path).is_ok_and(|bytes|bytes==include_bytes!("../../public/notification-icon.png"))
}
// Canonical paths are useful for identity comparison, but IShellLink rejects
// verbatim \\?\ paths. Keep a normal Win32 path in shell links and COM commands.
fn shell_path(path:&std::path::Path)->String{let path=path.to_string_lossy();if let Some(unc)=path.strip_prefix(r"\\?\UNC\"){format!(r"\\{unc}")}else{path.strip_prefix(r"\\?\").unwrap_or(&path).to_owned()}}
// A negative Shell icon index selects the executable resource by ID.
const SHORTCUT_ICON_INDEX:i32=-(tauri::utils::platform::WINDOWS_APP_ICON_RESOURCE_ID as i32);
fn same_executable(path:&str)->bool{std::fs::canonicalize(path).ok().zip(resolved_exe().ok()).is_some_and(|(a,b)|a==b)}
fn server_command()->std::result::Result<String,String>{Ok(format!("\"{}\" --toast-activate",shell_path(&resolved_exe().map_err(|e|e.to_string())?)))}
fn server_matches(command:&str)->bool{command.strip_suffix(" --toast-activate").and_then(|v|v.strip_prefix('"')).and_then(|v|v.strip_suffix('"')).is_some_and(same_executable)}
fn com_path_matches()->bool{let hk=winreg::RegKey::predef(winreg::enums::HKEY_CURRENT_USER);hk.open_subkey(format!("Software\\Classes\\CLSID\\{CLSID_TEXT}\\LocalServer32")).and_then(|k|k.get_value::<String,_>("")).ok().is_some_and(|actual|server_matches(&actual))}
#[derive(Default,Serialize)]
#[serde(rename_all="camelCase")]
pub struct Registration{com_path_matches:bool,app_id_matches:bool,icon_matches:bool,shortcut_exists:bool,shortcut_target_matches:bool,shortcut_icon_matches:bool,shortcut_app_id_matches:bool,shortcut_clsid_matches:bool,shortcut_app_id_type:Option<u16>,shortcut_clsid_type:Option<u16>,errors:Vec<String>}
impl Registration{fn complete(&self)->bool{self.com_path_matches&&self.app_id_matches&&self.icon_matches&&self.shortcut_exists&&self.shortcut_target_matches&&self.shortcut_icon_matches&&self.shortcut_app_id_matches&&self.shortcut_clsid_matches}}
fn property_string(value:&windows::Win32::System::Com::StructuredStorage::PROPVARIANT)->Option<String>{
 use windows::Win32::System::Variant::*;
 unsafe{match value.vt(){VT_LPWSTR=>value.Anonymous.Anonymous.Anonymous.pwszVal.to_string().ok(),VT_BSTR=>Some(value.Anonymous.Anonymous.Anonymous.bstrVal.to_string()),_=>None}}
}
fn inspect_shortcut(path:&std::path::Path,r:&mut Registration)->Result<()>{
 use windows::Win32::{UI::Shell::{IShellLinkW,ShellLink,PropertiesSystem::IPropertyStore},Storage::EnhancedStorage::*,System::Variant::*};
 let _com=ComGuard::init()?;
 unsafe{
  let link:IShellLinkW=CoCreateInstance(&ShellLink,None,CLSCTX_INPROC_SERVER)?;let file:IPersistFile=link.cast()?;file.Load(&HSTRING::from(path.to_string_lossy().as_ref()),STGM_READ)?;
  let mut target=[0u16;32768];link.GetPath(&mut target,std::ptr::null_mut(),0)?;let target=String::from_utf16_lossy(&target[..target.iter().position(|x|*x==0).unwrap_or(target.len())]);r.shortcut_target_matches=same_executable(&target);
  let mut icon=[0u16;32768];let mut index=0;link.GetIconLocation(&mut icon,&mut index)?;let icon=String::from_utf16_lossy(&icon[..icon.iter().position(|x|*x==0).unwrap_or(icon.len())]);r.shortcut_icon_matches=(index==SHORTCUT_ICON_INDEX||index==0)&&same_executable(&icon);
  let props:IPropertyStore=link.cast()?;let id=props.GetValue(&PKEY_AppUserModel_ID)?;r.shortcut_app_id_type=Some(id.vt().0);r.shortcut_app_id_matches=property_string(&id).as_deref()==Some(APP_ID);
  let clsid=props.GetValue(&PKEY_AppUserModel_ToastActivatorCLSID)?;r.shortcut_clsid_type=Some(clsid.vt().0);r.shortcut_clsid_matches=clsid.vt()==VT_CLSID&&!clsid.Anonymous.Anonymous.Anonymous.puuid.is_null()&&*clsid.Anonymous.Anonymous.Anonymous.puuid==CLSID;
 }Ok(())
}
fn registration()->Registration{
 let mut r=Registration{com_path_matches:com_path_matches(),..Default::default()};
 let hk=winreg::RegKey::predef(winreg::enums::HKEY_CURRENT_USER);
 let key=hk.open_subkey(format!("Software\\Classes\\AppUserModelId\\{APP_ID}"));
 let mut shortcut=None;
 if let Ok(k)=key{
  r.app_id_matches=k.get_value::<String,_>("CustomActivator").ok().as_deref()==Some(CLSID_TEXT)&&k.get_value::<String,_>("DisplayName").ok().as_deref()==Some("耳畔");shortcut=k.get_value::<String,_>("ShortcutPath").ok();
  r.icon_matches=k.get_value::<String,_>("IconUri").ok().zip(notification_icon().ok()).is_some_and(|(actual,expected)|actual==shell_path(&expected)&&icon_matches(&expected));
 }
 let shortcut=shortcut.map(std::path::PathBuf::from).or_else(||std::env::var_os("APPDATA").map(|p|std::path::PathBuf::from(p).join("Microsoft/Windows/Start Menu/Programs/耳畔.lnk")));
 if let Some(path)=shortcut{r.shortcut_exists=path.is_file();if r.shortcut_exists{if let Err(e)=inspect_shortcut(&path,&mut r){r.errors.push(e.to_string())}}}
 r
}
pub fn initialize()->Result<ComGuard>{let hr=unsafe{CoInitializeEx(None,COINIT_APARTMENTTHREADED)};let guard=if hr==RPC_E_CHANGED_MODE{ComGuard(false)}else{hr.ok()?;ComGuard(true)};unsafe{windows::Win32::UI::Shell::SetCurrentProcessExplicitAppUserModelID(&HSTRING::from(APP_ID))?;}Ok(guard)}
pub fn registered()->bool{registration().complete()}
#[derive(Serialize)]
#[serde(rename_all="camelCase")]
struct PermissionStatus{permission_state:&'static str,permission_reason:&'static str,availability:&'static str,can_test:bool,can_open_settings:bool}
fn permission_status(registered:bool,preview:bool,value:std::result::Result<NotificationSetting,HRESULT>)->PermissionStatus{
 let state=permission_state(value);
 let reason=match value{
  Ok(NotificationSetting::Enabled)=>"allowed",
  Ok(NotificationSetting::DisabledForApplication)=>"application-disabled",
  Ok(NotificationSetting::DisabledForUser)=>"user-disabled",
  Ok(NotificationSetting::DisabledByGroupPolicy)=>"policy-disabled",
  Ok(NotificationSetting::DisabledByManifest)=>"manifest-disabled",
  Ok(_)=>"unknown-setting",
  Err(code) if code.0 as u32==0x80070490=>"first-notification",
  Err(_)=>"query-failed",
 };
 let availability=if preview{"preview"}else if !registered{"registration-incomplete"}else if state=="enabled"{"available"}else if state=="not-initialized"{"first-notification"}else{state};
 PermissionStatus{permission_state:state,permission_reason:reason,availability,can_test:!preview&&registered&&matches!(state,"enabled"|"not-initialized"),can_open_settings:!preview}
}
pub fn status()->serde_json::Value{
 let r=registration();let complete=r.complete();let result=ClosureSetting::read();let preview=crate::UI_PREVIEW.load(Ordering::Relaxed);
 let mut permission=permission_status(complete,preview,result.as_ref().map(|v|NotificationSetting(*v)).map_err(|e|e.code()));
 let activation=activation_status();if !preview&&complete&&activation.state=="failed"{permission.availability="activation-failed";permission.can_test=false;}
 let setting=result.as_ref().ok().copied();let hresult=result.as_ref().err().map(|e|format!("0x{:08X}",e.code().0 as u32));
 let setting_error=result.err().filter(|e|e.code().0 as u32!=0x80070490).map(|e|format!("通知状态查询失败 (HRESULT 0x{:08X}): {e}",e.code().0 as u32));
 let mut status=serde_json::to_value(permission).expect("static notification status");
 status.as_object_mut().unwrap().extend(serde_json::json!({"registeredForThisExecutable":complete,"resolvedExecutable":resolved_exe().ok(),"registration":r,"windowsNotificationSetting":setting,"appUserModelId":APP_ID,"windowsNotificationError":setting_error,"windowsNotificationHresult":hresult,"deliveryVerified":false,"silent":true,"preview":preview,"activation":activation,"transport":"Windows.UI.Notifications + COM activation"}).as_object().unwrap().clone());status
}
// Desktop app notifications do not use the browser Notification.requestPermission flow.
// Opening this page neither enables notifications nor changes any user's setting.
pub fn open_settings()->std::result::Result<(),String>{
 if crate::UI_PREVIEW.load(Ordering::Relaxed){return Err("演示模式不会打开 Windows 设置".into())}
 let result=unsafe{windows_sys::Win32::UI::Shell::ShellExecuteW(std::ptr::null_mut(),windows_sys::core::w!("open"),windows_sys::core::w!("ms-settings:notifications"),std::ptr::null(),std::ptr::null(),windows_sys::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL)} as isize;
 if result<=32{Err(format!("无法打开 Windows 通知设置（系统错误 {result}），请在 Windows 设置中选择“系统 → 通知”"))}else{Ok(())}
}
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
fn duplicate_policy(previous:Option<&(Instant,String)>,signature:&str)->(bool,bool){let duplicate=previous.filter(|(at,_)|at.elapsed()<Duration::from_secs(30)).is_some_and(|(_,s)|s==signature);(duplicate,duplicate)}
fn data(text:&str)->Result<NotificationData>{let d=NotificationData::new()?;d.Values()?.Insert(&HSTRING::from("battery"),&HSTRING::from(text))?;d.SetSequenceNumber(0)?;Ok(d)}
fn show_prepared(p:&Prepared,suppress:bool)->std::result::Result<(),String>{
 (||->Result<()>{let _com=ComGuard::init()?;let doc=XmlDocument::new()?;doc.LoadXml(&HSTRING::from(&p.xml))?;let toast=ToastNotification::CreateToastNotification(&doc)?;toast.SetTag(&HSTRING::from(&p.tag))?;toast.SetGroup(&HSTRING::from(&p.group))?;toast.SetData(&data(&p.battery)?)?;toast.SetSuppressPopup(suppress)?;let notifier=ToastNotificationManager::CreateToastNotifierWithId(&HSTRING::from(APP_ID))?;check_permission(notifier.Setting())?;notifier.Show(&toast)})().map_err(|e|e.to_string())
}
fn require_registered()->std::result::Result<(),String>{
 if crate::UI_PREVIEW.load(Ordering::Relaxed){return Err("演示模式禁止发送系统通知".into())}
 if !registered(){return Err("系统通知尚未注册：请使用当前用户安装版；已安装时请重新运行安装程序修复开始菜单快捷方式".into())}
 if activation_status().state=="failed"{return Err("通知点击服务启动失败，请重新启动耳畔后重试".into())}
 Ok(())
}
fn prepare_test(image:&str)->Prepared{
 Prepared{xml:format!("<toast launch=\"open-center\" activationType=\"foreground\" duration=\"short\"><visual><binding template=\"ToastGeneric\"><text>{}</text><text>{}</text><image placement=\"appLogoOverride\" src=\"{}\"/></binding></visual><actions><action content=\"{}\" arguments=\"open-center\" activationType=\"foreground\"/></actions><audio silent=\"true\"/></toast>",esc(crate::i18n::text("native.toast.testTitle")),esc(crate::i18n::text("native.toast.testBody")),esc(image),esc(crate::i18n::text("native.toast.open"))),tag:"notificationtest".into(),group:"test".into(),silent:true,battery:String::new()}
}
// Called only by the explicit user-facing test button. Status queries never call Show.
pub fn test(app:&tauri::AppHandle)->std::result::Result<String,String>{
 require_registered()?;
 let dir=app.path().app_local_data_dir().map_err(|e|e.to_string())?.join("notification-images");std::fs::create_dir_all(&dir).map_err(|e|e.to_string())?;
 let path=dir.join("earpan-test.png");std::fs::write(&path,include_bytes!("../../public/app-icon.png")).map_err(|e|e.to_string())?;
 let p=prepare_test(url::Url::from_file_path(path).map_err(|_|"通知图标路径无效")?.as_str());show_prepared(&p,false)?;Ok("submitted-to-windows".into())
}
pub fn send(app:&tauri::AppHandle,n:Notice)->std::result::Result<String,String>{
 require_registered()?;
 let dir=app.path().app_local_data_dir().map_err(|e|e.to_string())?.join("notification-images");std::fs::create_dir_all(&dir).map_err(|e|e.to_string())?;
 let model=n.appearance.as_ref().map(|i|i.model_id.as_str());let color=n.appearance.as_ref().map(|i|i.color_id.as_str());
 let asset=crate::artwork::product_path(&n.device_kind,&n.device_name,model,color).and_then(|path|app.asset_resolver().get(path)).filter(|asset|asset.bytes.starts_with(b"\x89PNG\r\n\x1a\n"));
 let bytes=asset.as_ref().map(|asset|asset.bytes.as_slice()).unwrap_or(include_bytes!("../../public/app-icon.png"));
 // The content key prevents a later application update from reusing an old cached image.
 let path=dir.join(format!("product-{}.png",content_key(bytes)));if !path.exists(){std::fs::write(&path,bytes).map_err(|e|e.to_string())?}
 let p=prepare(&n,url::Url::from_file_path(path).map_err(|_|"产品图路径无效")?.as_str())?;
 let mut sent=SENT.get_or_init(Default::default).lock().map_err(|_|"通知状态不可用")?;let key=(p.tag.clone(),p.group.clone());let signature=format!("{}:{}{}",n.event_id,p.xml,p.battery);
 let (duplicate,suppress)=duplicate_policy(sent.get(&key),&signature);
 if duplicate{return Ok("deduplicated".into())}

 show_prepared(&p,suppress)?;
 sent.insert(key,(Instant::now(),signature));Ok(if suppress{"replaced-silently"}else{"submitted-to-windows"}.into())
}

#[derive(Serialize)]pub struct UpdateOutcome{group:String,status:String}
fn update_status(result:NotificationUpdateResult)->&'static str{match result{NotificationUpdateResult::Succeeded=>"updated",NotificationUpdateResult::NotificationNotFound=>"not-found",_=>"failed"}}
pub fn update(id:&str,battery:&[Option<u8>],kind:&str)->std::result::Result<Vec<UpdateOutcome>,String>{
 if crate::UI_PREVIEW.load(Ordering::Relaxed){return Ok(vec![UpdateOutcome{group:String::new(),status:"preview-skipped".into()}])}
 if !registered(){return Ok(vec![UpdateOutcome{group:String::new(),status:"registration-incomplete".into()}])}
 let mut sent=SENT.get_or_init(Default::default).lock().map_err(|_|"通知状态不可用")?;
 (||->Result<Vec<UpdateOutcome>>{let _com=ComGuard::init()?;let notifier=ToastNotificationManager::CreateToastNotifierWithId(&HSTRING::from(APP_ID))?;let mut out=vec![];for group in ["connection","battery"]{let t=tag(id);let key=(t.clone(),group.into());let state=if sent.contains_key(&key){let result=notifier.UpdateWithTagAndGroup(&data(&battery_notice(kind,battery))?,&HSTRING::from(t),&HSTRING::from(group))?;let state=update_status(result);if state=="not-found"{sent.remove(&key);}state}else{"not-tracked"};out.push(UpdateOutcome{group:group.into(),status:state.into()});}Ok(out)})().map_err(|e|e.to_string())
}

#[implement(INotificationActivationCallback)]struct Activation{app:tauri::AppHandle}
impl INotificationActivationCallback_Impl for Activation_Impl{
 fn Activate(&self,id:&PCWSTR,args:&PCWSTR,_data:*const NOTIFICATION_USER_INPUT_DATA,_count:u32)->Result<()>{
  if unsafe{id.to_string()?}!=APP_ID||unsafe{args.to_string()?}!="open-center"{return Err(Error::from(E_INVALIDARG))}
  let app=self.app.clone();self.app.run_on_main_thread(move||{crate::show(&app,"center");}).map_err(|e|Error::new(E_FAIL,e.to_string()))?;Ok(())
 }
}
#[implement(IClassFactory)]struct Factory{app:tauri::AppHandle}
impl IClassFactory_Impl for Factory_Impl{
 fn CreateInstance(&self,outer:Ref<IUnknown>,iid:*const GUID,out:*mut *mut core::ffi::c_void)->Result<()>{if !outer.is_null(){return Err(Error::from(CLASS_E_NOAGGREGATION))}if iid.is_null()||out.is_null(){return Err(Error::from(E_POINTER))}let a:INotificationActivationCallback=Activation{app:self.app.clone()}.into();unsafe{a.query(iid,out).ok()}}
 fn LockServer(&self,_lock:BOOL)->Result<()>{Ok(())}
}
#[derive(Clone,Serialize)]struct ActivationStatus{state:&'static str,error:Option<String>}
impl Default for ActivationStatus{fn default()->Self{Self{state:"not-started",error:None}}}
static ACTIVATION:OnceLock<Mutex<ActivationStatus>>=OnceLock::new();
fn activation_status()->ActivationStatus{ACTIVATION.get_or_init(Default::default).lock().map(|s|s.clone()).unwrap_or(ActivationStatus{state:"failed",error:Some("激活服务状态不可用".into())})}
fn set_activation(state:&'static str,error:Option<String>){if let Ok(mut status)=ACTIVATION.get_or_init(Default::default).lock(){*status=ActivationStatus{state,error};}}
pub fn start_activation(app:tauri::AppHandle){
 if crate::UI_PREVIEW.load(Ordering::Relaxed){set_activation("preview",None);return}
 if !registered(){set_activation("registration-incomplete",None);return}
 set_activation("starting",None);
 std::thread::spawn(move||{
  let _com=match ComGuard::init(){Ok(com)=>com,Err(e)=>{set_activation("failed",Some(format!("COM 初始化失败：{e}")));return}};
  let f:IClassFactory=Factory{app}.into();
  match unsafe{CoRegisterClassObject(&CLSID,&f,CLSCTX_LOCAL_SERVER,REGCLS_MULTIPLEUSE)}{
   Ok(cookie)=>{set_activation("ready",None);while !crate::EXIT.load(Ordering::Relaxed){std::thread::sleep(Duration::from_millis(200))}let _=unsafe{CoRevokeClassObject(cookie)};set_activation("stopped",None);},
   Err(e)=>set_activation("failed",Some(format!("通知激活器注册失败：{e}"))),
  }
 });
}
fn write_shortcut(shortcut:&std::path::Path)->std::result::Result<(),String>{
 use windows::Win32::{UI::Shell::{IShellLinkW,ShellLink,PropertiesSystem::IPropertyStore},Storage::EnhancedStorage::*,System::{Com::StructuredStorage::PROPVARIANT,Variant::*}};
 let exe=resolved_exe().map_err(|e|e.to_string())?;
 (||->Result<()>{unsafe{let _com=ComGuard::init()?;let link:IShellLinkW=CoCreateInstance(&ShellLink,None,CLSCTX_INPROC_SERVER)?;let ep=HSTRING::from(shell_path(&exe));link.SetIconLocation(&ep,SHORTCUT_ICON_INDEX)?;link.SetPath(&ep).map_err(|e|Error::new(e.code(),format!("设置快捷方式目标：{e}")))?;let props:IPropertyStore=link.cast()?;let mut id:Vec<u16>=APP_ID.encode_utf16().chain(Some(0)).collect();// Borrowed pointers: never let PROPVARIANT free Rust-owned storage.
let mut v=std::mem::ManuallyDrop::new(PROPVARIANT::default());(*v.Anonymous.Anonymous).vt=VT_LPWSTR;(*v.Anonymous.Anonymous).Anonymous.pwszVal=PWSTR(id.as_mut_ptr());props.SetValue(&PKEY_AppUserModel_ID,&*v).map_err(|e|Error::new(e.code(),format!("写入快捷方式 AUMID：{e}")))?;(*v.Anonymous.Anonymous).vt=VT_CLSID;let mut clsid=CLSID;(*v.Anonymous.Anonymous).Anonymous.puuid=&mut clsid;props.SetValue(&PKEY_AppUserModel_ToastActivatorCLSID,&*v).map_err(|e|Error::new(e.code(),format!("写入快捷方式 CLSID：{e}")))?;props.Commit().map_err(|e|Error::new(e.code(),format!("提交快捷方式属性：{e}")))?;let file:IPersistFile=link.cast()?;file.Save(&HSTRING::from(shortcut.to_string_lossy().as_ref()),true).map_err(|e|Error::new(e.code(),format!("保存通知快捷方式：{e}")))?;Ok(())}})().map_err(|e|e.to_string())
}
pub fn register(shortcut:&std::path::Path)->std::result::Result<(),String>{
 let icon=notification_icon().map_err(|e|e.to_string())?;
 if !icon_matches(&icon){return Err("通知应用图标缺失或与当前版本不符，请重新安装耳畔".into())}
 write_shortcut(shortcut)?;
 let hk=winreg::RegKey::predef(winreg::enums::HKEY_CURRENT_USER);let (key,_)=hk.create_subkey(format!("Software\\Classes\\CLSID\\{CLSID_TEXT}\\LocalServer32")).map_err(|e|e.to_string())?;key.set_value("",&server_command()?).map_err(|e|e.to_string())?;let (key,_)=hk.create_subkey(format!("Software\\Classes\\AppUserModelId\\{APP_ID}")).map_err(|e|e.to_string())?;key.set_value("DisplayName",&"耳畔").map_err(|e|e.to_string())?;key.set_value("IconUri",&shell_path(&icon)).map_err(|e|e.to_string())?;key.set_value("IconBackgroundColor",&"00000000").map_err(|e|e.to_string())?;key.set_value("CustomActivator",&CLSID_TEXT).map_err(|e|e.to_string())?;key.set_value("ShortcutPath",&shortcut.to_string_lossy().as_ref()).map_err(|e|e.to_string())?;if !registered(){return Err("通知注册写入后的一致性检查失败".into())}Ok(())
}
pub fn unregister()->std::result::Result<(),String>{if !com_path_matches(){return Ok(())}let hk=winreg::RegKey::predef(winreg::enums::HKEY_CURRENT_USER);for p in [format!("Software\\Classes\\AppUserModelId\\{APP_ID}"),format!("Software\\Classes\\CLSID\\{CLSID_TEXT}")]{if let Err(e)=hk.delete_subkey_all(p){if e.kind()!=std::io::ErrorKind::NotFound{return Err(e.to_string())}}}Ok(())}
#[cfg(test)]mod tests{use super::*;
 #[test]fn canonical_paths_are_serialized_in_shell_compatible_form(){
 assert_eq!(shell_path(std::path::Path::new(r"\\?\C:\耳畔\huawei-audio.exe")),r"C:\耳畔\huawei-audio.exe");assert_eq!(shell_path(std::path::Path::new(r"\\?\UNC\server\share\audio.exe")),r"\\server\share\audio.exe");assert_eq!(shell_path(std::path::Path::new(r"C:\audio.exe")),r"C:\audio.exe");
 }
 #[test]
 #[ignore="requires an explicit governed scratch directory; writes only one local .lnk, never registers or sends"]
 fn persisted_shortcut_retains_both_identity_properties(){
  let dir=std::path::PathBuf::from(std::env::var_os("EARPAN_NOTIFICATION_FIXTURE_DIR").expect("set EARPan test scratch directory"));assert!(dir.is_absolute()&&dir.is_dir());let path=dir.join("notification-fixture.lnk");assert!(!path.exists(),"preserve an existing fixture");
  write_shortcut(&path).unwrap();let mut r=Registration::default();inspect_shortcut(&path,&mut r).unwrap();assert!(r.shortcut_target_matches);assert!(r.shortcut_icon_matches);assert!(r.shortcut_app_id_matches);assert!(r.shortcut_clsid_matches);println!("{}",serde_json::to_string(&r).unwrap());
 }
 #[test]fn shortcut_app_id_accepts_both_shell_string_representations(){
 use windows::Win32::System::{Com::StructuredStorage::PROPVARIANT,Variant::*};
 let bstr=PROPVARIANT::from(APP_ID);assert_eq!(bstr.vt(),VT_BSTR);assert_eq!(property_string(&bstr).as_deref(),Some(APP_ID));
 let mut text:Vec<u16>=APP_ID.encode_utf16().chain(Some(0)).collect();let mut wide=std::mem::ManuallyDrop::new(PROPVARIANT::default());unsafe{(*wide.Anonymous.Anonymous).vt=VT_LPWSTR;(*wide.Anonymous.Anonymous).Anonymous.pwszVal=PWSTR(text.as_mut_ptr());}
 assert_eq!(property_string(&wide).as_deref(),Some(APP_ID));assert_eq!(property_string(&PROPVARIANT::default()),None);assert_ne!(property_string(&PROPVARIANT::from("another.app")).as_deref(),Some(APP_ID));
 }
 #[test]fn permission_status_prioritizes_identity_and_preview_over_shared_windows_identity(){
 let missing=HRESULT(0x80070490u32 as i32);
 for setting in [Ok(NotificationSetting::Enabled),Err(missing)]{
  let portable=permission_status(false,false,setting);assert_eq!(portable.availability,"registration-incomplete");assert!(!portable.can_test);assert!(portable.can_open_settings);
  let preview=permission_status(true,true,setting);assert_eq!(preview.availability,"preview");assert!(!preview.can_test);assert!(!preview.can_open_settings);
 }
 let initial=permission_status(true,false,Err(missing));assert_eq!(initial.availability,"first-notification");assert!(initial.can_test);
 let allowed=permission_status(true,false,Ok(NotificationSetting::Enabled));assert_eq!(allowed.availability,"available");assert!(allowed.can_test);
 for (setting,reason) in [(NotificationSetting::DisabledForApplication,"application-disabled"),(NotificationSetting::DisabledForUser,"user-disabled"),(NotificationSetting::DisabledByGroupPolicy,"policy-disabled"),(NotificationSetting::DisabledByManifest,"manifest-disabled"),(NotificationSetting(50),"unknown-setting")]{let s=permission_status(true,false,Ok(setting));assert_eq!(s.availability,"disabled");assert_eq!(s.permission_reason,reason);assert!(!s.can_test);}
 let failed=permission_status(true,false,Err(E_ACCESSDENIED));assert_eq!(failed.availability,"query-failed");assert!(!failed.can_test);
 }
 #[test]fn explicit_test_is_silent_and_separate_from_device_events(){
 let p=prepare_test("file:///test&icon.png");let _com=ComGuard::init().unwrap();let doc=XmlDocument::new().unwrap();doc.LoadXml(&HSTRING::from(&p.xml)).unwrap();
 assert_eq!(p.group,"test");assert!(p.battery.is_empty());assert!(p.silent);assert!(p.xml.contains("你主动发送"));assert!(p.xml.contains("silent=\"true\""));assert!(p.xml.contains("test&amp;icon"));assert!(!p.xml.contains("{battery}"));assert!(!p.xml.contains("已连接"));
 }
 #[test]fn battery_labels_follow_physical_device_form(){
 let b=[Some(80),Some(60),Some(50),Some(40)];
 assert_eq!(battery_notice("studio",&b),"🔋 耳机 80%");
 assert_eq!(battery_notice("lacepro",&b),"🔋 耳机 80%");
 assert_eq!(battery_notice("eyewear2",&b),"🔋 左镜腿 60% · 右镜腿 50%");
 assert_eq!(battery_notice("buds7",&b),"🔋 左耳 60% · 右耳 50% · 充电盒 40%");
 assert_eq!(battery_notice("lacepro2",&[Some(255)]),"");
 }
 #[test]fn notification_battery_omits_unknown_values_and_keeps_real_zero(){
  assert_eq!(battery_notice("studio",&[Some(88)]),"🔋 耳机 88%");
  assert_eq!(battery_notice("freeclip",&[None,Some(0),None,Some(255)]),"🔋 左耳 0%");
  assert_eq!(battery_notice("freeclip",&[]),"");
  assert_eq!(battery_notice("eyewear2",&[None,Some(80),Some(70),Some(50)]),"🔋 左镜腿 80% · 右镜腿 70%");
 }
 #[test]fn first_notification_does_not_require_a_settings_record(){
 let missing=HRESULT(0x80070490u32 as i32);
 assert_eq!(permission_state(Err(missing)),"not-initialized");
 assert!(check_permission(Err(Error::from(missing))).is_ok());
 assert!(check_permission(Ok(NotificationSetting::Enabled)).is_ok());
 for state in [NotificationSetting::DisabledForApplication,NotificationSetting::DisabledForUser,NotificationSetting::DisabledByGroupPolicy,NotificationSetting::DisabledByManifest]{assert!(check_permission(Ok(state)).is_err());}
 assert!(check_permission(Err(Error::from(E_ACCESSDENIED))).is_err());
}
 #[test]fn incomplete_identity_is_never_available(){let mut r=Registration::default();assert!(!r.complete());r.com_path_matches=true;assert!(!r.complete());r.app_id_matches=true;r.shortcut_exists=true;r.shortcut_target_matches=true;r.shortcut_app_id_matches=true;assert!(!r.complete());r.shortcut_clsid_matches=true;assert!(!r.complete());r.shortcut_icon_matches=true;assert!(!r.complete());r.icon_matches=true;assert!(r.complete());r.icon_matches=false;assert!(!r.complete());r.icon_matches=true;r.shortcut_target_matches=false;assert!(!r.complete());}
 #[test]fn update_results_are_not_conflated(){assert_eq!(update_status(NotificationUpdateResult::Succeeded),"updated");assert_eq!(update_status(NotificationUpdateResult::NotificationNotFound),"not-found");assert_eq!(update_status(NotificationUpdateResult::Failed),"failed");assert_eq!(update_status(NotificationUpdateResult(99)),"failed");}
 #[test]fn duplicate_events_are_coalesced_but_reconnect_can_popup(){let recent=(Instant::now(),"same".to_string());assert_eq!(duplicate_policy(Some(&recent),"same"),(true,true));assert_eq!(duplicate_policy(Some(&recent),"reconnect"),(false,false));let old=(Instant::now()-Duration::from_secs(31),"same".to_string());assert_eq!(duplicate_policy(Some(&old),"same"),(false,false));assert_eq!(duplicate_policy(None,"same"),(false,false));}
 #[test]fn xml_is_silent_escaped_and_action_scoped(){let n=Notice{kind:"connected".into(),title:"A<&".into(),detail:"FreeClip".into(),device_id:"local".into(),device_kind:"freeclip".into(),device_name:"HUAWEI FreeClip".into(),event_id:"fixture-1".into(),appearance:None,battery:vec![None,Some(40),Some(255),Some(5)]};let p=prepare(&n,"file:///product.png").unwrap();let _com=ComGuard::init().unwrap();let doc=XmlDocument::new().unwrap();doc.LoadXml(&HSTRING::from(&p.xml)).unwrap();let toast=ToastNotification::CreateToastNotification(&doc).unwrap();toast.SetData(&data(&p.battery).unwrap()).unwrap();assert!(p.xml.contains("<audio silent=\"true\"/>"));assert!(p.xml.contains("A&lt;&amp;"));assert!(!p.xml.contains("protocol"));assert_eq!(p.battery,"🔋 左耳 40% · 充电盒 5%");assert_eq!(p.tag.len(),16);assert_eq!(p.tag,tag("local"));assert_ne!(p.tag,tag("another"));}
}
