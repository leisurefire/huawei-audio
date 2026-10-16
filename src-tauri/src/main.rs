#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod bluetooth;
mod control;
mod transport_trace;
mod freeclip;
mod protocol;
mod frame;
mod notifications;
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Mutex,
};
use tauri::{
    menu::{Menu, MenuItem},
    tray::TrayIconBuilder,
    Emitter, Manager,
};
static IO: Mutex<()> = Mutex::new(());
static EXIT: AtomicBool = AtomicBool::new(false);
pub static UI_PREVIEW:AtomicBool=AtomicBool::new(false);
#[tauri::command]
fn preview_mode()->bool{UI_PREVIEW.load(Ordering::Relaxed)}
#[tauri::command]
async fn observe_events(id:String)->Result<Vec<freeclip::Observed>,String>{tauri::async_runtime::spawn_blocking(move||{let _g=IO.try_lock().map_err(|_|"设备操作正在进行")?;let _operation=control::Operation::acquire()?;freeclip::observe(&id)}).await.map_err(|e|e.to_string())?}
#[tauri::command]
async fn probe_features(id:String)->Result<freeclip::Features,String>{tauri::async_runtime::spawn_blocking(move||{let _g=IO.try_lock().map_err(|_|"设备操作正在进行")?;let _operation=control::Operation::acquire()?;freeclip::probe(&id)}).await.map_err(|e|e.to_string())?}
#[tauri::command]
async fn set_feature(id:String,key:String,value:u8)->Result<freeclip::Setting,String>{tauri::async_runtime::spawn_blocking(move||{let _g=IO.try_lock().map_err(|_|"设备操作正在进行")?;let _operation=control::Operation::acquire()?;freeclip::set(&id,&key,value)}).await.map_err(|e|e.to_string())?}
#[tauri::command]
async fn manage_peer(id:String,address:String,action:String)->Result<Vec<freeclip::Peer>,String>{tauri::async_runtime::spawn_blocking(move||{let _g=IO.try_lock().map_err(|_|"设备操作正在进行")?;let _operation=control::Operation::acquire()?;freeclip::manage_peer(&id,&address,&action)}).await.map_err(|e|e.to_string())?}
#[tauri::command]
fn set_native_theme(window: tauri::WebviewWindow, theme: String) -> Result<bool, String> {
    let t = match theme.as_str() {
        "dark" => Some(tauri::Theme::Dark),
        "light" => Some(tauri::Theme::Light),
        _ => None,
    };
    window.set_theme(t).map_err(|e| e.to_string())?;

    if !["main","center"].contains(&window.label()) {
        return Ok(false);
    }
    let dark = match theme.as_str(){"dark"=>true,"light"=>false,_=>window.theme().unwrap_or(tauri::Theme::Light)==tauri::Theme::Dark};
    let _=window_vibrancy::clear_mica(&window);
    let applied = window_vibrancy::apply_mica(&window, Some(dark)).is_ok();
    let color = if applied {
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
#[tauri::command]
fn list_devices() -> Result<Vec<bluetooth::Device>, String> {
    bluetooth::devices()
}
#[tauri::command]
async fn read_device(app: tauri::AppHandle, id: String) -> Result<bluetooth::Reading, String> {
    let target = id.clone();
    let result = tauri::async_runtime::spawn_blocking(move || {
        let _guard = IO.try_lock().map_err(|_| "另一个设备操作正在进行")?;
        let _operation=control::Operation::acquire()?;
        bluetooth::read(&id)
    })
    .await
    .map_err(|e| e.to_string())?;
    let _ = app.emit("reading", serde_json::json!({"id":target,"result":result}));
    result
}
#[tauri::command]
async fn set_eq(
    app: tauri::AppHandle,
    id: String,
    preset: u8,
) -> Result<bluetooth::Reading, String> {
    let target = id.clone();
    let result = tauri::async_runtime::spawn_blocking(move || {
        let _guard = IO.try_lock().map_err(|_| "另一个设备操作正在进行")?;
        let _operation=control::Operation::acquire()?;
        bluetooth::set_eq(&id, preset)
    })
    .await
    .map_err(|e| e.to_string())?;
    let _ = app.emit("reading", serde_json::json!({"id":target,"result":result}));
    result
}
#[tauri::command]
fn show_window(app: tauri::AppHandle, label: String) -> Result<(), String> {
    if !["main", "center"].contains(&label.as_str()) {
        return Err("无效窗口".into());
    }
    let w = app.get_webview_window(&label).ok_or("窗口不存在")?;
    w.show().map_err(|e| e.to_string())?;
    w.set_focus().map_err(|e| e.to_string())
}
#[tauri::command]
fn hide_window(window: tauri::WebviewWindow) -> Result<(), String> {
    window.hide().map_err(|e| e.to_string())
}
#[tauri::command]
fn quit(app: tauri::AppHandle) {
    EXIT.store(true, Ordering::SeqCst);
    app.exit(0)
}
#[tauri::command]
fn notify(app:tauri::AppHandle,notice:notifications::Notice)->Result<String,String>{notifications::send(&app,notice)}
#[tauri::command]
fn prepare_notification(notice:notifications::Notice)->Result<notifications::Prepared,String>{notifications::prepare(&notice,"file:///preview-product.png")}
#[tauri::command]
fn notification_status()->serde_json::Value{notifications::status()}
#[tauri::command]
fn update_notification(id:String,battery:Vec<Option<u8>>)->Result<Vec<notifications::UpdateOutcome>,String>{notifications::update(&id,&battery)}
fn show(app: &tauri::AppHandle, label: &str) {
    if let Some(w) = app.get_webview_window(label) {
        let _ = w.show();
        let _ = w.set_focus();
    }
}
fn main() {
    if std::env::args().any(|a|["--diagnose","--probe-features","--observe-events"].contains(&a.as_str())){transport_trace::start()}
    let _notification_runtime=notifications::initialize();
    UI_PREVIEW.store(std::env::args().any(|a|a=="--ui-preview"),Ordering::Relaxed);
    if UI_PREVIEW.load(Ordering::Relaxed)&&std::env::args().any(|a|["--register-notifications","--unregister-notifications","--observe-events","--probe-features","--diagnose"].contains(&a.as_str())){eprintln!("Preview mode forbids external diagnostics and registration");std::process::exit(1)}
    if let Some(path)=std::env::args().skip_while(|a|a!="--register-notifications").nth(1){if let Err(e)=notifications::register(std::path::Path::new(&path)){eprintln!("{e}");std::process::exit(1)}return}
    if std::env::args().any(|a|a=="--unregister-notifications"){if notifications::unregister().is_err(){std::process::exit(1)}return}
    if let Some(path)=std::env::args().skip_while(|a|a!="--observe-events").nth(1){let result=control::Operation::acquire().and_then(|_operation|bluetooth::devices().and_then(|ds|{let d=ds.iter().find(|d|d.kind=="freeclip"&&d.connected).ok_or("FreeClip 未连接")?;freeclip::observe(&d.id)}));transport_trace::write(&path,&result);return;}

    if let Some(path)=std::env::args().skip_while(|a|a!="--probe-features").nth(1){let result=control::Operation::acquire().and_then(|_operation|bluetooth::devices().and_then(|ds|{let d=ds.iter().find(|d|d.kind=="freeclip"&&d.connected).ok_or("FreeClip 未连接")?;freeclip::probe(&d.id)}));transport_trace::write(&path,&result);return;}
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
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, args, _| {
            show(app, if args.iter().any(|a|a=="--toast-activate"){"center"}else{"main"})
        }))
        .invoke_handler(tauri::generate_handler![
            list_devices,
            preview_mode,
            read_device,
            set_eq,
            probe_features,
            observe_events,
            set_feature,
            manage_peer,
            show_window,
            hide_window,
            quit,
            notify, prepare_notification, notification_status, update_notification,
            set_native_theme
        ])
        .setup(|app| {
            frame::install(&app.get_webview_window("main").unwrap())?;
            notifications::start_activation(app.handle().clone());
            if std::env::args().any(|a|a=="--toast-activate"){let _=app.get_webview_window("main").unwrap().hide();}
            let main = MenuItem::with_id(app, "main", "打开设备页", true, None::<&str>)?;
            let center = MenuItem::with_id(app, "center", "控制中心", true, None::<&str>)?;
            let exit = MenuItem::with_id(app, "exit", "退出耳畔…", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&main, &center, &exit])?;
            TrayIconBuilder::new()
                .icon(app.default_window_icon().unwrap().clone())
                .tooltip("耳畔 · 华为耳机助手")
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, e| match e.id.as_ref() {
                    "main" => show(app, "main"),
                    "center" => show(app, "center"),
                    "exit" => {
                        show(app, "main");
                        let _ = app.emit("request-close", ());
                    }
                    _ => (),
                })
                .on_tray_icon_event(|tray, event| {
                    if matches!(
                        event,
                        tauri::tray::TrayIconEvent::Click {
                            button: tauri::tray::MouseButton::Left,
                            button_state: tauri::tray::MouseButtonState::Up,
                            ..
                        }
                    ) {
                        show(tray.app_handle(), "center")
                    }
                })
                .build(app)?;
            let handle = app.handle().clone();
            std::thread::spawn(move || {
                while !EXIT.load(Ordering::Relaxed) {
                    let result = bluetooth::devices();
                    let _ = handle.emit("devices", result);
                    std::thread::sleep(std::time::Duration::from_secs(5));
                }
            });
            Ok(())
        })
        .on_window_event(|w, event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                if w.label() == "main" {
                    let _ = w.emit("request-close", ());
                } else {
                    let _ = w.hide();
                }
            }
        })
        .run(tauri::generate_context!())
        .expect("应用启动失败");
}
