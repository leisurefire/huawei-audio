#![windows_subsystem = "windows"]

use std::{
    cell::RefCell,
    path::PathBuf,
    sync::mpsc,
    time::{SystemTime, UNIX_EPOCH},
};
use webview2_com::{Microsoft::Web::WebView2::Win32::*, *};
use windows::core::{Error, Result};
use windows::{
    core::*,
    Foundation::{TimeSpan, TypedEventHandler},
    Win32::{
        Foundation::*,
        Graphics::{Dwm::*, Gdi::*},
        System::{
            Com::*,
            LibraryLoader::*,
            WinRT::{Composition::*, *},
        },
        UI::{HiDpi::*, Input::KeyboardAndMouse::*, WindowsAndMessaging::*},
    },
    UI::{
        Color,
        Composition::{Desktop::DesktopWindowTarget, *},
    },
};
use windows_numerics::{Vector2, Vector3};

mod geometry;
use geometry::{HEIGHT, PAD, WIDTH};
const COMMAND: u32 = WM_APP + 1;
const COMPLETE: u32 = WM_APP + 2;
const WM_MOUSELEAVE: u32 = 0x02a3;
thread_local! {static APP:RefCell<Option<App>>=const{RefCell::new(None)};static LOG:RefCell<Option<PathBuf>>=const{RefCell::new(None)};}
fn log(s: impl AsRef<str>) {
    use std::io::Write;
    LOG.with(|p| {
        if let Some(p) = p.borrow().as_ref() {
            if let Ok(mut f) = std::fs::OpenOptions::new()
                .create(true)
                .append(true)
                .open(p)
            {
                let _ = writeln!(f, "{}", s.as_ref());
            }
        }
    })
}
fn v2(x: f32, y: f32) -> Vector2 {
    Vector2 { X: x, Y: y }
}
fn v3(x: f32, y: f32, z: f32) -> Vector3 {
    Vector3 { X: x, Y: y, Z: z }
}
fn color(a: u8, r: u8, g: u8, b: u8) -> Color {
    Color {
        A: a,
        R: r,
        G: g,
        B: b,
    }
}

