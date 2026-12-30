//! Customize only EarPan's tray HMENU, leaving placement, navigation and
//! command dispatch with tray-icon, USER32 and muda respectively.
mod drawing;
mod glass;
mod selection;
#[cfg(test)]
mod tests;

use drawing::Drawing;
use std::{mem::size_of, ptr::null_mut};
use tauri::{
    menu::{ContextMenu, Menu, MenuItem},
    tray::TrayIcon,
    AppHandle, Manager, Wry,
};
use windows_sys::Win32::{
    Foundation::*,
    Graphics::{Dwm::*, Gdi::*},
    System::Threading::GetCurrentThreadId,
    UI::{
        Accessibility::{HCF_HIGHCONTRASTON, HIGHCONTRASTW},
        Controls::{DRAWITEMSTRUCT, MARGINS, MEASUREITEMSTRUCT, ODT_MENU},
        HiDpi::*,
        Shell::{DefSubclassProc, RemoveWindowSubclass, SetWindowSubclass},
        WindowsAndMessaging::*,
    },
};
use winreg::{enums::HKEY_CURRENT_USER, RegKey};

const COMMANDS: [(&str, &str); 3] = [
    ("main", "tray.open"),
    ("center", "tray.center"),
    ("exit", "tray.exit"),
];
struct Labels([MenuItem<Wry>; 3]);

pub fn create(app: &AppHandle) -> tauri::Result<Menu<Wry>> {
    let [main, center, exit] = COMMANDS
        .map(|(id, key)| MenuItem::with_id(app, id, crate::i18n::text(key), true, None::<&str>));
    let labels = Labels([main?, center?, exit?]);
    let [a, b, c] = &labels.0;
    let menu = Menu::with_items(app, &[a, b, c])?;
    app.manage(labels);
    Ok(menu)
}

// Keep the same HMENU, command IDs and subclass across language changes.
pub fn refresh_labels(app: &AppHandle) -> tauri::Result<()> {
    for (item, (_, key)) in app.state::<Labels>().0.iter().zip(COMMANDS) {
        item.set_text(crate::i18n::text(key))?;
    }
    Ok(())
}

pub fn attach(tray: &TrayIcon<Wry>, menu: &Menu<Wry>) {
    if let Ok(handle) = menu.hpopupmenu() {
        let _ = tray.with_inner_tray_icon(move |icon| unsafe {
            SetWindowSubclass(icon.window_handle(), Some(owner), handle as usize, 0);
        });
    }
}

// Separate Quit from the two open commands without adding a hit target.
// Tag itemData because WM_MEASUREITEM doesn't carry the HMENU.
const TAG: usize = 0x45500000;
const INSET: i32 = 6;
const DIVIDER: usize = 3;
const SPACERS: [usize; 3] = [0, DIVIDER, 5];
const ACTIONS: [usize; 3] = [1, 2, 4];
const ROWS: usize = COMMANDS.len() + SPACERS.len();

unsafe extern "system" fn owner(
    hwnd: HWND,
    msg: u32,
    wp: WPARAM,
    lp: LPARAM,
    id: usize,
    data: usize,
) -> LRESULT {
    let menu = id as HMENU;
    match msg {
        WM_INITMENUPOPUP if wp == id && data == 0 => {
            if let Some(mut popup) = Popup::new(menu) {
                popup.tracking = selection::Tracking::start(hwnd, menu, popup.window);
                let ptr = Box::into_raw(Box::new(popup));
                if SetWindowSubclass(hwnd, Some(owner), id, ptr as usize) == 0 {
                    drop(Box::from_raw(ptr));
                }
            }
        }
        WM_MEASUREITEM if data != 0 && wp == 0 && lp != 0 => {
            let item = &mut *(lp as *mut MEASUREITEMSTRUCT);
            let row = item.itemData.wrapping_sub(TAG);
            if item.CtlType == ODT_MENU && row < ROWS {
                let popup = &*(data as *const Popup);
                item.itemWidth = popup.drawing.width as u32;
                item.itemHeight = popup.height(row) as u32;
                return 1;
            }
        }
        WM_DRAWITEM if data != 0 && wp == 0 && lp != 0 => {
            let item = &*(lp as *const DRAWITEMSTRUCT);
            let row = item.itemData.wrapping_sub(TAG);
            if item.CtlType == ODT_MENU && item.hwndItem == menu && row < ROWS {
                (&*(data as *const Popup)).paint(item, row);
                return 1;
            }
        }
        WM_UNINITMENUPOPUP if wp == id && data != 0 => {
            if SetWindowSubclass(hwnd, Some(owner), id, 0) != 0 {
                let popup = Box::from_raw(data as *mut Popup);
                let confirmed = popup
                    .tracking
                    .as_ref()
                    .and_then(selection::Tracking::command);
                drop(popup);
                if let Some(command) = confirmed {
                    PostMessageW(hwnd, WM_COMMAND, command as usize, 0);
                }
            }
        }
        WM_NCDESTROY => {
            RemoveWindowSubclass(hwnd, Some(owner), id);
            if data != 0 {
                drop(Box::from_raw(data as *mut Popup));
            }
        }
        _ => {}
    }
    DefSubclassProc(hwnd, msg, wp, lp)
}

