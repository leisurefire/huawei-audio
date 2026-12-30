//! Popup material, including the USER32 frame outside WM_DRAWITEM.
//! No desktop readback. The compositor supplies fresh blurred pixels.
use super::*;
use windows_sys::{
    core::{s, w},
    Win32::System::LibraryLoader::{GetModuleHandleW, GetProcAddress},
};

// The system transient preset brings its own dense tint. Use the same accent
// ABI as window-vibrancy, but check the return value and avoid its automatic
// switch to that preset on Windows 11. The accent policy is version dependent.
const WCA_ACCENT_POLICY: u32 = 19;
const ACRYLIC_BLUR_BEHIND: u32 = 4;
#[repr(C)]
#[derive(Default)]
struct Policy {
    state: u32,
    flags: u32,
    abgr: u32,
    animation: u32,
}
#[repr(C)]
struct Attribute {
    id: u32,
    policy: *mut Policy,
    size: usize,
}

unsafe fn policy(hwnd: HWND, function: windows_sys::core::PCSTR, policy: &mut Policy) -> bool {
    type Entry = unsafe extern "system" fn(HWND, *mut Attribute) -> i32;
    let module = GetModuleHandleW(w!("user32.dll"));
    if module.is_null() {
        return false;
    }
    let Some(proc) = GetProcAddress(module, function) else {
        return false;
    };
    let entry: Entry = std::mem::transmute(proc);
    entry(
        hwnd,
        &mut Attribute {
            id: WCA_ACCENT_POLICY,
            policy,
            size: size_of::<Policy>(),
        },
    ) != 0
}

pub(super) unsafe fn blur(hwnd: HWND, on: bool) -> bool {
    // A zero alpha disables acrylic on some builds. Leave the actual tint to
    // our premultiplied layer, shared by the menu body and its outer edge.
    let mut value = if on {
        Policy {
            state: ACRYLIC_BLUR_BEHIND,
            abgr: 0x01000000,
            ..Default::default()
        }
    } else {
        Policy::default()
    };
    policy(hwnd, s!("SetWindowCompositionAttribute"), &mut value)
}

// Screen the tinted backdrop with white, combining the two layers into
// one premultiplied pixel. At zero gain this matches the D2D row clear.
fn screen_pixel(x: i32, y: i32, w: i32, h: i32, scale: f32, tint: windows::UI::Color) -> u32 {
    let u = (2 * x + 1 - w) as f32 / w as f32;
    let v = (2 * y + 1 - h) as f32 / h as f32;
    let dx = x.min(w - 1 - x) as f32 + 0.5;
    let dy = y.min(h - 1 - y) as f32 + 0.5;
    let radius = 8. * scale;
    let depth = if dx < radius && dy < radius {
        radius - (radius - dx).hypot(radius - dy)
    } else {
        dx.min(dy)
    };
    // Strongest near the top left and lower right. Fade inward within
    // one logical pixel, including the antialiased DWM corner arcs.
    let coverage = (scale + 0.5 - depth).clamp(0., 1.);
    let gain = (0.11 + 0.18 * v * v + 0.09 * u * v).clamp(0., 0.38) * coverage;
    let gain = if tint.R < 128 { gain * 0.25 } else { gain };
    let alpha = tint.A as f32 * (1. - gain);
    let gray = (tint.R as f32 * alpha / 255. + 255. * gain).round() as u32;
    (((alpha + 255. * gain).round() as u32) << 24) | gray * 0x010101
}

unsafe fn strip(
    dc: HDC,
    w: i32,
    h: i32,
    scale: f32,
    tint: windows::UI::Color,
    rect: RECT,
    buf: &mut Vec<u32>,
) -> bool {
    let width = rect.right - rect.left;
    let height = rect.bottom - rect.top;
    if width <= 0 || height <= 0 {
        return true;
    }
    buf.clear();
    for y in rect.top..rect.bottom {
        for x in rect.left..rect.right {
            buf.push(screen_pixel(x, y, w, h, scale, tint));
        }
    }
    let info = BITMAPINFO {
        bmiHeader: BITMAPINFOHEADER {
            biSize: size_of::<BITMAPINFOHEADER>() as _,
            biWidth: width,
            biHeight: -height,
            biPlanes: 1,
            biBitCount: 32,
            ..Default::default()
        },
        ..Default::default()
    };
    SetDIBitsToDevice(
        dc,
        rect.left,
        rect.top,
        width as _,
        height as _,
        0,
        0,
        0,
        height as _,
        buf.as_ptr().cast(),
        &info,
        DIB_RGB_COLORS,
    ) > 0
}

pub(super) unsafe fn frame(dc: HDC, w: i32, h: i32, client: RECT, dpi: u32, dark: bool) -> bool {
    if w <= 0
        || h <= 0
        || client.left < 0
        || client.top < 0
        || client.right > w
        || client.bottom > h
        || client.right <= client.left
        || client.bottom <= client.top
    {
        return false;
    }
    // Include the blank spacers and a sliver of the side gutters so the arc
    // continues through the client boundary even with a thin native frame.
    let pad = px(dpi, INSET);
    let top = client.top + pad;
    let bottom = client.bottom - pad;
    if top >= bottom {
        return false;
    }
    let gutter = px(dpi, 2);
    let mut buf = Vec::with_capacity((w * top) as usize);
    let scale = dpi as f32 / 96.;
    let tint = earpan_composition::panel_tint(dark, false);
    let mut ok = true;
    for rect in [
        RECT {
            left: 0,
            top: 0,
            right: w,
            bottom: top,
        },
        RECT {
            left: 0,
            top: bottom,
            right: w,
            bottom: h,
        },
        RECT {
            left: 0,
            top,
            right: client.left.max(gutter),
            bottom,
        },
        RECT {
            left: client.right.min(w - gutter),
            top,
            right: w,
            bottom,
        },
    ] {
        ok &= strip(dc, w, h, scale, tint, rect, &mut buf);
    }
    ok
}

pub(super) unsafe fn paint(hwnd: HWND, print_dc: HDC, dpi: u32, dark: bool) -> bool {
    let mut bounds = RECT::default();
    let mut client = RECT::default();
    let mut origin = POINT::default();
    if GetWindowRect(hwnd, &mut bounds) == 0
        || GetClientRect(hwnd, &mut client) == 0
        || ClientToScreen(hwnd, &mut origin) == 0
    {
        return false;
    }
    OffsetRect(&mut client, origin.x - bounds.left, origin.y - bounds.top);
    let dc = if print_dc.is_null() {
        GetWindowDC(hwnd)
    } else {
        print_dc
    };
    if dc.is_null() {
        return false;
    }
    let ok = frame(
        dc,
        bounds.right - bounds.left,
        bounds.bottom - bounds.top,
        client,
        dpi,
        dark,
    );
    if print_dc.is_null() {
        ReleaseDC(hwnd, dc);
    }
    ok
}

#[cfg(test)]
pub(super) unsafe fn active(hwnd: HWND) -> Option<bool> {
    let mut current = Policy::default();
    policy(hwnd, s!("GetWindowCompositionAttribute"), &mut current)
        .then_some(current.state == ACRYLIC_BLUR_BEHIND)
}