struct App {
    hwnd: HWND,
    reference: HWND,
    compositor: Compositor,
    _target: DesktopWindowTarget,
    group: ContainerVisual,
    shadow_layer: LayerVisual,
    clipped: ContainerVisual,
    web_visual: ContainerVisual,
    silhouette: ShapeVisual,
    geometry: CompositionRoundedRectangleGeometry,
    glass: SpriteVisual,
    tint: SpriteVisual,
    shadow: DropShadow,
    progress: CompositionPropertySet,
    controller: ICoreWebView2Controller,
    composition: ICoreWebView2CompositionController,
    web: ICoreWebView2,
    dpi: f32,
    dark: bool,
    slow: bool,
    frozen: bool,
    running: bool,
    opening: bool,
    generation: usize,
    batch: Option<CompositionScopedBatch>,
    captured: bool,
    tracking: bool,
}
impl App {
    fn layout(&mut self) -> Result<()> {
        self.dpi = unsafe { GetDpiForWindow(self.hwnd) } as f32 / 96.;
        let d = self.dpi;
        let size = v2(WIDTH * d, HEIGHT * d);
        self.group.SetSize(size)?;
        self.group.SetCenterPoint(v3(size.X / 2., size.Y, 0.))?;
        self.clipped.SetSize(size)?;
        self.geometry.SetSize(size)?;
        self.geometry.SetCornerRadius(v2(24. * d, 24. * d))?;
        for visual in [&self.glass, &self.tint] {
            visual.SetSize(size)?
        }
        self.shadow_layer.SetSize(size)?;
        self.silhouette.SetSize(size)?;
        self.web_visual.SetSize(size)?;
        self.shadow.SetBlurRadius(22. * d)?;
        self.shadow.SetOffset(v3(0., 8. * d, 0.))?;
        self.progress.InsertScalar(&HSTRING::from("Dpi"), d)?;
        unsafe {
            self.controller.SetBounds(RECT {
                left: 0,
                top: 0,
                right: size.X as _,
                bottom: size.Y as _,
            })?;
            let c3: ICoreWebView2Controller3 = self.controller.cast()?;
            c3.SetShouldDetectMonitorScaleChanges(false)?;
            c3.SetRasterizationScale(d as f64)?;
            self.controller.NotifyParentWindowPositionChanged()?;
        }
        log(format!("layout dpi={d} web={}x{}", size.X, size.Y));
        Ok(())
    }
    fn status(&self, text: &str) {
        unsafe {
            let _ = self.web.PostWebMessageAsString(&HSTRING::from(text));
        }
    }
    fn theme(&mut self) -> Result<()> {
        let tint = if self.dark {
            color(160, 23, 27, 34)
        } else {
            color(115, 248, 250, 253)
        };
        self.tint
            .SetBrush(&self.compositor.CreateColorBrushWithColor(tint)?)?;
        self.shadow.SetOpacity(if self.dark { 0.4 } else { 0.22 })?;
        Ok(())
    }
    fn animate(&mut self, open: bool) -> Result<()> {
        unsafe {
            let _ = KillTimer(Some(self.hwnd), 1);
        }
        self.generation += 1;
        let generation = self.generation;
        self.running = true;
        self.opening = open;
        self.frozen = false;
        let batch = self
            .compositor
            .CreateScopedBatch(CompositionBatchTypes::Animation)?;
        let a = self.compositor.CreateScalarKeyFrameAnimation()?;
        a.InsertExpressionKeyFrame(0., &HSTRING::from("this.StartingValue"))?;
        let ease = self
            .compositor
            .CreateCubicBezierEasingFunction(v2(0.16, 0.8), v2(0.24, 1.))?;
        if open {
            a.InsertKeyFrameWithEasingFunction(0.78, 1.025, &ease)?;
            a.InsertKeyFrame(1., 1.)?;
        } else {
            a.InsertKeyFrameWithEasingFunction(1., 0., &ease)?;
        }
        let duration = if self.slow {
            1800
        } else if open {
            400
        } else {
            220
        };
        a.SetDuration(TimeSpan {
            Duration: duration * 10_000,
        })?;
        self.progress.StartAnimation(&HSTRING::from("P"), &a)?;
        let handle = self.hwnd.0 as isize;
        batch.Completed(&TypedEventHandler::new(move |_, _| {
            unsafe {
                let _ = PostMessageW(
                    Some(HWND(handle as _)),
                    COMPLETE,
                    WPARAM(generation),
                    LPARAM(0),
                );
            }
            Ok(())
        }))?;
        batch.End()?;
        self.batch = Some(batch);
        self.status(if open {
            "玻璃、圆角、阴影和网页正在一起展开"
        } else {
            "整块收起，稍后自动返回"
        });
        log(format!(
            "animation generation={generation} open={open} ms={duration}"
        ));
        Ok(())
    }
    fn freeze(&mut self) -> Result<()> {
        unsafe {
            let _ = KillTimer(Some(self.hwnd), 1);
        }
        self.generation += 1;
        self.running = false;
        self.frozen = !self.frozen;
        self.opening = true;
        self.progress.StopAnimation(&HSTRING::from("P"))?;
        self.progress
            .InsertScalar(&HSTRING::from("P"), if self.frozen { 0.45 } else { 1. })?;
        self.status(if self.frozen {
            "已定格：内容与玻璃保持同一缩放；仍可输入和拖动滑块"
        } else {
            "已恢复：HostBackdrop + CompositionController"
        });
        log(format!("freeze {}", self.frozen));
        Ok(())
    }
    fn local(&self, p: POINT) -> (f32, f32) {
        geometry::local(
            p.x as f32,
            p.y as f32,
            self.dpi,
            if self.frozen { 0.45 } else { 1. },
        )
    }
    fn inside(&self, x: f32, y: f32) -> bool {
        geometry::inside(x, y)
    }
    unsafe fn mouse(&mut self, msg: u32, w: WPARAM, l: LPARAM) -> Result<()> {
        if self.running || !self.opening {
            return Ok(());
        }
        let mut p = POINT {
            x: l.0 as i16 as i32,
            y: (l.0 >> 16) as i16 as i32,
        };
        if msg == WM_MOUSEWHEEL || msg == WM_MOUSEHWHEEL {
            let _ = ScreenToClient(self.hwnd, &mut p);
        }
        let (x, y) = self.local(p);
        let inside = self.inside(x, y);
        if !inside && !self.captured && msg != WM_MOUSELEAVE {
            if self.tracking {
                self.composition.SendMouseInput(
                    COREWEBVIEW2_MOUSE_EVENT_KIND_LEAVE,
                    COREWEBVIEW2_MOUSE_EVENT_VIRTUAL_KEYS_NONE,
                    0,
                    POINT::default(),
                )?;
                self.tracking = false;
            }
            return Ok(());
        }
        if msg == WM_MOUSEMOVE && !self.tracking {
            let mut t = TRACKMOUSEEVENT {
                cbSize: std::mem::size_of::<TRACKMOUSEEVENT>() as _,
                dwFlags: TME_LEAVE,
                hwndTrack: self.hwnd,
                dwHoverTime: 0,
            };
            let _ = TrackMouseEvent(&mut t);
            self.tracking = true;
        }
        if msg == WM_MOUSELEAVE {
            self.tracking = false;
        }
        if [WM_LBUTTONDOWN, WM_RBUTTONDOWN, WM_MBUTTONDOWN].contains(&msg) {
            SetCapture(self.hwnd);
            self.captured = true;
            self.controller
                .MoveFocus(COREWEBVIEW2_MOVE_FOCUS_REASON_PROGRAMMATIC)?;
        }
        if [WM_LBUTTONUP, WM_RBUTTONUP, WM_MBUTTONUP].contains(&msg) {
            let _ = ReleaseCapture();
            self.captured = false;
        }
        let data = if msg == WM_MOUSEWHEEL || msg == WM_MOUSEHWHEEL {
            ((w.0 >> 16) as u16 as i16 as i32) as u32
        } else {
            0
        };
        self.composition.SendMouseInput(
            COREWEBVIEW2_MOUSE_EVENT_KIND(msg as i32),
            COREWEBVIEW2_MOUSE_EVENT_VIRTUAL_KEYS((w.0 & 0xffff) as i32),
            data,
            POINT {
                x: (x * self.dpi).round() as _,
                y: (y * self.dpi).round() as _,
            },
        )?;
        Ok(())
    }
}