fn px(dpi: u32, dip: i32) -> i32 {
    (dip * dpi as i32 + 48) / 96
}

unsafe fn monitor_dpi() -> u32 {
    let mut pt = POINT::default();
    GetCursorPos(&mut pt);
    let mut dpi = 0;
    if GetDpiForMonitor(
        MonitorFromPoint(pt, MONITOR_DEFAULTTONEAREST),
        MDT_EFFECTIVE_DPI,
        &mut dpi,
        &mut 0,
    ) == 0
        && dpi > 0
    {
        dpi
    } else {
        GetDpiForSystem()
    }
}

unsafe fn label(menu: HMENU, pos: u32) -> Vec<u16> {
    let mut text = vec![0; 256];
    let mut info = MENUITEMINFOW {
        cbSize: size_of::<MENUITEMINFOW>() as _,
        fMask: MIIM_STRING,
        dwTypeData: text.as_mut_ptr(),
        cch: text.len() as _,
        ..Default::default()
    };
    if GetMenuItemInfoW(menu, pos, 1, &mut info) == 0 {
        return Vec::new();
    }
    text.truncate(info.cch as usize);
    text
}

struct Popup {
    menu: HMENU,
    original: MENUINFO,
    drawing: Drawing,
    brush: HBRUSH,
    spacers: usize,
    styled: usize,
    window: HWND,
    glass: bool,
    tracking: Option<selection::Tracking>,
}

#[derive(Clone, Copy, PartialEq)]
enum Material {
    Glass,
    Solid,
    Canvas,
}

impl Material {
    fn for_center(composition: bool, solid: bool, transparency: bool) -> Self {
        if !composition {
            Self::Canvas
        } else if solid || !transparency {
            Self::Solid
        } else {
            Self::Glass
        }
    }
}

impl Popup {
    unsafe fn new(menu: HMENU) -> Option<Self> {
        let mut hc = HIGHCONTRASTW {
            cbSize: size_of::<HIGHCONTRASTW>() as _,
            ..Default::default()
        };
        if SystemParametersInfoW(SPI_GETHIGHCONTRAST, hc.cbSize, (&raw mut hc).cast(), 0) == 0
            || hc.dwFlags & HCF_HIGHCONTRASTON != 0
        {
            return None;
        }
        let prefs = RegKey::predef(HKEY_CURRENT_USER)
            .open_subkey(r"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize")
            .ok();
        let setting = |key: &str| prefs.as_ref()?.get_value::<u32, _>(key).ok();
        let dark = crate::preview_theme()
            .map(|s| s == "dark")
            .unwrap_or_else(|| setting("AppsUseLightTheme") == Some(0));
        let material = Material::for_center(
            crate::center::composition(),
            crate::center::solid(),
            setting("EnableTransparency") != Some(0),
        );
        Self::prepare(menu, monitor_dpi(), dark, material)
    }

