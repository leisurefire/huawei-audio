//! Extended client frame; DWM still owns and draws the caption buttons.
use windows_sys::Win32::{Foundation::*,Graphics::{Dwm::*,Gdi::*},UI::{Controls::{MARGINS,STATE_SYSTEM_INVISIBLE,STATE_SYSTEM_OFFSCREEN,STATE_SYSTEM_UNAVAILABLE},HiDpi::*,Shell::*,WindowsAndMessaging::*}};
// DWM can decline hit testing after maximizing an extended client frame even
// though it still draws the system buttons. Their accessibility rectangles are
// authoritative screen coordinates, including the maximized border/DPI offset.
unsafe fn caption_button_at(hwnd:HWND,x:i32,y:i32)->Option<u32>{
 let mut info:TITLEBARINFOEX=std::mem::zeroed();info.cbSize=std::mem::size_of::<TITLEBARINFOEX>()as u32;
 SendMessageW(hwnd,WM_GETTITLEBARINFOEX,0,(&mut info as *mut TITLEBARINFOEX)as LPARAM);
 for(index,hit)in [(2,HTMINBUTTON),(3,HTMAXBUTTON),(5,HTCLOSE)]{
  let r=info.rgrect[index];
  if info.rgstate[index]&(STATE_SYSTEM_INVISIBLE|STATE_SYSTEM_OFFSCREEN|STATE_SYSTEM_UNAVAILABLE)==0&&x>=r.left&&x<r.right&&y>=r.top&&y<r.bottom{return Some(hit)}
 }
 None
}
unsafe extern "system" fn proc(hwnd:HWND,msg:u32,w:WPARAM,l:LPARAM,_id:usize,taskbar_icon:usize)->LRESULT{
 if msg==WM_NCDESTROY {
  RemoveWindowSubclass(hwnd,Some(proc),1);
  let result=DefSubclassProc(hwnd,msg,w,l);
  if taskbar_icon!=0 { DestroyIcon(taskbar_icon as HICON); }
  return result
 }
 if msg==WM_NCCALCSIZE&&w!=0{
  let p=&mut *(l as *mut NCCALCSIZE_PARAMS);
  if IsZoomed(hwnd)!=0{let dpi=GetDpiForWindow(hwnd);let border=GetSystemMetricsForDpi(SM_CXSIZEFRAME,dpi)+GetSystemMetricsForDpi(SM_CXPADDEDBORDER,dpi);p.rgrc[0].left+=border;p.rgrc[0].top+=border;p.rgrc[0].right-=border;p.rgrc[0].bottom-=border;}
  return 0
 }
 let mut result=0;
 if DwmDefWindowProc(hwnd,msg,w,l,&mut result)!=0{return result}
 if msg==WM_NCHITTEST{
  let screen_x=(l as u16 as i16)as i32;let screen_y=((l>>16)as u16 as i16)as i32;
  if let Some(hit)=caption_button_at(hwnd,screen_x,screen_y){return hit as _}
  let mut r=RECT::default();GetWindowRect(hwnd,&mut r);let x=(l as u16 as i16)as i32-r.left;let y=((l>>16)as u16 as i16)as i32-r.top;
  let dpi=GetDpiForWindow(hwnd);let border=GetSystemMetricsForDpi(SM_CXSIZEFRAME,dpi)+GetSystemMetricsForDpi(SM_CXPADDEDBORDER,dpi);let width=r.right-r.left;let height=r.bottom-r.top;
  if IsZoomed(hwnd)==0{let left=x<border;let right=x>=width-border;let top=y<border;let bottom=y>=height-border;let hit=match(left,right,top,bottom){(true,_,true,_)=>HTTOPLEFT,(_,true,true,_)=>HTTOPRIGHT,(true,_,_,true)=>HTBOTTOMLEFT,(_,true,_,true)=>HTBOTTOMRIGHT,(true,_,_,_)=>HTLEFT,(_,true,_,_)=>HTRIGHT,(_,_,true,_)=>HTTOP,(_,_,_,true)=>HTBOTTOM,_=>HTCLIENT};if hit!=HTCLIENT{return hit as _}}
  if y<((40*dpi)/96)as i32{return HTCAPTION as _}
 }
 DefSubclassProc(hwnd,msg,w,l)
}
// A CSS notch only hides pixels. Clip the native WRY host as well so Windows
// routes caption/resize input to the top-level frame, not the WebView child.
unsafe fn clip_host(host:HWND){
 static CLIPPING:std::sync::atomic::AtomicBool=std::sync::atomic::AtomicBool::new(false);
 if CLIPPING.swap(true,std::sync::atomic::Ordering::Relaxed){return}
 let mut r=RECT::default();GetClientRect(host,&mut r);
 let dpi=GetDpiForWindow(host);let parent=GetParent(host);
 let b=if IsZoomed(parent)!=0{0}else{GetSystemMetricsForDpi(SM_CXSIZEFRAME,dpi)+GetSystemMetricsForDpi(SM_CXPADDEDBORDER,dpi)};
 let region=CreateRectRgn(b,b,(r.right-b).max(b),(r.bottom-b).max(b));
 let notch=CreateRectRgn((r.right-((148*dpi)/96)as i32).max(0),0,r.right,((40*dpi)/96)as i32);
 CombineRgn(region,region,notch,RGN_DIFF);DeleteObject(notch as _);
 if SetWindowRgn(host,region,1)==0{DeleteObject(region as _);}
 CLIPPING.store(false,std::sync::atomic::Ordering::Relaxed);
}
unsafe extern "system" fn host_proc(hwnd:HWND,msg:u32,w:WPARAM,l:LPARAM,_id:usize,_data:usize)->LRESULT{
 if msg==WM_NCDESTROY{RemoveWindowSubclass(hwnd,Some(host_proc),2);return DefSubclassProc(hwnd,msg,w,l)}
 let result=DefSubclassProc(hwnd,msg,w,l);
 if msg==WM_SIZE{clip_host(hwnd)}

 result
}
pub fn show_on_startup(args: impl IntoIterator<Item = impl AsRef<str>>) -> bool {
    !args.into_iter().any(|arg| matches!(arg.as_ref(), "--autostart" | "--toast-activate"))
}