unsafe extern "system" fn wndproc(hwnd: HWND, msg: u32, w: WPARAM, l: LPARAM) -> LRESULT {
    if msg == WM_ERASEBKGND {
        return LRESULT(1);
    }
    if msg == WM_DESTROY {
        PostQuitMessage(0);
        return LRESULT(0);
    }
    let mut handled = false;
    let mut result = LRESULT(0);
    APP.with(|slot| {
        // COM callbacks can pump messages; never hold a mutable borrow across reentry.
        let Ok(mut slot) = slot.try_borrow_mut() else {
            return;
        };
        let Some(app) = slot.as_mut() else { return };
        if hwnd != app.hwnd {
            return;
        }
        let action = (|| -> Result<()> {
            match msg {
                COMMAND => {
                    match w.0 {
                        1 => {
                            app.progress.StopAnimation(&HSTRING::from("P"))?;
                            app.progress.InsertScalar(&HSTRING::from("P"), 0.)?;
                            app.animate(true)?
                        }
                        2 => app.animate(false)?,
                        3 => {
                            app.slow = !app.slow;
                            app.status(if app.slow {
                                "慢动作：1.8 秒，便于观察边缘"
                            } else {
                                "正常速度"
                            });
                        }
                        4 => {
                            app.dark = !app.dark;
                            app.theme()?
                        }
                        5 => app.freeze()?,
                        6 => {
                            let _ = DestroyWindow(app.reference);
                        }
                        7 => app.animate(true)?,
                        8 => log("web click received"),
                        _ => {}
                    }
                    handled = true;
                }
                COMPLETE => {
                    if w.0 == app.generation {
                        app.running = false;
                        app.batch = None;
                        if app.opening {
                            app.status("HostBackdrop + CompositionController · 同一个视觉树");
                        } else {
                            SetTimer(Some(hwnd), 1, 700, None);
                        }
                        log(format!("completed generation={}", w.0));
                    }
                    handled = true;
                }
                WM_TIMER => {
                    KillTimer(Some(hwnd), 1)?;
                    app.animate(true)?;
                    handled = true;
                }
                WM_KEYDOWN => {
                    if w.0 == VK_F2.0 as usize {
                        PostMessageW(Some(hwnd), COMMAND, WPARAM(1), LPARAM(0))?;
                        handled = true
                    } else if w.0 == VK_ESCAPE.0 as usize {
                        app.animate(false)?;
                        handled = true
                    }
                }
                WM_CLOSE => {
                    let _ = DestroyWindow(app.reference);
                    handled = true;
                }
                WM_DPICHANGED => {
                    let r = *(l.0 as *const RECT);
                    SetWindowPos(
                        hwnd,
                        None,
                        r.left,
                        r.top,
                        r.right - r.left,
                        r.bottom - r.top,
                        SWP_NOZORDER | SWP_NOACTIVATE,
                    )?;
                    app.layout()?;
                    handled = true;
                }
                WM_MOVE => {
                    app.controller.NotifyParentWindowPositionChanged()?;
                }
                WM_CAPTURECHANGED => {
                    app.captured = false;
                }
                WM_NCHITTEST => {
                    let mut p = POINT {
                        x: l.0 as i16 as i32,
                        y: (l.0 >> 16) as i16 as i32,
                    };
                    let _ = ScreenToClient(hwnd, &mut p);
                    let (x, y) = app.local(p);
                    result = LRESULT(if app.running {
                        HTCLIENT as isize
                    } else if !app.inside(x, y) {
                        HTTRANSPARENT as isize
                    } else if y < 75. && x < WIDTH - 65. {
                        HTCAPTION as isize
                    } else {
                        HTCLIENT as isize
                    });
                    handled = true;
                }
                WM_SETCURSOR => {
                    let mut cursor = HCURSOR::default();
                    app.composition.Cursor(&mut cursor)?;
                    SetCursor(Some(cursor));
                    result = LRESULT(1);
                    handled = true;
                }
                WM_MOUSEMOVE | WM_MOUSELEAVE | WM_LBUTTONDOWN | WM_LBUTTONUP | WM_LBUTTONDBLCLK
                | WM_RBUTTONDOWN | WM_RBUTTONUP | WM_MBUTTONDOWN | WM_MBUTTONUP | WM_MOUSEWHEEL
                | WM_MOUSEHWHEEL => {
                    app.mouse(msg, w, l)?;
                    handled = true;
                }
                _ => {}
            }
            Ok(())
        })();
        if let Err(e) = action {
            log(format!("window error {msg}: {e}"));
        }
    });
    if handled {
        result
    } else {
        DefWindowProcW(hwnd, msg, w, l)
    }
}