    unsafe fn prepare(menu: HMENU, dpi: u32, dark: bool, material: Material) -> Option<Self> {
        let mut original = MENUINFO {
            cbSize: size_of::<MENUINFO>() as _,
            fMask: MIM_BACKGROUND | MIM_STYLE,
            ..Default::default()
        };
        if GetMenuItemCount(menu) != COMMANDS.len() as i32 || GetMenuInfo(menu, &mut original) == 0
        {
            return None;
        }
        let mut metrics = NONCLIENTMETRICSW {
            cbSize: size_of::<NONCLIENTMETRICSW>() as _,
            ..Default::default()
        };
        if SystemParametersInfoForDpi(
            SPI_GETNONCLIENTMETRICS,
            metrics.cbSize,
            (&raw mut metrics).cast(),
            0,
            dpi,
        ) == 0
        {
            return None;
        }
        let size = (metrics.lfMenuFont.lfHeight.unsigned_abs() as f32 * 96. / dpi as f32).max(14.);
        let labels = [0, 1, 2].map(|i| label(menu, i));
        if labels.iter().any(Vec::is_empty) {
            return None;
        }
        let drawing = Drawing::new(dpi, size, dark, material, &labels).ok()?;
        let brush = CreateSolidBrush(drawing.background);
        if brush.is_null() {
            return None;
        }
        let mut popup = Self {
            menu,
            original,
            drawing,
            brush,
            spacers: 0,
            styled: 0,
            window: popup_window(menu),
            glass: false,
            tracking: None,
        };
        let info = MENUINFO {
            hbrBack: brush,
            dwStyle: original.dwStyle | MNS_NOCHECK,
            ..original
        };
        if SetMenuInfo(menu, &info) == 0 {
            return None;
        }
        for row in SPACERS {
            let spacer = MENUITEMINFOW {
                cbSize: size_of::<MENUITEMINFOW>() as _,
                fMask: MIIM_FTYPE | MIIM_DATA | MIIM_STATE,
                fType: MFT_OWNERDRAW | MFT_SEPARATOR,
                fState: MFS_DISABLED,
                dwItemData: TAG + row,
                ..Default::default()
            };
            if InsertMenuItemW(menu, row as u32, 1, &spacer) == 0 {
                return None;
            }
            popup.spacers += 1;
        }
        for row in ACTIONS {
            let item = MENUITEMINFOW {
                cbSize: size_of::<MENUITEMINFOW>() as _,
                fMask: MIIM_FTYPE | MIIM_DATA,
                fType: MFT_OWNERDRAW,
                dwItemData: TAG + row,
                ..Default::default()
            };
            if SetMenuItemInfoW(menu, row as u32, 1, &item) == 0 {
                return None;
            }
            popup.styled += 1;
        }
        // Select the material before USER32 renders the opening animation.
        popup.glass = !popup.window.is_null()
            && backdrop(popup.window, dark, material == Material::Glass, dpi);
        Some(popup)
    }

    fn height(&self, row: usize) -> i32 {
        if row == DIVIDER {
            px(self.drawing.dpi, 7)
        } else if SPACERS.contains(&row) {
            px(self.drawing.dpi, INSET)
        } else {
            self.drawing.row
        }
    }

    unsafe fn paint(&self, item: &DRAWITEMSTRUCT, row: usize) {
        // The initial memory DC will be composited on glass. Print/fade
        // captures of an already visible menu need an opaque background.
        let glass =
            self.glass && (IsWindowVisible(self.window) == 0 || !WindowFromDC(item.hDC).is_null());
        if self.drawing.draw(item, row, glass).is_err() {
            let dc = item.hDC;
            let saved = SaveDC(dc);
            let mut rect = item.rcItem;
            FillRect(dc, &rect, self.brush);
            if !SPACERS.contains(&row) {
                let text = label(self.menu, row as u32);
                rect.left += px(self.drawing.dpi, 16);
                SetBkMode(dc, TRANSPARENT as i32);
                SetTextColor(dc, self.drawing.foreground);
                DrawTextW(
                    dc,
                    text.as_ptr(),
                    text.len() as _,
                    &mut rect,
                    DT_SINGLELINE | DT_VCENTER | DT_NOPREFIX,
                );
            }
            RestoreDC(dc, saved);
        }
    }
}

impl Drop for Popup {
    fn drop(&mut self) {
        unsafe {
            self.tracking.take();
            for &pos in SPACERS[..self.spacers].iter().rev() {
                RemoveMenu(self.menu, pos as u32, MF_BYPOSITION);
            }
            // Restore string items to invalidate cached owner-drawn measurements.
            for pos in 0..self.styled as u32 {
                let mut text = label(self.menu, pos);
                text.push(0);
                let id = GetMenuItemID(self.menu, pos as i32);
                let flags = GetMenuState(self.menu, pos, MF_BYPOSITION)
                    & (MF_DISABLED | MF_GRAYED | MF_CHECKED);
                if ModifyMenuW(
                    self.menu,
                    pos,
                    MF_BYPOSITION | flags,
                    id as usize,
                    text.as_ptr(),
                ) != 0
                {
                    continue;
                }
                let info = MENUITEMINFOW {
                    cbSize: size_of::<MENUITEMINFOW>() as _,
                    fMask: MIIM_FTYPE | MIIM_DATA | MIIM_STRING,
                    dwTypeData: text.as_mut_ptr(),
                    ..Default::default()
                };
                SetMenuItemInfoW(self.menu, pos, 1, &info);
            }
            SetMenuInfo(self.menu, &self.original);
            DeleteObject(self.brush);
        }
    }
}

