#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod bluetooth;
mod i18n;
mod center;
mod reconnect;
mod desktop;
mod public_json;
mod autostart;
#[tauri::command]
fn autostart_status()->Result<bool,String>{if UI_PREVIEW.load(Ordering::Relaxed){return Err("预览环境不访问启动项".into())}autostart::status()}
#[tauri::command]
fn set_autostart(enabled:bool)->Result<bool,String>{if UI_PREVIEW.load(Ordering::Relaxed){return Err("预览环境不修改启动项".into())}autostart::set(enabled)}
#[tauri::command]
fn center_ready()->center::State{center::state()}
#[tauri::command]
fn center_composition(window:tauri::WebviewWindow)->bool{window.hwnd().map(earpan_composition::available).unwrap_or(false)}
#[tauri::command]
fn center_drag_regions(window:tauri::WebviewWindow,regions:Vec<[f32;4]>){if window.label()=="center"{if let Ok(hwnd)=window.hwnd(){earpan_composition::drag_regions(hwnd,regions)}}}
#[tauri::command]
fn center_appearance(app:tauri::AppHandle,solid:bool){
 let dark=preview_theme().map(|t|t=="dark").unwrap_or_else(||app.get_webview_window("center").and_then(|w|w.theme().ok())==Some(tauri::Theme::Dark));
 center::appearance(&app,dark,solid);
}
#[tauri::command]
fn close_center(app:tauri::AppHandle){center::dismiss(&app)}
#[tauri::command]
fn finish_center_close(app:tauri::AppHandle,generation:u64){center::hide(&app,generation)}
#[tauri::command]
async fn connect_device(id:String)->Result<(),String>{if UI_PREVIEW.load(Ordering::Relaxed){return Err("预览环境不连接设备".into())}tauri::async_runtime::spawn_blocking(move||reconnect::connect(&id)).await.map_err(|e|e.to_string())?}