unsafe extern "system" fn reference_proc(hwnd: HWND, msg: u32, w: WPARAM, l: LPARAM) -> LRESULT {
    if msg == WM_DESTROY {
        PostQuitMessage(0);
        return LRESULT(0);
    }
    if msg == WM_PAINT {
        let mut ps = PAINTSTRUCT::default();
        let dc = BeginPaint(hwnd, &mut ps);
        let mut r = RECT::default();
        let _ = GetClientRect(hwnd, &mut r);
        for y in (0..r.bottom).step_by(100) {
            for x in (0..r.right).step_by(100) {
                let c = if (x / 100 + y / 100) % 2 == 0 {
                    0x00e8b778
                } else {
                    0x006f4375
                };
                let brush = CreateSolidBrush(COLORREF(c));
                FillRect(
                    dc,
                    &RECT {
                        left: x,
                        top: y,
                        right: x + 100,
                        bottom: y + 100,
                    },
                    brush,
                );
                let _ = DeleteObject(brush.into());
            }
        }
        SetBkMode(dc, TRANSPARENT);
        SetTextColor(dc, COLORREF(0x00ffffff));
        let text = "拖动玻璃面板，检查背景模糊与圆角。关闭此窗口退出演示。"
            .encode_utf16()
            .collect::<Vec<_>>();
        let _ = TextOutW(dc, 24, 24, &text);
        let _ = EndPaint(hwnd, &ps);
        return LRESULT(0);
    }
    DefWindowProcW(hwnd, msg, w, l)
}

