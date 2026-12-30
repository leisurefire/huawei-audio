//! Tray anchoring uses physical coordinates throughout; WebView motion uses CSS pixels.
use std::sync::{Mutex,atomic::{AtomicBool,Ordering}};
use tauri::{Emitter, Manager};

#[derive(Clone, Copy, Debug, serde::Serialize, PartialEq)]
#[serde(rename_all="lowercase")]
pub enum Edge { Top, Bottom, Left, Right }
#[derive(Clone, Copy, serde::Serialize)]
pub struct State { pub generation:u64, pub edge:Edge, pub visible:bool, closing:bool }
static STATE:Mutex<State>=Mutex::new(State{generation:0,edge:Edge::Bottom,visible:false,closing:false});
static COMPOSITION:AtomicBool=AtomicBool::new(false);
static SOLID:AtomicBool=AtomicBool::new(false);
pub fn install(app:&tauri::AppHandle){
 if let Some(w)=app.get_webview_window("center"){if let Ok(hwnd)=w.hwnd(){COMPOSITION.store(earpan_composition::available(hwnd),Ordering::Relaxed);}}
}
pub fn composition()->bool{COMPOSITION.load(Ordering::Relaxed)}
pub fn solid()->bool{SOLID.load(Ordering::Relaxed)}
fn edge_id(edge:Edge)->u8{match edge{Edge::Top=>0,Edge::Bottom=>1,Edge::Left=>2,Edge::Right=>3}}
pub fn appearance(app:&tauri::AppHandle,dark:bool,solid:bool){
 SOLID.store(solid,Ordering::Relaxed);
 if let Some(w)=app.get_webview_window("center"){if let Ok(hwnd)=w.hwnd(){earpan_composition::appearance(hwnd,dark,solid);}}
}
#[derive(Clone, Copy)]
struct Rect { x:f64,y:f64,w:f64,h:f64 }
fn place(screen:Rect,work:Rect,tray:Rect,w:f64,h:f64,gap:f64)->(Edge,f64,f64) {
    let cx=tray.x+tray.w/2.; let cy=tray.y+tray.h/2.;
    // Work-area insets identify the taskbar, including overflow icons away from the edge.
    let insets=[(Edge::Top,work.y-screen.y),(Edge::Bottom,screen.y+screen.h-work.y-work.h),
        (Edge::Left,work.x-screen.x),(Edge::Right,screen.x+screen.w-work.x-work.w)];
    let edge=insets.into_iter().filter(|(_,n)|*n>1.).max_by(|a,b|a.1.total_cmp(&b.1)).map(|x|x.0).unwrap_or_else(||{
        [(Edge::Top,(cy-screen.y).abs()),(Edge::Bottom,(screen.y+screen.h-cy).abs()),
         (Edge::Left,(cx-screen.x).abs()),(Edge::Right,(screen.x+screen.w-cx).abs())]
        .into_iter().min_by(|a,b|a.1.total_cmp(&b.1)).unwrap().0
    });
    let (x,y)=match edge {
        Edge::Bottom=>(cx-w/2.,work.y+work.h-h-gap), Edge::Top=>(cx-w/2.,work.y+gap),
        Edge::Left=>(work.x+gap,cy-h/2.),Edge::Right=>(work.x+work.w-w-gap,cy-h/2.)
    };
    (edge,x.clamp(work.x,(work.x+work.w-w).max(work.x)),y.clamp(work.y,(work.y+work.h-h).max(work.y)))
}
pub fn state()->State {*STATE.lock().unwrap()}
// Handle the press, not the release: Windows may blur the panel before the
// tray event, and a held click can outlast the entire dismissal animation.
// A closing panel consumes the press instead of bouncing straight back open.
#[derive(Debug,PartialEq)]
enum TrayAction { Open, Close, None }
fn tray_action(s:State)->TrayAction {
    if s.closing {TrayAction::None} else if s.visible {TrayAction::Close} else {TrayAction::Open}
}
pub fn toggle(app:&tauri::AppHandle){
    match tray_action(state()) {TrayAction::Open=>{let _=show(app);},TrayAction::Close=>dismiss(app),TrayAction::None=>{}}
}
pub fn show(app:&tauri::AppHandle)->Result<(),String>{
    let window=app.get_webview_window("center").ok_or("窗口不存在")?;
    let current=state();
    if current.visible&&!current.closing&&window.is_visible().unwrap_or(false){
        if window.is_minimized().unwrap_or(false){window.unminimize().map_err(|e|e.to_string())?;}
        return window.set_focus().map_err(|e|e.to_string());
    }
    let tray=app.tray_by_id("earpan-tray").and_then(|t|t.rect().ok().flatten());
    // On Windows the tray API returns physical pixels, also across mixed-DPI monitors.
    let hint=tray.as_ref().map(|r|r.position.to_physical::<i32>(1.));
    let monitor=hint.and_then(|p|window.monitor_from_point(p.x as f64,p.y as f64).ok().flatten())
        .or_else(||window.primary_monitor().ok().flatten()).ok_or("无法定位显示器")?;
    let scale=monitor.scale_factor(); let area=monitor.work_area();let pos=monitor.position();let size=monitor.size();
    let work=Rect{x:area.position.x as f64,y:area.position.y as f64,w:area.size.width as f64,h:area.size.height as f64};
    let screen=Rect{x:pos.x as f64,y:pos.y as f64,w:size.width as f64,h:size.height as f64};
    let anchor=tray.map(|r|{let p=r.position.to_physical::<i32>(scale);let s=r.size.to_physical::<u32>(scale);Rect{x:p.x as f64,y:p.y as f64,w:s.width as f64,h:s.height as f64}})
        .unwrap_or(Rect{x:work.x+work.w/2.,y:work.y+work.h,w:0.,h:0.});
    let padding=if composition(){32.}else{0.};
    let w=((420.+padding)*scale).min(work.w);let h=((760.+padding)*scale).min(work.h-16.*scale).max(1.);
    let (edge,x,y)=place(screen,work,anchor,w,h,8.*scale);
    window.set_position(tauri::PhysicalPosition::new(x.round() as i32,y.round() as i32)).map_err(|e|e.to_string())?;
    // Move to the target monitor first; then apply its physical size after WM_DPICHANGED.
    window.set_size(tauri::PhysicalSize::new(w as u32,h as u32)).map_err(|e|e.to_string())?;
    let state={let mut s=STATE.lock().unwrap();s.generation+=1;s.edge=edge;s.visible=true;s.closing=false;*s};
    // Prepare before showing to avoid a fully opaque first frame; ready() handles cold startup.
    let _=window.emit("center-open",state);
    if composition(){if let Ok(hwnd)=window.hwnd(){earpan_composition::animate(hwnd,true,edge_id(edge),false);}}
    window.show().map_err(|e|e.to_string())?;
    window.unminimize().map_err(|e|e.to_string())?;
    window.set_focus().map_err(|e|e.to_string())
}
pub fn dismiss(app:&tauri::AppHandle){
    let state={let mut s=STATE.lock().unwrap();if !s.visible||s.closing{return} s.closing=true;*s};
    if let Some(w)=app.get_webview_window("center"){let _=w.emit("center-close",state);if composition(){if let Ok(hwnd)=w.hwnd(){earpan_composition::animate(hwnd,false,edge_id(state.edge),false);}}}
    // Even an unresponsive WebView must dismiss; stale timers cannot hide a reopened panel.
    let delay=if composition(){earpan_composition::animation_duration_ms(false)+233}else{400};
    let app=app.clone();std::thread::spawn(move||{std::thread::sleep(std::time::Duration::from_millis(delay));let handle=app.clone();let _=app.run_on_main_thread(move||hide(&handle,state.generation));});
}
pub fn hide(app:&tauri::AppHandle,generation:u64){
    let mut state=STATE.lock().unwrap();if state.generation!=generation||!state.closing{return}
    state.visible=false;state.closing=false;drop(state);
    if let Some(w)=app.get_webview_window("center"){let _=w.hide();}
}
#[cfg(test)]mod tests{
 use super::*;
 #[test]fn tray_press_toggles_without_reopening_a_blur_dismissal(){
  let hidden=State{generation:1,edge:Edge::Bottom,visible:false,closing:false};
  assert_eq!(tray_action(hidden),TrayAction::Open);
  assert_eq!(tray_action(State{visible:true,..hidden}),TrayAction::Close);
  assert_eq!(tray_action(State{visible:true,closing:true,..hidden}),TrayAction::None);
  assert_eq!(tray_action(State{generation:2,..hidden}),TrayAction::Open);
 }
 #[test]fn all_edges_and_negative_monitor_coordinates(){
  let s=Rect{x:-1920.,y:0.,w:1920.,h:1080.};
  for (edge,work,tray) in [
   (Edge::Bottom,Rect{h:1032.,..s},Rect{x:-600.,y:1040.,w:24.,h:24.}),
   (Edge::Top,Rect{y:48.,h:1032.,..s},Rect{x:-600.,y:12.,w:24.,h:24.}),
   (Edge::Left,Rect{x:-1872.,w:1872.,..s},Rect{x:-1910.,y:500.,w:24.,h:24.}),
   (Edge::Right,Rect{w:1872.,..s},Rect{x:-40.,y:500.,w:24.,h:24.})]{
    let(e,x,y)=place(s,work,tray,420.,760.,8.);assert_eq!(e,edge);
    assert!(x>=work.x&&x+420.<=work.x+work.w);assert!(y>=work.y&&y+760.<=work.y+work.h);
    if matches!(e,Edge::Top|Edge::Bottom){assert_eq!(x+210.,tray.x+12.)}else{assert_eq!(y+380.,tray.y+12.)}
  }
 }
 #[test]fn auto_hide_and_scaled_corner_are_clamped(){let s=Rect{x:0.,y:0.,w:2560.,h:1440.};let(e,x,y)=place(s,s,Rect{x:2520.,y:1420.,w:36.,h:20.},630.,1140.,12.);assert_eq!(e,Edge::Bottom);assert_eq!(x,1930.);assert_eq!(y,288.);}
}
