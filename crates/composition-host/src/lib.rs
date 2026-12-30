//! Windows-only CompositionController host. All functions run on the HWND thread.
use std::{
    cell::RefCell,
    collections::HashMap,
    sync::{
        atomic::{AtomicU32, Ordering},
        mpsc,
    },
};
use webview2_com::{Microsoft::Web::WebView2::Win32::*, *};
use windows::core::{Error, Result};
use windows::{
    core::*,
    Foundation::{TimeSpan, TypedEventHandler},
    System::DispatcherQueueController,
    Win32::{
        Foundation::*,
        Graphics::{Dwm::*, Gdi::*},
        System::WinRT::{Composition::*, *},
        UI::{
            Accessibility::*,
            HiDpi::*,
            Input::{KeyboardAndMouse::*, Pointer::*},
            Shell::*,
            WindowsAndMessaging::*,
        },
    },
    UI::{
        Color,
        Composition::{Desktop::DesktopWindowTarget, *},
        ViewManagement::UISettings,
    },
};
use windows_numerics::{Vector2, Vector3};
const PAD: f32 = 16.;
const ID: usize = 0xEA420;
const DONE: u32 = WM_APP + 0x421;
const REFLOW: u32 = WM_APP + 0x422;
const MOUSE_LEAVE: u32 = 0x2a3;
static MOTION_SCALE: AtomicU32 = AtomicU32::new(1);
/// Called only by the application's isolated --ui-preview diagnostic mode.
pub fn set_preview_motion_scale(scale: u32) {
    MOTION_SCALE.store(scale.clamp(1, 20), Ordering::Relaxed);
}
pub fn animation_duration_ms(open: bool) -> u64 {
    (if open { 250 } else { 167 }) * MOTION_SCALE.load(Ordering::Relaxed) as u64
}
thread_local! {
 static HOSTS:RefCell<HashMap<isize,Host>>=RefCell::new(HashMap::new());
 static QUEUE:RefCell<Option<DispatcherQueueController>>=const{RefCell::new(None)};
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
/// Neutral layer over the live backdrop of both tray surfaces.
pub fn panel_tint(dark: bool, solid: bool) -> Color {
    let gray = if dark { 32 } else { 243 };
    color(if solid { 255 } else { 224 }, gray, gray, gray)
}

pub fn advanced_effects_enabled() -> bool {
    UISettings::new()
        .and_then(|s| s.AdvancedEffectsEnabled())
        .unwrap_or(false)
}

fn h(s: &str) -> HSTRING {
    HSTRING::from(s)
}
fn web_point(p: POINT, dpi: f32) -> POINT {
    let offset = (PAD * dpi).round() as i32;
    POINT {
        x: p.x - offset,
        y: p.y - offset,
    }
}
fn rounded_hit(p: POINT, size: Vector2, dpi: f32) -> bool {
    let (x, y) = (p.x as f32, p.y as f32);
    let r = (12. * dpi).min(size.X / 2.).min(size.Y / 2.);
    x >= 0.
        && y >= 0.
        && x < size.X
        && y < size.Y
        && (x - x.clamp(r, size.X - r)).powi(2) + (y - y.clamp(r, size.Y - r)).powi(2) <= r * r
}
struct Host {
    hwnd: HWND,
    child: HWND,
    compositor: Compositor,
    _target: DesktopWindowTarget,
    group: ContainerVisual,
    clipped: ContainerVisual,
    web_visual: ContainerVisual,
    shadow_visual: SpriteVisual,
    shadow_surface: CompositionVisualSurface,
    silhouette: ShapeVisual,
    geometry: CompositionRoundedRectangleGeometry,
    glass: SpriteVisual,
    tint: SpriteVisual,
    shadow: DropShadow,
    progress: CompositionPropertySet,
    controller: ICoreWebView2Controller,
    composition: ICoreWebView2CompositionController,
    env: ICoreWebView2Environment,
    dpi: f32,
    size: Vector2,
    edge: u8,
    dark: bool,
    solid: bool,
    running: bool,
    open: bool,
    captured: bool,
    tracking: bool,
    generation: usize,
    batch: Option<CompositionScopedBatch>,
    pointer_ids: std::collections::HashSet<u32>,
    drag_regions: Vec<[f32; 4]>,
}
impl Host {
    fn layout(&mut self) -> Result<()> {
        unsafe {
            self.dpi = (GetDpiForWindow(self.hwnd) as f32 / 96.).max(1.);
            let mut rect = RECT::default();
            GetClientRect(self.hwnd, &mut rect)?;
            let p = PAD * self.dpi;
            self.size = v2(
                (rect.right as f32 - 2. * p).max(1.),
                (rect.bottom as f32 - 2. * p).max(1.),
            );
            for visual in [&self.group, &self.clipped, &self.web_visual] {
                visual.SetSize(self.size)?;
            }
            self.shadow_visual.SetSize(self.size)?;
            self.shadow_surface.SetSourceSize(self.size)?;
            self.silhouette.SetSize(self.size)?;
            self.geometry.SetSize(self.size)?;
            self.geometry
                .SetCornerRadius(v2(12. * self.dpi, 12. * self.dpi))?;
            self.glass.SetSize(self.size)?;
            self.tint.SetSize(self.size)?;
            self.shadow.SetBlurRadius(14. * self.dpi)?;
            self.shadow.SetOffset(v3(0., 4. * self.dpi, 0.))?;
            self.progress.InsertScalar(&h("Dpi"), self.dpi)?;
            // Bounds include the visual's resting offset: IME and UIA get real screen positions.
            // The root visual supplies rendering offset; Bounds supplies HWND/IME/UIA positioning.
            self.controller.SetBounds(RECT {
                left: p as _,
                top: p as _,
                right: (p + self.size.X) as _,
                bottom: (p + self.size.Y) as _,
            })?;
            let c3: ICoreWebView2Controller3 = self.controller.cast()?;
            c3.SetShouldDetectMonitorScaleChanges(false)?;
            c3.SetRasterizationScale(self.dpi as f64)?;
            self.controller.NotifyParentWindowPositionChanged()?;
            self.anchor()?;
            Ok(())
        }
    }
    fn anchor(&self) -> Result<()> {
        let (x, y) = match self.edge {
            0 => (self.size.X / 2., 0.),
            2 => (0., self.size.Y / 2.),
            3 => (self.size.X, self.size.Y / 2.),
            _ => (self.size.X / 2., self.size.Y),
        };
        self.group.SetCenterPoint(v3(x, y, 0.))
    }
    fn theme(&mut self) -> Result<()> {
        // The animated visual owns the border and corners, not the stationary HWND.
        unsafe {
            let no_border = DWMWA_COLOR_NONE;
            let _ = DwmSetWindowAttribute(
                self.hwnd,
                DWMWA_BORDER_COLOR,
                &no_border as *const _ as _,
                4,
            );
        }
        let solid = self.solid || !advanced_effects_enabled();
        let c = panel_tint(self.dark, solid);
        self.tint
            .SetBrush(&self.compositor.CreateColorBrushWithColor(c)?)?;
        self.glass.SetIsVisible(!solid)?;
        self.shadow
            .SetOpacity(if self.dark { 0.24 } else { 0.14 })?;
        Ok(())
    }
    fn animate(&mut self, open: bool, edge: u8, instant: bool) -> Result<()> {
        self.edge = edge;
        self.anchor()?;
        self.generation += 1;
        self.open = open;
        unsafe {
            if self.captured {
                let _ = ReleaseCapture();
                self.captured = false;
            }
        }
        let mut enabled = BOOL(1);
        unsafe {
            let _ = SystemParametersInfoW(
                SPI_GETCLIENTAREAANIMATION,
                0,
                Some(&mut enabled as *mut _ as _),
                SYSTEM_PARAMETERS_INFO_UPDATE_FLAGS(0),
            );
        }
        if instant || !enabled.as_bool() {
            self.progress.StopAnimation(&h("P"))?;
            self.progress
                .InsertScalar(&h("P"), if open { 1. } else { 0. })?;
            self.running = false;
            return Ok(());
        }
        if open && !self.running {
            self.progress.InsertScalar(&h("P"), 0.)?;
        }
        self.running = true;
        let batch = self
            .compositor
            .CreateScopedBatch(CompositionBatchTypes::Animation)?;
        let animation = self.compositor.CreateScalarKeyFrameAnimation()?;
        animation.InsertExpressionKeyFrame(0., &h("this.StartingValue"))?;
        let ease = self
            .compositor
            .CreateCubicBezierEasingFunction(v2(0.16, 0.8), v2(0.24, 1.))?;
        animation.InsertKeyFrameWithEasingFunction(1., if open { 1. } else { 0. }, &ease)?;
        animation.SetDuration(TimeSpan {
            Duration: animation_duration_ms(open) as i64 * 10_000,
        })?;
        self.progress.StartAnimation(&h("P"), &animation)?;
        let hwnd = self.hwnd.0 as isize;
        let generation = self.generation;
        batch.Completed(&TypedEventHandler::new(move |_, _| {
            unsafe {
                let _ = PostMessageW(Some(HWND(hwnd as _)), DONE, WPARAM(generation), LPARAM(0));
            }
            Ok(())
        }))?;
        batch.End()?;
        self.batch = Some(batch);
        Ok(())
    }
    fn local(&self, p: POINT) -> POINT {
        web_point(p, self.dpi)
    }
    fn inside(&self, p: POINT) -> bool {
        rounded_hit(p, self.size, self.dpi)
    }
    unsafe fn mouse(&mut self, msg: u32, w: WPARAM, l: LPARAM) -> Result<()> {
        if self.running || !self.open {
            return Ok(());
        }
        if msg == MOUSE_LEAVE {
            self.tracking = false;
            return self.composition.SendMouseInput(
                COREWEBVIEW2_MOUSE_EVENT_KIND_LEAVE,
                COREWEBVIEW2_MOUSE_EVENT_VIRTUAL_KEYS_NONE,
                0,
                POINT::default(),
            );
        }
        let mut point = POINT {
            x: l.0 as i16 as i32,
            y: (l.0 >> 16) as i16 as i32,
        };
        if msg == WM_MOUSEWHEEL || msg == WM_MOUSEHWHEEL {
            let _ = ScreenToClient(self.hwnd, &mut point);
        }
        let point = self.local(point);
        if msg == WM_LBUTTONDOWN
            && self.drag_regions.iter().any(|r| {
                let x = point.x as f32 / self.dpi;
                let y = point.y as f32 / self.dpi;
                x >= r[0] && y >= r[1] && x < r[0] + r[2] && y < r[1] + r[3]
            })
        {
            // Start the OS move loop after this subclass callback releases the host borrow.
            // DOM-reported regions exclude buttons and follow scrolling/layout changes.
            let _ = ReleaseCapture();
            self.captured = false;
            let mut screen = POINT::default();
            GetCursorPos(&mut screen)?;
            let packed = (screen.x as u16 as u32) | ((screen.y as u16 as u32) << 16);
            PostMessageW(
                Some(self.hwnd),
                WM_SYSCOMMAND,
                WPARAM((SC_MOVE | HTCAPTION) as usize),
                LPARAM(packed as isize),
            )?;
            return Ok(());
        }
        if !self.inside(point) && !self.captured && msg != MOUSE_LEAVE {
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
                hwndTrack: self.child,
                dwHoverTime: 0,
            };
            let _ = TrackMouseEvent(&mut t);
            self.tracking = true;
        }
        if msg == MOUSE_LEAVE {
            self.tracking = false;
        }
        if [
            WM_LBUTTONDOWN,
            WM_RBUTTONDOWN,
            WM_MBUTTONDOWN,
            WM_XBUTTONDOWN,
        ]
        .contains(&msg)
        {
            SetCapture(self.child);
            self.captured = true;
            self.controller
                .MoveFocus(COREWEBVIEW2_MOVE_FOCUS_REASON_PROGRAMMATIC)?;
        }
        let data = if msg == WM_MOUSEWHEEL || msg == WM_MOUSEHWHEEL {
            ((w.0 >> 16) as u16 as i16 as i32) as u32
        } else if msg == WM_XBUTTONDOWN || msg == WM_XBUTTONUP || msg == WM_XBUTTONDBLCLK {
            (w.0 >> 16) as u32
        } else {
            0
        };
        self.composition.SendMouseInput(
            COREWEBVIEW2_MOUSE_EVENT_KIND(msg as i32),
            COREWEBVIEW2_MOUSE_EVENT_VIRTUAL_KEYS((w.0 & 0xffff) as i32),
            data,
            point,
        )?;
        if [WM_LBUTTONUP, WM_RBUTTONUP, WM_MBUTTONUP, WM_XBUTTONUP].contains(&msg) {
            let _ = ReleaseCapture();
            self.captured = false;
        }
        Ok(())
    }
    unsafe fn pointer(&mut self, msg: u32, w: WPARAM) -> Result<()> {
        if self.running || !self.open {
            return Ok(());
        }
        let id = (w.0 & 0xffff) as u32;
        let mut info = POINTER_INFO::default();
        GetPointerInfo(id, &mut info)?;
        let mut p = info.ptPixelLocation;
        let _ = ScreenToClient(self.hwnd, &mut p);
        let p = self.local(p);
        if msg == WM_POINTERDOWN || msg == WM_POINTERENTER {
            if !self.inside(p) {
                return Ok(());
            }
            self.pointer_ids.insert(id);
            if msg == WM_POINTERDOWN {
                self.controller
                    .MoveFocus(COREWEBVIEW2_MOVE_FOCUS_REASON_PROGRAMMATIC)?;
            }
        }
        if !self.pointer_ids.contains(&id) {
            return Ok(());
        }
        let environment: ICoreWebView2Environment3 = self.env.cast()?;
        let input = environment.CreateCoreWebView2PointerInfo()?;
        input.SetPointerKind(info.pointerType.0 as _)?;
        input.SetPointerId(id)?;
        input.SetFrameId(info.frameId)?;
        input.SetPointerFlags(info.pointerFlags.0)?;
        input.SetPixelLocation(p)?;
        input.SetPixelLocationRaw(p)?;
        input.SetHimetricLocation(info.ptHimetricLocation)?;
        input.SetHimetricLocationRaw(info.ptHimetricLocationRaw)?;
        let mut device_rect = RECT::default();
        let mut display_rect = RECT::default();
        if GetPointerDeviceRects(info.sourceDevice, &mut device_rect, &mut display_rect).is_ok() {
            input.SetPointerDeviceRect(device_rect)?;
            input.SetDisplayRect(display_rect)?;
        }
        input.SetTime(info.dwTime)?;
        input.SetHistoryCount(1)?;
        input.SetInputData(info.InputData as _)?;
        input.SetKeyStates(info.dwKeyStates)?;
        input.SetPerformanceCount(info.PerformanceCount)?;
        input.SetButtonChangeKind(info.ButtonChangeType.0 as _)?;
        if info.pointerType == PT_TOUCH {
            let mut touch = POINTER_TOUCH_INFO::default();
            GetPointerTouchInfo(id, &mut touch)?;
            input.SetTouchFlags(touch.touchFlags)?;
            input.SetTouchMask(touch.touchMask)?;
            input.SetTouchOrientation(touch.orientation)?;
            input.SetTouchPressure(touch.pressure)?;
            let mut a = POINT {
                x: touch.rcContact.left,
                y: touch.rcContact.top,
            };
            let mut b = POINT {
                x: touch.rcContact.right,
                y: touch.rcContact.bottom,
            };
            let _ = ScreenToClient(self.hwnd, &mut a);
            let _ = ScreenToClient(self.hwnd, &mut b);
            let a = self.local(a);
            let b = self.local(b);
            let rect = RECT {
                left: a.x,
                top: a.y,
                right: b.x,
                bottom: b.y,
            };
            input.SetTouchContact(rect)?;
            input.SetTouchContactRaw(rect)?;
        } else if info.pointerType == PT_PEN {
            let mut pen = POINTER_PEN_INFO::default();
            GetPointerPenInfo(id, &mut pen)?;
            input.SetPenFlags(pen.penFlags)?;
            input.SetPenMask(pen.penMask)?;
            input.SetPenPressure(pen.pressure)?;
            input.SetPenRotation(pen.rotation)?;
            input.SetPenTiltX(pen.tiltX)?;
            input.SetPenTiltY(pen.tiltY)?;
        }
        self.composition
            .SendPointerInput(COREWEBVIEW2_POINTER_EVENT_KIND(msg as i32), &input)?;
        if msg == WM_POINTERUP || msg == WM_POINTERLEAVE {
            self.pointer_ids.remove(&id);
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn mouse_bounds_match_webview_origin_across_dpi() {
        for dpi in [1., 1.25, 1.5, 1.75, 2., 2.5] {
            let offset = (PAD * dpi).round() as i32;
            let p = web_point(
                POINT {
                    x: offset + 120,
                    y: offset + 340,
                },
                dpi,
            );
            assert_eq!((p.x, p.y), (120, 340));
            let outside = web_point(
                POINT {
                    x: offset - 1,
                    y: offset + 50,
                },
                dpi,
            );
            assert!(!rounded_hit(outside, v2(420. * dpi, 760. * dpi), dpi));
        }
    }
    #[test]
    fn corner_clip_rejects_empty_pixels_at_every_dpi() {
        for dpi in [1., 1.25, 1.5, 2., 2.5] {
            let size = v2(420. * dpi, 760. * dpi);
            assert!(!rounded_hit(POINT { x: 0, y: 0 }, size, dpi));
            assert!(rounded_hit(
                POINT {
                    x: (12. * dpi) as _,
                    y: 0
                },
                size,
                dpi
            ));
            assert!(rounded_hit(
                POINT {
                    x: (size.X / 2.) as _,
                    y: (size.Y / 2.) as _
                },
                size,
                dpi
            ));
            assert!(!rounded_hit(
                POINT {
                    x: size.X as _,
                    y: 50
                },
                size,
                dpi
            ));
        }
    }
}

/// A failed material/controller initialization leaves the ordinary Wry path available.
pub fn create(
    hwnd: HWND,
    child: HWND,
    env: &ICoreWebView2Environment,
) -> Result<ICoreWebView2Controller> {
    unsafe {
        QUEUE.with(|queue| {
            if queue.borrow().is_none() {
                if let Ok(q) = CreateDispatcherQueueController(DispatcherQueueOptions {
                    dwSize: std::mem::size_of::<DispatcherQueueOptions>() as _,
                    threadType: DQTYPE_THREAD_CURRENT,
                    apartmentType: DQTAT_COM_STA,
                }) {
                    *queue.borrow_mut() = Some(q);
                }
            }
        });
        let yes = BOOL(1);
        DwmSetWindowAttribute(hwnd, DWMWA_USE_HOSTBACKDROPBRUSH, &yes as *const _ as _, 4)?;
        let compositor = Compositor::new()?;
        let interop: ICompositorDesktopInterop = compositor.cast()?;
        let target = interop.CreateDesktopWindowTarget(hwnd, true)?;
        let root = compositor.CreateContainerVisual()?;
        target.SetRoot(&root)?;
        let group = compositor.CreateContainerVisual()?;
        root.Children()?.InsertAtTop(&group)?;
        let shadow_visual = compositor.CreateSpriteVisual()?;
        group.Children()?.InsertAtTop(&shadow_visual)?;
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
        shape.SetFillBrush(&compositor.CreateColorBrushWithColor(color(255, 243, 243, 243))?)?;
        silhouette.Shapes()?.Append(&shape)?;
        // Keep the opaque silhouette OFF the displayed tree. Drawing it behind
        // the independently antialiased clip leaks a pale rim, especially in dark mode.
        let shadow_surface = compositor.CreateVisualSurface()?;
        shadow_surface.SetSourceVisual(&silhouette)?;
        let shadow_mask = compositor.CreateSurfaceBrushWithSurface(&shadow_surface)?;
        let shadow = compositor.CreateDropShadow()?;
        shadow.SetColor(color(255, 0, 0, 0))?;
        shadow.SetMask(&shadow_mask)?;
        shadow_visual.SetShadow(&shadow)?;
        let progress = compositor.CreatePropertySet()?;
        progress.InsertScalar(&h("P"), 0.)?;
        progress.InsertScalar(&h("Dpi"), 1.)?;
        for (property, expression) in [
            ("Scale", "Vector3(0.8+0.2*s.P,0.8+0.2*s.P,1)"),
            ("Opacity", "Clamp(s.P,0,1)"),
            ("Offset", "Vector3(16*s.Dpi,16*s.Dpi,0)"),
        ] {
            let a = compositor.CreateExpressionAnimationWithExpression(&h(expression))?;
            a.SetReferenceParameter(&h("s"), &progress)?;
            group.StartAnimation(&h(property), &a)?;
        }
        let env3: ICoreWebView2Environment3 = env.cast()?;
        let (tx, rx) = mpsc::channel();
        env3.CreateCoreWebView2CompositionController(
            child,
            &CreateCoreWebView2CompositionControllerCompletedHandler::create(Box::new(
                move |code, c| {
                    let result = code
                        .map_err(|e| Error::new(E_FAIL, e.to_string()))
                        .and_then(|_| c.ok_or_else(|| Error::from(E_POINTER)));
                    let _ = tx.send(result);
                    Ok(())
                },
            )),
        )?;
        let composition = webview2_com::wait_with_pump(rx).map_err(|_| Error::from(E_FAIL))??;
        let controller: ICoreWebView2Controller = composition.cast()?;
        composition.SetRootVisualTarget(&web_visual)?;
        controller
            .cast::<ICoreWebView2Controller2>()?
            .SetDefaultBackgroundColor(COREWEBVIEW2_COLOR {
                A: 0,
                R: 0,
                G: 0,
                B: 0,
            })?;
        let mut host = Host {
            hwnd,
            child,
            compositor,
            _target: target,
            group,
            clipped,
            web_visual,
            shadow_visual,
            shadow_surface,
            silhouette,
            geometry,
            glass,
            tint,
            shadow,
            progress,
            controller: controller.clone(),
            composition,
            env: env.clone(),
            dpi: 1.,
            size: v2(1., 1.),
            edge: 1,
            dark: false,
            solid: false,
            running: false,
            open: false,
            captured: false,
            tracking: false,
            generation: 0,
            batch: None,
            pointer_ids: Default::default(),
            drag_regions: Vec::new(),
        };
        host.layout()?;
        host.theme()?;
        let style = GetWindowLongPtrW(hwnd, GWL_EXSTYLE);
        SetWindowLongPtrW(
            hwnd,
            GWL_EXSTYLE,
            (style & !(WS_EX_LAYERED.0 as isize)) | WS_EX_NOREDIRECTIONBITMAP.0 as isize,
        );
        let no_round = DWMWCP_DONOTROUND;
        let _ = DwmSetWindowAttribute(
            hwnd,
            DWMWA_WINDOW_CORNER_PREFERENCE,
            &no_round as *const _ as _,
            4,
        );
        if !SetWindowSubclass(hwnd, Some(proc), ID, hwnd.0 as usize).as_bool() {
            return Err(Error::from_thread());
        }
        if !SetWindowSubclass(child, Some(proc), ID, hwnd.0 as usize).as_bool() {
            let _ = RemoveWindowSubclass(hwnd, Some(proc), ID);
            return Err(Error::from_thread());
        }
        HOSTS.with(|hosts| hosts.borrow_mut().insert(hwnd.0 as isize, host));
        Ok(controller)
    }
}
pub fn available(hwnd: HWND) -> bool {
    HOSTS.with(|h| h.borrow().contains_key(&(hwnd.0 as isize)))
}
pub fn layout(hwnd: HWND) {
    with(hwnd, |h| h.layout());
}
pub fn drag_regions(hwnd: HWND, regions: Vec<[f32; 4]>) {
    with(hwnd, |h| {
        h.drag_regions = regions
            .into_iter()
            .take(8)
            .filter(|r| r.iter().all(|n| n.is_finite()) && r[2] > 0. && r[3] > 0.)
            .collect();
        Ok(())
    });
}
pub fn appearance(hwnd: HWND, dark: bool, solid: bool) {
    with(hwnd, |h| {
        h.dark = dark;
        h.solid = solid;
        h.theme()
    });
}
pub fn animate(hwnd: HWND, open: bool, edge: u8, instant: bool) {
    with(hwnd, |h| {
        h.layout()?;
        h.animate(open, edge, instant)
    });
}
pub fn detach(hwnd: HWND) {
    HOSTS.with(|hosts| {
        if let Some(host) = hosts.borrow_mut().remove(&(hwnd.0 as isize)) {
            unsafe {
                let _ = RemoveWindowSubclass(host.child, Some(proc), ID);
                let _ = RemoveWindowSubclass(hwnd, Some(proc), ID);
                let _ = host.composition.SetRootVisualTarget(None);
            }
        }
    });
}
fn with(hwnd: HWND, f: impl FnOnce(&mut Host) -> Result<()>) {
    HOSTS.with(|hosts| {
        if let Ok(mut hosts) = hosts.try_borrow_mut() {
            if let Some(host) = hosts.get_mut(&(hwnd.0 as isize)) {
                if let Err(e) = f(host) {
                    eprintln!("composition host: {e}");
                    host.solid = true;
                    let _ = host.theme();
                }
            }
        }
    })
}
unsafe extern "system" fn proc(
    hwnd: HWND,
    msg: u32,
    w: WPARAM,
    l: LPARAM,
    _id: usize,
    key: usize,
) -> LRESULT {
    if msg == WM_NCDESTROY {
        let _ = RemoveWindowSubclass(hwnd, Some(proc), ID);
        return DefSubclassProc(hwnd, msg, w, l);
    }
    let parent = HWND(key as _);
    let mut handled = None;
    with(parent, |host| {
        match msg {
            WM_SIZE | WM_DPICHANGED | WM_DPICHANGED_AFTERPARENT => {
                let _ = PostMessageW(Some(parent), REFLOW, WPARAM(0), LPARAM(0));
            }
            REFLOW => {
                host.layout()?;
                handled = Some(LRESULT(0));
            }
            DONE => {
                if w.0 == host.generation {
                    host.running = false;
                    host.batch = None;
                    host.layout()?;
                    if host.open && IsWindowVisible(host.hwnd).as_bool() {
                        host.controller
                            .MoveFocus(COREWEBVIEW2_MOVE_FOCUS_REASON_PROGRAMMATIC)?;
                    }
                }
                handled = Some(LRESULT(0));
            }
            WM_MOVE | WM_MOVING => {
                host.controller.NotifyParentWindowPositionChanged()?;
            }
            WM_SETTINGCHANGE | WM_THEMECHANGED => {
                host.theme()?;
            }
            WM_SETFOCUS => {
                if host.open && !host.running {
                    host.controller
                        .MoveFocus(COREWEBVIEW2_MOVE_FOCUS_REASON_PROGRAMMATIC)?;
                }
            }
            WM_GETOBJECT if l.0 as i32 == UiaRootObjectId => {
                let c: ICoreWebView2CompositionController2 = host.composition.cast()?;
                let provider: IRawElementProviderSimple = c.AutomationProvider()?.cast()?;
                handled = Some(UiaReturnRawElementProvider(hwnd, w, l, &provider));
            }
            WM_SETCURSOR => {
                let mut cursor = HCURSOR::default();
                host.composition.Cursor(&mut cursor)?;
                if !cursor.is_invalid() {
                    SetCursor(Some(cursor));
                    handled = Some(LRESULT(1));
                }
            }
            WM_NCHITTEST => {
                let mut p = POINT {
                    x: l.0 as i16 as i32,
                    y: (l.0 >> 16) as i16 as i32,
                };
                let _ = ScreenToClient(parent, &mut p);
                let p = host.local(p);
                if !host.inside(p) || !host.open {
                    handled = Some(LRESULT(HTTRANSPARENT as _));
                }
            }
            WM_CAPTURECHANGED | WM_CANCELMODE => {
                host.captured = false;
                host.pointer_ids.clear();
            }
            WM_MOUSEMOVE | MOUSE_LEAVE | WM_LBUTTONDOWN | WM_LBUTTONUP | WM_LBUTTONDBLCLK
            | WM_RBUTTONDOWN | WM_RBUTTONUP | WM_RBUTTONDBLCLK | WM_MBUTTONDOWN | WM_MBUTTONUP
            | WM_MBUTTONDBLCLK | WM_XBUTTONDOWN | WM_XBUTTONUP | WM_XBUTTONDBLCLK
            | WM_MOUSEWHEEL | WM_MOUSEHWHEEL => {
                host.mouse(msg, w, l)?;
                handled = Some(LRESULT(0));
            }
            WM_POINTERENTER | WM_POINTERDOWN | WM_POINTERUP | WM_POINTERUPDATE
            | WM_POINTERLEAVE => {
                host.pointer(msg, w)?;
                handled = Some(LRESULT(0));
            }
            _ => {}
        }
        Ok(())
    });
    handled.unwrap_or_else(|| DefSubclassProc(hwnd, msg, w, l))
}