mod catalog;
mod supported;
mod clip2;
#[tauri::command]
async fn probe_clip2_extra(id:String,key:String)->Result<supported::Update,String>{
 tauri::async_runtime::spawn_blocking(move||device_io::read(format!("clip2_extra:{key}:{id}"),||{let _operation=control::Operation::acquire()?;supported::probe_clip2_extra(&id,&key)})).await.map_err(|e|e.to_string())?
}
// Only the main webview owns low-battery reminders. Forward the reading
// from a Control Center probe without opening another Bluetooth session.
fn forward_panel_reading(window: &tauri::WebviewWindow, id: &str, reading: &bluetooth::Reading) {
    if window.label() == "center" && !preview_mode() {
        let _ = window.emit_to("main", "reading", serde_json::json!({
            "id": id, "result": { "Ok": reading }
        }));
    }
}
#[tauri::command]
async fn probe_supported(window: tauri::WebviewWindow, id: String) -> Result<supported::Snapshot, String> {
    let target = id.clone();
    let snapshot = tauri::async_runtime::spawn_blocking(move || {
        device_io::read(format!("probe_supported:{id}"), || {
            let _operation = control::Operation::acquire()?;
            supported::probe(&id)
        })
    }).await.map_err(|e| e.to_string())??;
    forward_panel_reading(&window, &target, &snapshot.reading);
    Ok(snapshot)
}
#[tauri::command]
async fn set_supported(id:String,key:String,value:u8,expected:u8,expected_mode:Option<u8>)->Result<supported::Update,String>{
 tauri::async_runtime::spawn_blocking(move||{let _g=device_io::foreground(&id)?;let _operation=control::Operation::acquire()?;supported::set(&id,&key,value,expected,expected_mode)}).await.map_err(|e|e.to_string())?
}
mod events;
#[tauri::command]
fn device_events(after:Option<u64>)->events::Batch{events::since(after)}
#[tauri::command]
async fn refresh_freeclip_connections(app:tauri::AppHandle,id:String,fresh:Option<bool>)->Result<Vec<freeclip::Peer>,String>{
 let target=id.clone();
 let result=tauri::async_runtime::spawn_blocking(move||{let read=if fresh.unwrap_or(false){device_io::fresh_peer_read}else{device_io::read};read(format!("refresh_freeclip_connections:{id}"),||{let _operation=control::Operation::acquire()?;freeclip::peers(&id)})}).await.map_err(|e|e.to_string())?;
 if let Ok(peers)=&result{let _=app.emit("peer_snapshot",serde_json::json!({"id":target,"sampled":events::now(),"connections":{"peers":peers,"peers_error":null}}));}
 result
}
mod appearance;
mod artwork;
#[tauri::command]
async fn lookup_color(kind:String,identity:appearance::Identity)->Result<String,String>{tauri::async_runtime::spawn_blocking(move||appearance::lookup(&kind,&identity)).await.map_err(|e|e.to_string())?}
mod control;
mod device_io;
mod transport_trace;
mod diagnostics;
#[tauri::command]
fn diagnostic_status()->Result<diagnostics::Status,String>{diagnostics::status()}
#[tauri::command]
fn set_diagnostic_logging(enabled:bool)->Result<diagnostics::Status,String>{diagnostics::set(enabled)}
#[tauri::command]
fn open_diagnostic_directory()->Result<(),String>{diagnostics::open_directory()}
mod freeclip;
mod studio;
#[tauri::command]
async fn read_studio_extra(id:String,key:String)->Result<studio::extra::Extra,String>{
 if preview_mode(){return Err("预览环境不访问设备".into())}
 tauri::async_runtime::spawn_blocking(move||{let _g=device_io::foreground(&id)?;let _operation=control::Operation::acquire()?;studio::extra::read(&id,&key)}).await.map_err(|e|e.to_string())?
}
#[tauri::command]
async fn set_studio_extra(id:String,key:String,tag:u8,value:u8,expected:u8,expected_fields:protocol::Fields)->Result<studio::extra::Extra,String>{
 if preview_mode(){return Err("预览环境不修改设备".into())}
 tauri::async_runtime::spawn_blocking(move||{let _g=device_io::foreground(&id)?;let _operation=control::Operation::acquire()?;studio::extra::set(&id,&key,tag,value,expected,&expected_fields)}).await.map_err(|e|e.to_string())?
}
mod protocol;
mod frame;
mod tray_appearance;
mod tray_menu;
mod notifications;
use std::sync::{
    atomic::{AtomicBool, Ordering},
};
use tauri::{
    tray::TrayIconBuilder,
    Emitter, Manager,
};