unsafe fn run(profile: PathBuf) -> std::result::Result<(), Box<dyn std::error::Error>> {
    CoInitializeEx(None, COINIT_APARTMENTTHREADED).ok()?;
    let _ = SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
    let _queue = CreateDispatcherQueueController(DispatcherQueueOptions {
        dwSize: std::mem::size_of::<DispatcherQueueOptions>() as _,
        threadType: DQTYPE_THREAD_CURRENT,
        apartmentType: DQTAT_COM_STA,
    })?;
    let instance = HINSTANCE(GetModuleHandleW(None)?.0);
    for (class, proc) in [
        (
            w!("EarpanCompositionGlass"),
            Some(wndproc as unsafe extern "system" fn(_, _, _, _) -> _),
        ),
        (
            w!("EarpanCompositionReference"),
            Some(reference_proc as unsafe extern "system" fn(_, _, _, _) -> _),
        ),
    ] {
        let wc = WNDCLASSW {
            hInstance: instance,
            lpszClassName: class,
            lpfnWndProc: proc,
            hCursor: LoadCursorW(None, IDC_ARROW)?,
            ..Default::default()
        };
        if RegisterClassW(&wc) == 0 {
            return Err(Error::from_thread().into());
        }
    }
    let dpi = GetDpiForSystem() as f32 / 96.;
    let reference = CreateWindowExW(
        WINDOW_EX_STYLE(0),
        w!("EarpanCompositionReference"),
        w!("Composition Demo · 对照背景"),
        WS_OVERLAPPEDWINDOW,
        100,
        100,
        (850. * dpi) as _,
        (720. * dpi) as _,
        None,
        None,
        Some(instance),
        None,
    )?;
    let hwnd = CreateWindowExW(
        WS_EX_NOREDIRECTIONBITMAP,
        w!("EarpanCompositionGlass"),
        w!("Composition Demo · 整块玻璃"),
        WS_POPUP,
        300,
        140,
        ((WIDTH + 2. * PAD) * dpi) as _,
        ((HEIGHT + 2. * PAD) * dpi) as _,
        Some(reference),
        None,
        Some(instance),
        None,
    )?;
    let yes = BOOL(1);
    DwmSetWindowAttribute(hwnd, DWMWA_USE_HOSTBACKDROPBRUSH, &yes as *const _ as _, 4)?;
    let no_round = DWMWCP_DONOTROUND;
    DwmSetWindowAttribute(
        hwnd,
        DWMWA_WINDOW_CORNER_PREFERENCE,
        &no_round as *const _ as _,
        4,
    )?;
    let compositor = Compositor::new()?;
    let interop: ICompositorDesktopInterop = compositor.cast()?;
    let target = interop.CreateDesktopWindowTarget(hwnd, true)?;
    let root = compositor.CreateContainerVisual()?;
    target.SetRoot(&root)?;
    let group = compositor.CreateContainerVisual()?;
    root.Children()?.InsertAtTop(&group)?;
    // Flatten only the shadow silhouette, never the WebView swap-chain subtree.
    let shadow_layer = compositor.CreateLayerVisual()?;
    group.Children()?.InsertAtTop(&shadow_layer)?;
    let clipped = compositor.CreateContainerVisual()?;
    group.Children()?.InsertAtTop(&clipped)?;
    let geometry = compositor.CreateRoundedRectangleGeometry()?;
    clipped.SetClip(&compositor.CreateGeometricClipWithGeometry(&geometry)?)?;
    let glass = compositor.CreateSpriteVisual()?;
    glass.SetBrush(&compositor.CreateHostBackdropBrush()?)?;
    clipped.Children()?.InsertAtTop(&glass)?;
    let tint = compositor.CreateSpriteVisual()?;
    clipped.Children()?.InsertAtTop(&tint)?;
    let web_visual = compositor.CreateContainerVisual()?;
    clipped.Children()?.InsertAtTop(&web_visual)?;
    let silhouette = compositor.CreateShapeVisual()?;
    let shape = compositor.CreateSpriteShapeWithGeometry(&geometry)?;
    shape.SetFillBrush(&compositor.CreateColorBrushWithColor(color(255, 245, 245, 245))?)?;
    silhouette.Shapes()?.Append(&shape)?;
    shadow_layer.Children()?.InsertAtTop(&silhouette)?;
    let shadow = compositor.CreateDropShadow()?;
    shadow.SetColor(color(255, 0, 0, 0))?;
    shadow.SetSourcePolicy(CompositionDropShadowSourcePolicy::InheritFromVisualContent)?;
    shadow_layer.SetShadow(&shadow)?;
    let progress = compositor.CreatePropertySet()?;
    progress.InsertScalar(&HSTRING::from("P"), 0.)?;
    progress.InsertScalar(&HSTRING::from("Dpi"), dpi)?;
    for (property, expression) in [
        ("Scale", "Vector3(0.8 + 0.2*s.P, 0.8 + 0.2*s.P, 1)"),
        ("Opacity", "Clamp(s.P, 0, 1)"),
        ("Offset", "Vector3(40*s.Dpi, (40 + 32*(1-s.P))*s.Dpi, 0)"),
    ] {
        let a = compositor.CreateExpressionAnimationWithExpression(&HSTRING::from(expression))?;
        a.SetReferenceParameter(&HSTRING::from("s"), &progress)?;
        group.StartAnimation(&HSTRING::from(property), &a)?;
    }
    let (tx, rx) = mpsc::channel();
    let path = HSTRING::from(profile.to_string_lossy().as_ref());
    CreateCoreWebView2EnvironmentCompletedHandler::wait_for_async_operation(
        Box::new(move |h| {
            CreateCoreWebView2EnvironmentWithOptions(PCWSTR::null(), &path, None, &h)
                .map_err(webview2_com::Error::WindowsError)
        }),
        Box::new(move |code, env| {
            code?;
            let _ = tx.send(env.ok_or_else(|| Error::from(E_POINTER)));
            Ok(())
        }),
    )?;
    let env = rx.recv()??;
    let env3: ICoreWebView2Environment3 = env.cast()?;
    let (tx, rx) = mpsc::channel();
    CreateCoreWebView2CompositionControllerCompletedHandler::wait_for_async_operation(
        Box::new(move |h| {
            env3.CreateCoreWebView2CompositionController(hwnd, &h)
                .map_err(webview2_com::Error::WindowsError)
        }),
        Box::new(move |code, c| {
            code?;
            let _ = tx.send(c.ok_or_else(|| Error::from(E_POINTER)));
            Ok(())
        }),
    )?;
    let composition = rx.recv()??;
    composition.SetRootVisualTarget(&web_visual)?;
    let controller: ICoreWebView2Controller = composition.cast()?;
    let c2: ICoreWebView2Controller2 = controller.cast()?;
    c2.SetDefaultBackgroundColor(COREWEBVIEW2_COLOR {
        A: 0,
        R: 0,
        G: 0,
        B: 0,
    })?;
    controller.SetIsVisible(true)?;
    let web = controller.CoreWebView2()?;
    web.Settings()?.SetAreDefaultContextMenusEnabled(false)?;
    web.Settings()?.SetAreDevToolsEnabled(false)?;
    let mut token = 0;
    let handle = hwnd.0 as isize;
    web.add_WebMessageReceived(
        &WebMessageReceivedEventHandler::create(Box::new(move |_, args| {
            if let Some(args) = args {
                let mut value = PWSTR::null();
                args.TryGetWebMessageAsString(&mut value)?;
                let text = CoTaskMemPWSTR::from(value).to_string();
                let id = match text.as_str() {
                    "replay" => 1,
                    "dismiss" => 2,
                    "slow" => 3,
                    "theme" => 4,
                    "freeze" => 5,
                    "quit" => 6,
                    "ready" => 7,
                    "clicked" => 8,
                    _ => 0,
                };
                if id != 0 {
                    PostMessageW(Some(HWND(handle as _)), COMMAND, WPARAM(id), LPARAM(0))?;
                }
            }
            Ok(())
        })),
        &mut token,
    )?;
    web.add_NavigationStarting(
        &NavigationStartingEventHandler::create(Box::new(|_, args| {
            if let Some(args) = args {
                let mut uri = PWSTR::null();
                args.Uri(&mut uri)?;
                let uri = CoTaskMemPWSTR::from(uri).to_string();
                log("navigation requested");
                if uri != "about:blank" && !uri.starts_with("data:text/html;charset=utf-8;base64,")
                {
                    args.SetCancel(true)?;
                }
            }
            Ok(())
        })),
        &mut token,
    )?;
    let mut app = App {
        hwnd,
        reference,
        compositor,
        _target: target,
        group,
        shadow_layer,
        clipped,
        web_visual,
        silhouette,
        geometry,
        glass,
        tint,
        shadow,
        progress,
        controller,
        composition,
        web,
        dpi,
        dark: false,
        slow: false,
        frozen: false,
        running: false,
        opening: true,
        generation: 0,
        batch: None,
        captured: false,
        tracking: false,
    };
    app.layout()?;
    app.theme()?;
    app.web
        .NavigateToString(&HSTRING::from(include_str!("../panel.html")))?;
    APP.with(|a| *a.borrow_mut() = Some(app));
    // Consume a launcher's STARTUPINFO show state, then explicitly show this interactive demo.
    let _ = ShowWindow(reference, SW_SHOWDEFAULT);
    let _ = ShowWindow(reference, SW_SHOW);
    let _ = ShowWindow(hwnd, SW_SHOWDEFAULT);
    let _ = ShowWindow(hwnd, SW_SHOW);
    let _ = SetForegroundWindow(hwnd);
    log("ready CompositionController + HostBackdrop + rounded clip + LayerVisual shadow; no layered HWND, no window region");
    let mut msg = MSG::default();
    while GetMessageW(&mut msg, None, 0, 0).as_bool() {
        let _ = TranslateMessage(&msg);
        DispatchMessageW(&msg);
    }
    APP.with(|a| {
        if let Some(app) = a.borrow_mut().take() {
            let _ = app.composition.SetRootVisualTarget(None);
            let _ = app.controller.Close();
        }
    });
    Ok(())
}

fn main() {
    let data = std::env::args()
        .skip_while(|s| s != "--data-dir")
        .nth(1)
        .map(PathBuf::from)
        .unwrap_or_else(|| {
            let now = SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap()
                .as_secs();
            std::env::current_exe()
                .unwrap()
                .parent()
                .unwrap()
                .join(format!("work/runs/{now}-glass-demo"))
        });
    let _ = std::fs::create_dir_all(&data);
    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_secs();
    let _=std::fs::write(data.join("manifest.json"),format!("{{\"owner\":\"composition-demo\",\"createdAtUnix\":{now},\"expiresAtUnix\":{},\"task\":\"isolated WebView2 demo profile\"}}",now+14*86400));
    LOG.with(|p| *p.borrow_mut() = Some(data.join("demo.log")));
    if let Err(e) = unsafe { run(data.join("webview-profile")) } {
        log(format!("FATAL {e}"));
        unsafe {
            MessageBoxW(
                None,
                &HSTRING::from(format!("Composition demo failed: {e}")),
                w!("Composition Demo"),
                MB_OK | MB_ICONERROR,
            );
        }
    }
}