// The native popup exists before WM_INITMENUPOPUP returns. Never match
// another popup on the same thread by its window class alone.
unsafe fn popup_window(menu: HMENU) -> HWND {
    struct Lookup {
        menu: HMENU,
        window: HWND,
    }
    unsafe extern "system" fn find(hwnd: HWND, lp: LPARAM) -> i32 {
        if GetClassLongPtrW(hwnd, GCW_ATOM) == 32768 {
            let lookup = &mut *(lp as *mut Lookup);
            let mut info = MENUBARINFO {
                cbSize: size_of::<MENUBARINFO>() as _,
                ..Default::default()
            };
            if GetMenuBarInfo(hwnd, OBJID_CLIENT, 0, &mut info) != 0 && info.hMenu == lookup.menu {
                lookup.window = hwnd;
                return 0;
            }
        }
        1
    }
    let mut lookup = Lookup {
        menu,
        window: null_mut(),
    };
    EnumThreadWindows(GetCurrentThreadId(), Some(find), &raw mut lookup as LPARAM);
    lookup.window
}

unsafe fn attribute(hwnd: HWND, attr: i32, value: i32) -> bool {
    DwmSetWindowAttribute(
        hwnd,
        attr as u32,
        (&raw const value).cast(),
        size_of::<i32>() as _,
    ) >= 0
}

unsafe fn backdrop(hwnd: HWND, dark: bool, transparent: bool, dpi: u32) -> bool {
    attribute(hwnd, DWMWA_WINDOW_CORNER_PREFERENCE, DWMWCP_ROUND);
    if !attribute(hwnd, DWMWA_USE_IMMERSIVE_DARK_MODE, dark as i32)
        || !transparent
        || !earpan_composition::advanced_effects_enabled()
        || !glass::blur(hwnd, true)
    {
        return false;
    }
    let full = MARGINS {
        cxLeftWidth: -1,
        ..Default::default()
    };
    if DwmExtendFrameIntoClientArea(hwnd, &full) >= 0
        && SetWindowSubclass(
            hwnd,
            Some(popup_frame),
            1,
            ((dpi as usize) << 1) | dark as usize,
        ) != 0
    {
        attribute(hwnd, DWMWA_BORDER_COLOR, DWMWA_COLOR_NONE as i32);
        return true;
    }
    glass::blur(hwnd, false);
    DwmExtendFrameIntoClientArea(hwnd, &MARGINS::default());
    false
}

// Stop this popup's closing transition before DWM removes its backing surface.
unsafe extern "system" fn popup_frame(
    hwnd: HWND,
    msg: u32,
    wp: WPARAM,
    lp: LPARAM,
    id: usize,
    frame_data: usize,
) -> LRESULT {
    if (msg == WM_SHOWWINDOW && wp == 0)
        || msg == WM_DESTROY
        || (msg == WM_WINDOWPOSCHANGING
            && lp != 0
            && (*(lp as *const WINDOWPOS)).flags & SWP_HIDEWINDOW != 0)
    {
        attribute(hwnd, DWMWA_TRANSITIONS_FORCEDISABLED, 1);
        RemoveWindowSubclass(hwnd, Some(popup_frame), id);
        return DefSubclassProc(hwnd, msg, wp, lp);
    }
    let dpi = (frame_data >> 1) as u32;
    let dark = frame_data & 1 != 0;
    if msg == WM_NCPAINT && glass::paint(hwnd, null_mut(), dpi, dark) {
        return 0;
    }
    let result = DefSubclassProc(hwnd, msg, wp, lp);
    match msg {
        WM_PAINT | WM_NCACTIVATE => {
            glass::paint(hwnd, null_mut(), dpi, dark);
        }
        WM_WINDOWPOSCHANGED
            if lp != 0 && (*(lp as *const WINDOWPOS)).flags & SWP_SHOWWINDOW != 0 =>
        {
            // The opening animation can finish by copying a cached menu
            // bitmap without another WM_NCPAINT.
            glass::paint(hwnd, null_mut(), dpi, dark);
        }
        WM_PRINT if wp != 0 && lp as i32 & PRF_NONCLIENT != 0 => {
            glass::paint(hwnd, wp as HDC, dpi, dark);
        }
        _ => {}
    }
    result
}
