//! USER32 can fade a copy of a single selected row even when the popup
//! transition is disabled. End the loop on confirmation, then dispatch the
//! original command once from WM_UNINITMENUPOPUP. No global animation changes.
use super::*;
use std::cell::Cell;

#[derive(Clone, Copy)]
struct Active {
    owner: HWND,
    menu: HMENU,
    window: HWND,
    confirmed: Option<u32>,
}
thread_local! {
    static ACTIVE:Cell<Option<Active>>=const{Cell::new(None)};
}

pub(super) struct Tracking(HHOOK);
impl Tracking {
    pub(super) unsafe fn start(owner: HWND, menu: HMENU, window: HWND) -> Option<Self> {
        if window.is_null() || ACTIVE.get().is_some() {
            return None;
        }
        let hook = SetWindowsHookExW(WH_MSGFILTER, Some(filter), null_mut(), GetCurrentThreadId());
        if hook.is_null() {
            return None;
        }
        ACTIVE.set(Some(Active {
            owner,
            menu,
            window,
            confirmed: None,
        }));
        Some(Self(hook))
    }

    pub(super) fn command(&self) -> Option<u32> {
        ACTIVE.get()?.confirmed
    }
}

impl Drop for Tracking {
    fn drop(&mut self) {
        ACTIVE.set(None);
        unsafe {
            UnhookWindowsHookEx(self.0);
        }
    }
}

pub(super) unsafe fn highlighted(menu: HMENU, point: Option<POINT>) -> Option<u32> {
    for row in ACTIONS.map(|pos| pos as u32) {
        let mut item = MENUITEMINFOW {
            cbSize: size_of::<MENUITEMINFOW>() as _,
            fMask: MIIM_ID | MIIM_FTYPE | MIIM_STATE | MIIM_SUBMENU | MIIM_DATA,
            ..Default::default()
        };
        if GetMenuItemInfoW(menu, row, 1, &mut item) == 0
            || item.dwItemData != TAG + row as usize
            || item.fState & (MFS_HILITE | MFS_DISABLED) != MFS_HILITE
            || item.fType & MFT_SEPARATOR != 0
            || !item.hSubMenu.is_null()
            || !(1..=u16::MAX as u32).contains(&item.wID)
        {
            continue;
        }
        if let Some(pt) = point {
            let mut rect = RECT::default();
            if GetMenuItemRect(null_mut(), menu, row, &mut rect) == 0 || PtInRect(&rect, pt) == 0 {
                return None;
            }
        }
        return Some(item.wID);
    }
    None
}

unsafe fn confirm(msg: &MSG) -> bool {
    // tray-icon uses TPM_LEFTBUTTON. Leave other input (including Esc) native.
    let point = match msg.message {
        WM_LBUTTONUP => Some(msg.pt),
        WM_KEYDOWN if matches!(msg.wParam, 0x0d | 0x20) => None,
        _ => return false,
    };
    let Some(active) = ACTIVE.get() else {
        return false;
    };
    let mut gui = GUITHREADINFO {
        cbSize: size_of::<GUITHREADINFO>() as _,
        ..Default::default()
    };
    if active.confirmed.is_some()
        || GetGUIThreadInfo(GetCurrentThreadId(), &mut gui) == 0
        || gui.hwndMenuOwner != active.owner
        || IsWindowVisible(active.window) == 0
    {
        return false;
    }
    let Some(id) = highlighted(active.menu, point) else {
        return false;
    };
    ACTIVE.set(Some(Active {
        confirmed: Some(id),
        ..active
    }));
    if EndMenu() == 0 {
        ACTIVE.set(Some(active));
        return false;
    }
    if ACTIVE.get().is_some() {
        ShowWindow(active.window, SW_HIDE);
    }
    true
}

unsafe extern "system" fn filter(code: i32, wp: WPARAM, lp: LPARAM) -> LRESULT {
    if code == MSGF_MENU as i32 && lp != 0 && confirm(&*(lp as *const MSG)) {
        return 1;
    }
    CallNextHookEx(null_mut(), code, wp, lp)
}