static EXIT: AtomicBool = AtomicBool::new(false);
pub static UI_PREVIEW:AtomicBool=AtomicBool::new(false);
fn preview_theme()->Option<String>{if !UI_PREVIEW.load(Ordering::Relaxed){return None}std::env::args().find_map(|a|a.strip_prefix("--preview-theme=").map(str::to_owned)).filter(|t|t=="light"||t=="dark")}
#[tauri::command]
fn preview_mode()->bool{UI_PREVIEW.load(Ordering::Relaxed)}
#[tauri::command]
async fn observe_events(id:String)->Result<Vec<freeclip::Observed>,String>{tauri::async_runtime::spawn_blocking(move||{let _g=device_io::foreground(&id)?;let _operation=control::Operation::acquire()?;if bluetooth::devices()?.iter().any(|d|d.id==id&&d.kind=="studio"){studio::observe(&id)}else{freeclip::observe(&id)}}).await.map_err(|e|e.to_string())?}
#[tauri::command]
async fn probe_features(id:String)->Result<freeclip::Features,String>{tauri::async_runtime::spawn_blocking(move||device_io::read(format!("probe_features:{id}"),||{let _operation=control::Operation::acquire()?;freeclip::probe(&id)})).await.map_err(|e|e.to_string())?}
#[tauri::command]
async fn set_feature(id:String,key:String,value:u8)->Result<freeclip::Setting,String>{tauri::async_runtime::spawn_blocking(move||{let _g=device_io::foreground(&id)?;let _operation=control::Operation::acquire()?;freeclip::set(&id,&key,value)}).await.map_err(|e|e.to_string())?}
#[tauri::command]
async fn manage_peer(id:String,address:String,action:String)->Result<Vec<freeclip::Peer>,String>{tauri::async_runtime::spawn_blocking(move||{let _g=device_io::foreground(&id)?;let _operation=control::Operation::acquire()?;freeclip::manage_peer(&id,&address,&action)}).await.map_err(|e|e.to_string())?}
#[tauri::command]
fn set_native_theme(window: tauri::WebviewWindow) -> Result<bool, String> {
    let preview_theme=preview_theme();
    let theme = preview_theme.as_deref().unwrap_or("system");
    let t = match theme {
        "dark" => Some(tauri::Theme::Dark),
        "light" => Some(tauri::Theme::Light),
        _ => None,
    };
    window.set_theme(t).map_err(|e| e.to_string())?;

    if !["main","center"].contains(&window.label()) {
        return Ok(false);
    }
    let dark = match theme{"dark"=>true,"light"=>false,_=>window.theme().unwrap_or(tauri::Theme::Light)==tauri::Theme::Dark};
    let _=window_vibrancy::clear_mica(&window);
    // Windows' undecorated shadow also adds a stationary 1px native border.
    // Keep the transparent host frame-free so the whole visible panel can animate.
    if window.label()=="center" {window.set_shadow(false).map_err(|e|e.to_string())?;}
    let applied = window.label()=="main" && window_vibrancy::apply_mica(&window, Some(dark)).is_ok();
    let color = if applied || window.label()=="center" {
        tauri::window::Color(0, 0, 0, 0)
    } else if dark {
        tauri::window::Color(25, 27, 35, 255)
    } else {
        tauri::window::Color(243, 244, 248, 255)
    };
    window
        .set_background_color(Some(color))
        .map_err(|e| e.to_string())?;
    // Invalidate child WebView and non-client material together after a theme switch.
    if let Ok(hwnd)=window.hwnd(){unsafe{use windows_sys::Win32::Graphics::Gdi::*;RedrawWindow(hwnd.0 as _,std::ptr::null(),std::ptr::null_mut(),RDW_INVALIDATE|RDW_ERASE|RDW_FRAME|RDW_ALLCHILDREN|RDW_UPDATENOW);}}
    Ok(applied)
}
mod discovery;
#[tauri::command]
async fn list_devices(app: tauri::AppHandle) -> Result<Vec<bluetooth::Device>, String> {
    tauri::async_runtime::spawn_blocking(move || discovery::scan(&app))
        .await.map_err(|e| e.to_string())?
}
#[tauri::command]
async fn read_device(app: tauri::AppHandle, id: String) -> Result<bluetooth::Reading, String> {
    let target = id.clone();
    let result = tauri::async_runtime::spawn_blocking(move || device_io::read(format!("reading:{id}"),|| {
        let _operation=control::Operation::acquire()?;
        bluetooth::read(&id)
    }))
    .await
    .map_err(|e| e.to_string())?;
    if result.is_ok(){let _ = app.emit("reading", serde_json::json!({"id":target,"result":result}));}
    result
}
#[tauri::command]
async fn set_eq(
    app: tauri::AppHandle,
    id: String,
    preset: u8,
) -> Result<bluetooth::EqUpdate, String> {
    let target = id.clone();
    let result = tauri::async_runtime::spawn_blocking(move || {
        let _guard=device_io::foreground(&id)?;
        let _operation=control::Operation::acquire()?;
        bluetooth::set_eq(&id, preset)
    })
    .await
    .map_err(|e| e.to_string())?;
    let _ = app.emit("eq-update", serde_json::json!({"id":target,"result":result}));
    result
}
#[tauri::command]
fn show_window(app: tauri::AppHandle, label: String) -> Result<(), String> {
    if !["main", "center"].contains(&label.as_str()) {
        return Err("无效窗口".into());
    }
    if label=="center" {return center::show(&app)}
    let w = app.get_webview_window(&label).ok_or("窗口不存在")?;
    if !w.is_visible().map_err(|e|e.to_string())? {w.show().map_err(|e| e.to_string())?;}
    if w.is_minimized().map_err(|e|e.to_string())? {w.unminimize().map_err(|e| e.to_string())?;}
    w.set_focus().map_err(|e| e.to_string())
}
#[tauri::command]
fn hide_window(window: tauri::WebviewWindow) -> Result<(), String> {
    if window.label()=="center"{center::dismiss(window.app_handle());return Ok(())}
    window.hide().map_err(|e| e.to_string())
}
#[tauri::command]
fn quit(app: tauri::AppHandle) {
    EXIT.store(true, Ordering::SeqCst);
    app.exit(0)
}
#[tauri::command]
async fn connection_battery(id:String)->Result<bluetooth::Reading,String>{
 tauri::async_runtime::spawn_blocking(move||device_io::read(format!("battery:{id}"),||{let _operation=control::Operation::acquire()?;bluetooth::battery_only(&id)})).await.map_err(|e|e.to_string())?
}
#[tauri::command]
fn notify(app:tauri::AppHandle,notice:notifications::Notice)->Result<String,String>{notifications::send(&app,notice)}
#[tauri::command]
fn prepare_notification(notice:notifications::Notice)->Result<notifications::Prepared,String>{notifications::prepare(&notice,"file:///preview-product.png")}
#[tauri::command]
fn notification_status()->serde_json::Value{notifications::status()}
#[tauri::command]
async fn test_notification(app:tauri::AppHandle)->Result<String,String>{tauri::async_runtime::spawn_blocking(move||notifications::test(&app)).await.map_err(|e|e.to_string())?}
#[tauri::command]
fn open_notification_settings()->Result<(),String>{notifications::open_settings()}
#[tauri::command]
fn update_notification(id:String,battery:Vec<Option<u8>>,kind:Option<String>)->Result<Vec<notifications::UpdateOutcome>,String>{notifications::update(&id,&battery,kind.as_deref().unwrap_or(""))}
fn show(app: &tauri::AppHandle, label: &str) {
    if label=="center"{let _=center::show(app);return}
    if let Some(w) = app.get_webview_window(label) {
        if !w.is_visible().unwrap_or(false) {let _ = w.show();}
        if w.is_minimized().unwrap_or(false) {let _ = w.unminimize();}
        let _ = w.set_focus();
    }
}
#[tauri::command]
async fn probe_studio(window: tauri::WebviewWindow, id: String) -> Result<studio::Snapshot, String> {
    let target = id.clone();
    let snapshot = tauri::async_runtime::spawn_blocking(move || {
        device_io::read(format!("probe_studio:{id}"), || {
            let _operation = control::Operation::acquire()?;
            studio::probe(&id)
        })
    }).await.map_err(|e| e.to_string())??;
    forward_panel_reading(&window, &target, &snapshot.reading);
    Ok(snapshot)
}
#[tauri::command]
async fn set_studio(id:String,key:String,value:u8,expected:u8,expected_mode:u8)->Result<studio::SettingUpdate,String>{tauri::async_runtime::spawn_blocking(move||{let _g=device_io::foreground(&id)?;let _operation=control::Operation::acquire()?;studio::set(&id,&key,value,expected,expected_mode)}).await.map_err(|e|e.to_string())?}
#[tauri::command]
async fn read_studio_setting(id:String,key:String)->Result<studio::SettingUpdate,String>{tauri::async_runtime::spawn_blocking(move||{let _g=device_io::foreground(&id)?;let _operation=control::Operation::acquire()?;studio::read_setting(&id,&key)}).await.map_err(|e|e.to_string())?}
#[tauri::command]
async fn manage_studio_peer(id:String,address:String,action:String)->Result<freeclip::PeerListing,String>{tauri::async_runtime::spawn_blocking(move||{let _g=device_io::foreground(&id)?;let _operation=control::Operation::acquire()?;studio::manage_peer(&id,&address,&action)}).await.map_err(|e|e.to_string())?}
#[tauri::command]
async fn refresh_studio_connections(app:tauri::AppHandle,id:String,fresh:Option<bool>)->Result<studio::Connections,String>{
 let target=id.clone();
 let result=tauri::async_runtime::spawn_blocking(move||{let read=if fresh.unwrap_or(false){device_io::fresh_peer_read}else{device_io::read};read(format!("refresh_studio_connections:{id}"),||{let _operation=control::Operation::acquire()?;studio::connections(&id)})}).await.map_err(|e|e.to_string())?;
 if let Ok(connections)=&result{let _=app.emit("peer_snapshot",serde_json::json!({"id":target,"sampled":events::now(),"connections":connections}));}
 result
}
fn main() {
    if std::env::args().any(|a|["--diagnose","--probe-features","--observe-events","--studio-diagnose","--studio-observe","--studio-explore","--diagnose-color","--diagnose-connections","--diagnose-supported"].contains(&a.as_str())){transport_trace::start()}
    let _notification_runtime=notifications::initialize();
    UI_PREVIEW.store(std::env::args().any(|a|a=="--ui-preview"),Ordering::Relaxed);
    if UI_PREVIEW.load(Ordering::Relaxed)&&std::env::args().any(|a|a=="--preview-slow-motion"){earpan_composition::set_preview_motion_scale(12);}
    if UI_PREVIEW.load(Ordering::Relaxed)&&std::env::args().any(|a|["--register-notifications","--unregister-notifications","--observe-events","--probe-features","--diagnose","--studio-diagnose","--studio-observe","--studio-explore","--diagnose-color","--diagnose-connections","--diagnose-supported"].contains(&a.as_str())){eprintln!("Preview mode forbids external diagnostics and registration");std::process::exit(1)}
    if std::env::args().any(|a|a=="--diagnose-supported") {
        let args=std::env::args().skip_while(|a|a!="--diagnose-supported").skip(1).collect::<Vec<_>>();
        if args.len()!=2 {eprintln!("Usage: --diagnose-supported <profile-kind> <output.json>");std::process::exit(1)}
        let result=control::Operation::acquire().and_then(|_operation|{
            let p=catalog::by_kind(&args[0]).filter(|p|p.extended()).ok_or("未知扩展机型；未发送查询")?;
            let devices=bluetooth::devices()?;
            let candidates=devices.iter().filter(|d|d.connected&&d.kind==p.kind).collect::<Vec<_>>();
            if candidates.len()!=1{return Err("需要恰好一台已连接的指定机型；未发送查询".into())}
            supported::probe(&candidates[0].id).map(|s|serde_json::json!({
                "kind":p.kind,"reading":s.reading,"states":s.states,"controls":s.controls,
                "identityVerified":s.identity_verified,"peersComplete":s.peers_complete,"peersError":s.peers_error,
                "peers":s.peers.iter().map(|p|serde_json::json!({"state":p.state,"preferred":p.preferred,"autoConnect":p.auto_connect})).collect::<Vec<_>>(),"settingsWrites":0
            }))
        });
        transport_trace::write(&args[1],&result);return;
    }
    if let Some(path)=std::env::args().skip_while(|a|a!="--register-notifications").nth(1){if let Err(e)=notifications::register(std::path::Path::new(&path)){eprintln!("{e}");std::process::exit(1)}return}
    if std::env::args().any(|a|a=="--unregister-notifications"){if notifications::unregister().is_err(){std::process::exit(1)}return}
    if let Some(path)=std::env::args().skip_while(|a|a!="--observe-events").nth(1){let result=control::Operation::acquire().and_then(|_operation|bluetooth::devices().and_then(|ds|{let d=ds.iter().find(|d|d.kind=="freeclip"&&d.connected).ok_or("FreeClip 未连接")?;freeclip::observe(&d.id)}));transport_trace::write(&path,&result);return;}

    if let Some(path)=std::env::args().skip_while(|a|a!="--probe-features").nth(1){let result=control::Operation::acquire().and_then(|_operation|bluetooth::devices().and_then(|ds|{let d=ds.iter().find(|d|d.kind=="freeclip"&&d.connected).ok_or("FreeClip 未连接")?;freeclip::probe(&d.id)}));transport_trace::write(&path,&result);return;}
    if let Some(path)=std::env::args().skip_while(|a|a!="--diagnose-color").nth(1){let result=control::Operation::acquire().and_then(|_operation|bluetooth::devices().and_then(|ds|{let connected=ds.iter().filter(|d|d.connected).collect::<Vec<_>>();if connected.is_empty(){return Err("未检测到已连接耳机；未发送查询".into())}Ok(connected.into_iter().map(|d|appearance::diagnose(&d.id,&d.kind)).collect::<Vec<_>>())}));transport_trace::write(&path,&result);return;}
    if let Some(path)=std::env::args().skip_while(|a|a!="--diagnose-connections").nth(1){let result=control::Operation::acquire().and_then(|_operation|bluetooth::devices().and_then(|ds|{let d=ds.iter().find(|d|d.kind=="studio"&&d.connected).ok_or("Studio 未连接")?;studio::connections(&d.id).map(|c|serde_json::json!({"dual_enabled":c.dual_enabled,"dual_error":c.dual_error,"peers_error":c.peers_error,"peers_complete":c.peers_complete,"peers_notice":c.peers_notice,"peers":c.peers.iter().map(|p|serde_json::json!({"state":p.state,"preferred":p.preferred,"auto_connect":p.auto_connect})).collect::<Vec<_>>(),"settingsWrites":0}))}));transport_trace::write(&path,&result);return;}
    if let Some(path)=std::env::args().skip_while(|a|a!="--audio-reconnect-status").nth(1){transport_trace::write(&path,&reconnect::availability());return;}
    if let Some(path)=std::env::args().skip_while(|a|a!="--inventory").nth(1){let result=bluetooth::devices().map(|ds|ds.into_iter().map(|d|serde_json::json!({"kind":d.kind,"connected":d.connected})).collect::<Vec<_>>());transport_trace::write(&path,&result);return;}
    if let Some(path)=std::env::args().skip_while(|a|a!="--studio-explore").nth(1){let result=control::Operation::acquire().and_then(|_operation|bluetooth::devices().and_then(|ds|{let d=ds.iter().find(|d|d.kind=="studio"&&d.connected).ok_or("Studio 未连接")?;studio::explore(&d.id)}));transport_trace::write(&path,&result);return;}
    if let Some(path)=std::env::args().skip_while(|a|a!="--studio-observe").nth(1){let result=control::Operation::acquire().and_then(|_operation|bluetooth::devices().and_then(|ds|{let d=ds.iter().find(|d|d.kind=="studio"&&d.connected).ok_or("Studio 未连接")?;studio::observe(&d.id)}));transport_trace::write(&path,&result);return;}
    if let Some(path)=std::env::args().skip_while(|a|a!="--studio-diagnose").nth(1){let result=control::Operation::acquire().and_then(|_operation|bluetooth::devices().and_then(|ds|{let d=ds.iter().find(|d|d.kind=="studio"&&d.connected).ok_or("Studio 未连接；未发送协议查询")?;studio::probe(&d.id)}));transport_trace::write(&path,&result);return;}
    if let Some(path)=std::env::args().skip_while(|a|a!="--runtime-status").nth(1){std::fs::write(path,serde_json::to_vec_pretty(&notifications::status()).unwrap()).expect("诊断文件写入失败");return;}
    if let Some(path) = std::env::args().skip_while(|a| a != "--diagnose").nth(1) {
        let result = control::Operation::acquire().and_then(|_operation|bluetooth::devices().map(|ds| {
            ds.into_iter()
                .map(|d| {
                    let reading = if d.connected && d.kind == "freeclip" {
                        Some(bluetooth::read(&d.id))
                    } else {
                        transport_trace::record("skipped",format!("{}: connected={}, supported-read={}",d.kind,d.connected,d.kind=="freeclip"));
                        None
                    };
                    serde_json::json!({"name":d.name,"connected":d.connected,"reading":reading})
                })
                .collect::<Vec<_>>()
        }));
        transport_trace::write(&path,&result);
        return;
    }
    let preview=UI_PREVIEW.load(Ordering::Relaxed);
    // Preview must not activate an already running installed instance or share
    // its WebView preferences. Smoke tests provide their own governed profile.
    if preview && std::env::var_os("WEBVIEW2_USER_DATA_FOLDER").is_none() {
        if let Some(local)=std::env::var_os("LOCALAPPDATA") {
            std::env::set_var("WEBVIEW2_USER_DATA_FOLDER",std::path::PathBuf::from(local).join("dev.leisure.huawei-audio/preview-profile"));
        }
    }
    let builder=tauri::Builder::default();
    let builder=if preview {builder} else {builder.plugin(tauri_plugin_single_instance::init(|app, args, _| {
            if !args.iter().any(|a|a=="--autostart"){show(app, if args.iter().any(|a|a=="--toast-activate"){"center"}else{"main"})}
        }))};
    let context=tauri::generate_context!();
    let open_main = frame::show_on_startup(std::env::args().skip(1));
    builder
        .invoke_handler(tauri::generate_handler![
            center_ready, center_composition, center_drag_regions, center_appearance, close_center, finish_center_close, connect_device, list_devices, lookup_color, device_events, refresh_freeclip_connections, probe_supported, set_supported,
            preview_mode, diagnostic_status, set_diagnostic_logging, open_diagnostic_directory, probe_clip2_extra,
            autostart_status, set_autostart, i18n::set_display_language,
            desktop::open_bluetooth_settings, desktop::check_app_update, desktop::open_app_releases,
            read_device,
            set_eq,
            read_studio_extra, set_studio_extra, probe_features, probe_studio, set_studio, read_studio_setting, manage_studio_peer,refresh_studio_connections,
            observe_events,
            set_feature,
            manage_peer,
            show_window,
            hide_window,
            quit,
            notify, connection_battery, prepare_notification, notification_status, test_notification, open_notification_settings, update_notification,
            set_native_theme
        ])
        .setup(move |app| {
            // The window starts hidden: let Windows recalculate the custom
            // non-client area before it can paint the first visible frame.
            let main_window = app.get_webview_window("main").ok_or("主窗口不存在")?;
            frame::install(&main_window)?;
            diagnostics::init();
            let event_handle = app.handle().clone();
            events::on_change(move || { let _ = event_handle.emit("device-events-ready", ()); });
            center::install(app.handle());
            if UI_PREVIEW.load(Ordering::Relaxed){
                if let Some(kind)=std::env::args().find_map(|a|a.strip_prefix("--preview-device=").map(str::to_owned)).filter(|kind|catalog::by_kind(kind).is_some()){
                    for label in ["main","center"]{if let Some(w)=app.get_webview_window(label){let mut url=w.url()?;url.query_pairs_mut().append_pair("device",&kind);if let Some(theme)=preview_theme(){url.query_pairs_mut().append_pair("previewTheme",&theme);}w.navigate(url)?;}}
                }
            }
            notifications::start_activation(app.handle().clone());
            if open_main {
                main_window.show()?;
                main_window.set_focus()?;
            }
            let menu = tray_menu::create(app.handle())?;
            let mut light_taskbar = tray_appearance::light_taskbar();
            let tray = TrayIconBuilder::with_id("earpan-tray")
                .icon(tray_appearance::icon(light_taskbar)?)
                .tooltip(i18n::text("window.main"))
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, e| match e.id.as_ref() {
                    "main" => show(app, "main"),
                    "center" => show(app, "center"),
                    "exit" => quit(app.clone()),
                    _ => (),
                })
                .on_tray_icon_event(|tray, event| {
                    if matches!(
                        event,
                        tauri::tray::TrayIconEvent::Click {
                            button: tauri::tray::MouseButton::Left,
                            button_state: tauri::tray::MouseButtonState::Down,
                            ..
                        }
                    ) {
                        center::toggle(tray.app_handle())
                    }
                })
                .build(app)?;
            tray_menu::attach(&tray, &menu);
            let handle = app.handle().clone();
            std::thread::spawn(move || {
                while !EXIT.load(Ordering::Relaxed) {
                    let light = tray_appearance::light_taskbar();
                    if light != light_taskbar {
                        if let Ok(icon) = tray_appearance::icon(light) {
                            if tray.set_icon(Some(icon)).is_ok() { light_taskbar = light; }
                        }
                    }
                    let _ = discovery::scan(&handle);
                    std::thread::sleep(std::time::Duration::from_secs(5));
                }
            });
            Ok(())
        })
        .on_window_event(|w, event| {
            if w.label()=="center" {
                if matches!(event,tauri::WindowEvent::Focused(false)){center::dismiss(w.app_handle())}
                if let tauri::WindowEvent::CloseRequested{api,..}=event{api.prevent_close();center::dismiss(w.app_handle())}
                return;
            }
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let _ = w.hide();
            }
        })
        .run(context)
        .expect("应用启动失败");
}