pub fn install(window:&tauri::WebviewWindow)->Result<(),String>{
 let hwnd=window.hwnd().map_err(|e|e.to_string())?.0 as HWND;
 unsafe{
  // Keep the largest native ICO layer available to Explorer across display scales.
  // Tauri already provides the separate small caption icon.
  let instance=GetWindowLongPtrW(hwnd,GWLP_HINSTANCE) as HINSTANCE;
  let resource=tauri::utils::platform::WINDOWS_APP_ICON_RESOURCE_ID as usize as *const u16;
  let icon=LoadImageW(instance,resource,IMAGE_ICON,256,256,0) as HICON;
  if SetWindowSubclass(hwnd,Some(proc),1,icon as usize)==0 {
   if !icon.is_null() { DestroyIcon(icon); }
   return Err("无法安装原生窗口边框处理".into())
  }
  if !icon.is_null() { SendMessageW(hwnd,WM_SETICON,ICON_BIG as WPARAM,icon as LPARAM); }
  let class:Vec<u16>="WRY_WEBVIEW".encode_utf16().chain(Some(0)).collect();
  let host=FindWindowExW(hwnd,std::ptr::null_mut(),class.as_ptr(),std::ptr::null());
  if host.is_null()||SetWindowSubclass(host,Some(host_proc),2,0)==0{return Err("无法定位 WebView 原生容器，停止使用重叠标题栏".into())}
  clip_host(host);
  let margins=MARGINS{cxLeftWidth:0,cxRightWidth:0,cyTopHeight:((40*GetDpiForWindow(hwnd))/96)as i32,cyBottomHeight:0};
  DwmExtendFrameIntoClientArea(hwnd,&margins);
  let flags = SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE | SWP_FRAMECHANGED;
  if SetWindowPos(hwnd,std::ptr::null_mut(),0,0,0,0,flags)==0 {
   return Err(format!("无法更新主窗口边框：{}",std::io::Error::last_os_error()))
  }
 }
 Ok(())
}

#[cfg(test)]
mod tests {
    use super::show_on_startup;

    #[test]
    fn main_window_starts_hidden_with_native_caption_controls() {
        let config: serde_json::Value = serde_json::from_str(include_str!("../tauri.conf.json")).unwrap();
        let main = config["app"]["windows"].as_array().unwrap().iter()
            .find(|w| w["label"] == "main").unwrap();
        assert_eq!(main["visible"], false);
        assert_eq!(main["focus"], false);
        assert_eq!(main["decorations"], true);
    }

    #[test]
    fn only_interactive_launches_reveal_the_main_window() {
        assert!(show_on_startup(std::iter::empty::<&str>()));
        assert!(show_on_startup(["--ui-preview", "--preview-device=studio"]));
        assert!(!show_on_startup(["--autostart"]));
        assert!(!show_on_startup(["--toast-activate"]));
        assert!(!show_on_startup(["--autostart", "--toast-activate"]));
    }
}
