//! Extended client frame; DWM still owns and draws the caption buttons.
use windows_sys::Win32::{Foundation::*,Graphics::{Dwm::*,Gdi::*},UI::{Controls::MARGINS,HiDpi::*,Shell::*,WindowsAndMessaging::*}};
unsafe extern "system" fn proc(hwnd:HWND,msg:u32,w:WPARAM,l:LPARAM,_id:usize,_data:usize)->LRESULT{
 if msg==WM_NCCALCSIZE&&w!=0{
  let p=&mut *(l as *mut NCCALCSIZE_PARAMS);
  if IsZoomed(hwnd)!=0{let dpi=GetDpiForWindow(hwnd);let border=GetSystemMetricsForDpi(SM_CXSIZEFRAME,dpi)+GetSystemMetricsForDpi(SM_CXPADDEDBORDER,dpi);p.rgrc[0].left+=border;p.rgrc[0].top+=border;p.rgrc[0].right-=border;p.rgrc[0].bottom-=border;}
  return 0
 }
 let mut result=0;
 if DwmDefWindowProc(hwnd,msg,w,l,&mut result)!=0{return result}
 if msg==WM_NCHITTEST{
  let mut r=RECT::default();GetWindowRect(hwnd,&mut r);let x=(l as u16 as i16)as i32-r.left;let y=((l>>16)as u16 as i16)as i32-r.top;
  let dpi=GetDpiForWindow(hwnd);let border=GetSystemMetricsForDpi(SM_CXSIZEFRAME,dpi)+GetSystemMetricsForDpi(SM_CXPADDEDBORDER,dpi);let width=r.right-r.left;let height=r.bottom-r.top;
  if IsZoomed(hwnd)==0{let left=x<border;let right=x>=width-border;let top=y<border;let bottom=y>=height-border;let hit=match(left,right,top,bottom){(true,_,true,_)=>HTTOPLEFT,(_,true,true,_)=>HTTOPRIGHT,(true,_,_,true)=>HTBOTTOMLEFT,(_,true,_,true)=>HTBOTTOMRIGHT,(true,_,_,_)=>HTLEFT,(_,true,_,_)=>HTRIGHT,(_,_,true,_)=>HTTOP,(_,_,_,true)=>HTBOTTOM,_=>HTCLIENT};if hit!=HTCLIENT{return hit as _}}
  if y<((40*dpi)/96)as i32{return HTCAPTION as _}
 }
 if msg==WM_NCDESTROY{RemoveWindowSubclass(hwnd,Some(proc),1);}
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
pub fn install(window:&tauri::WebviewWindow)->Result<(),String>{
 let hwnd=window.hwnd().map_err(|e|e.to_string())?.0 as HWND;
 unsafe{
  if SetWindowSubclass(hwnd,Some(proc),1,0)==0{return Err("无法安装原生窗口边框处理".into())}
  let class:Vec<u16>="WRY_WEBVIEW".encode_utf16().chain(Some(0)).collect();
  let host=FindWindowExW(hwnd,std::ptr::null_mut(),class.as_ptr(),std::ptr::null());
  if host.is_null()||SetWindowSubclass(host,Some(host_proc),2,0)==0{return Err("无法定位 WebView 原生容器，停止使用重叠标题栏".into())}
  clip_host(host);
  let margins=MARGINS{cxLeftWidth:0,cxRightWidth:0,cyTopHeight:((40*GetDpiForWindow(hwnd))/96)as i32,cyBottomHeight:0};
  DwmExtendFrameIntoClientArea(hwnd,&margins);
  SetWindowPos(hwnd,std::ptr::null_mut(),0,0,0,0,SWP_NOMOVE|SWP_NOSIZE|SWP_NOZORDER|SWP_FRAMECHANGED);
 }
 Ok(())
}
