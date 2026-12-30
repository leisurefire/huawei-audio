use super::*;
use windows_sys::{core::w, Win32::UI::Controls::ODS_SELECTED};

const IDS: [u32; 3] = [83, 412, 95];
const ZH: [&str; 3] = ["打开设备页", "控制中心", "退出耳畔"];
const EN: [&str; 3] = ["Open devices", "Control Center", "Quit EarPan"];

unsafe fn menu(labels: [&str; 3]) -> HMENU {
    let menu = CreatePopupMenu();
    assert!(!menu.is_null());
    for (id, text) in IDS.into_iter().zip(labels) {
        let wide: Vec<_> = text.encode_utf16().chain([0]).collect();
        assert_ne!(AppendMenuW(menu, MF_STRING, id as usize, wide.as_ptr()), 0);
    }
    menu
}

#[test]
fn preserves_commands_labels_and_states_across_reopening() {
    unsafe {
        let menu = menu(ZH);
        for (dpi, dark, labels) in [
            (96, false, ZH),
            (120, true, EN),
            (144, false, EN),
            (192, true, ZH),
        ] {
            for (id, text) in IDS.into_iter().zip(labels) {
                let mut wide: Vec<_> = text.encode_utf16().chain([0]).collect();
                let item = MENUITEMINFOW {
                    cbSize: size_of::<MENUITEMINFOW>() as _,
                    fMask: MIIM_STRING,
                    dwTypeData: wide.as_mut_ptr(),
                    ..Default::default()
                };
                assert_ne!(SetMenuItemInfoW(menu, id, 0, &item), 0);
            }
            let popup = Popup::prepare(menu, dpi, dark, Material::Glass).unwrap();
            assert!(!popup.glass); // A detached menu must not style another HWND.
            assert_eq!(GetMenuItemCount(menu), 6);
            assert_eq!(popup.height(0), popup.height(5));
            assert_eq!(popup.height(0), px(dpi, INSET));
            assert!(popup.drawing.row >= px(dpi, 34));
            assert_eq!(popup.height(1), popup.height(2));
            assert_eq!(popup.height(2), popup.height(4));
            assert_eq!(popup.height(DIVIDER), px(dpi, 7));
            for pos in SPACERS {
                assert_ne!(
                    GetMenuState(menu, pos as u32, MF_BYPOSITION) & MF_SEPARATOR,
                    0
                );
            }
            assert_eq!(selection::highlighted(menu, None), None);
            for (pos, id) in [1, 2, 4].into_iter().zip(IDS) {
                assert_eq!(GetMenuItemID(menu, pos), id);
            }
            drop(popup);
            assert_eq!(GetMenuItemCount(menu), 3);
            for (pos, id) in IDS.into_iter().enumerate() {
                assert_eq!(GetMenuItemID(menu, pos as i32), id);
                assert_eq!(GetMenuState(menu, id, 0) & MFT_OWNERDRAW, 0);
                assert_eq!(
                    String::from_utf16(&label(menu, pos as u32)).unwrap(),
                    labels[pos]
                );
            }
        }
        DestroyMenu(menu);
    }
}

// Exercise the same D2D/DC path as WM_DRAWITEM using a top-down memory
// bitmap. No popup, desktop capture or input is required.
unsafe fn render(popup: &Popup, glass: bool) -> Vec<u32> {
    let width = popup.drawing.width;
    let height: i32 = (0..ROWS).map(|row| popup.height(row)).sum();
    memory_dc(width, height, |dc| {
        let mut top = 0;
        for row in 0..ROWS {
            let bottom = top + popup.height(row);
            let item = DRAWITEMSTRUCT {
                hDC: dc,
                rcItem: RECT {
                    left: 0,
                    top,
                    right: width,
                    bottom,
                },
                itemState: if row == 2 { ODS_SELECTED } else { 0 },
                ..Default::default()
            };
            popup.drawing.draw(&item, row, glass).unwrap();
            top = bottom;
        }
    })
}

unsafe fn memory_dc(width: i32, height: i32, draw: impl FnOnce(HDC)) -> Vec<u32> {
    let dc = CreateCompatibleDC(null_mut());
    let bmi = BITMAPINFO {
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
    let mut bits = null_mut();
    let bitmap = CreateDIBSection(dc, &bmi, DIB_RGB_COLORS, &mut bits, null_mut(), 0);
    assert!(!bitmap.is_null());
    let old = SelectObject(dc, bitmap);
    draw(dc);
    GdiFlush();
    let pixels = std::slice::from_raw_parts(bits.cast::<u32>(), (width * height) as usize).to_vec();
    SelectObject(dc, old);
    DeleteObject(bitmap);
    DeleteDC(dc);
    pixels
}

#[test]
fn native_frame_replaces_white_bevel_and_screens_the_live_background() {
    unsafe {
        // The submitted 200% capture has a 398x234 window, including the
        // three physical pixels USER32 paints outside the item rectangles.
        for dpi in [96, 120, 144, 192] {
            for dark in [false, true] {
                let (w, h) = (px(dpi, 196) + 6, px(dpi, 114) + 6);
                let client = RECT {
                    left: 3,
                    top: 3,
                    right: w - 3,
                    bottom: h - 3,
                };
                let pixels = memory_dc(w, h, |dc| {
                    assert_ne!(PatBlt(dc, 0, 0, w, h, WHITENESS), 0);
                    assert_ne!(PatBlt(dc, 3, 3, w - 6, h - 6, BLACKNESS), 0);
                    assert!(glass::frame(dc, w, h, client, dpi, dark));
                });
                let at = |x: i32, y: i32| pixels[(y * w + x) as usize];
                for y in 0..h {
                    for x in 0..w {
                        let pixel = at(x, y);
                        if x < 3 || y < 3 || x >= w - 3 || y >= h - 3 {
                            let a = pixel >> 24;
                            assert!((224..=236).contains(&a), "{dpi} dpi ({x},{y}): {pixel:08x}");
                            assert_eq!(pixel & 0xffffff, (pixel & 255) * 0x010101);
                            assert!(pixel & 255 <= a);
                        } else if y >= 3 + px(dpi, INSET)
                            && y < h - 3 - px(dpi, INSET)
                            && x >= 3 + px(dpi, INSET)
                            && x < w - 3 - px(dpi, INSET)
                        {
                            assert_eq!(pixel & 0xffffff, 0);
                        }
                    }
                }
                let rim = at(w / 2, 0);
                let base = at(w / 2, 4);
                assert_eq!(base, if dark { 0xe01c1c1c } else { 0xe0d5d5d5 });
                assert!(rim > at(0, h / 2));
                assert!(at(w / 4, 0) > at(3 * w / 4, 0));
                let compose = |p: u32, b: u32| (p & 255) + ((255 - (p >> 24)) * b + 127) / 255;
                for b in [24, 112, 192, 240] {
                    assert!(compose(rim, b) > compose(base, b));
                }
                assert!(compose(rim, 24) < compose(rim, 192));
                assert!(
                    compose(rim, 24) - compose(base, 24) > compose(rim, 192) - compose(base, 192)
                );
                eprintln!("frame dpi={dpi} dark={dark} rim={rim:08x} base={base:08x}");
            }
        }
    }
}

#[test]
fn follows_center_preference_and_fallback() {
    unsafe {
        for (composition, solid, system, expected) in [
            (true, false, true, Material::Glass),
            (true, true, true, Material::Solid),
            (true, false, false, Material::Solid),
            (false, false, true, Material::Canvas),
        ] {
            let material = Material::for_center(composition, solid, system);
            assert!(material == expected);
            for dark in [false, true] {
                let menu = menu(EN);
                let popup = Popup::prepare(menu, 96, dark, material).unwrap();
                let p = render(&popup, true)[0];
                let expected = match (material, dark) {
                    (Material::Canvas, true) => 0xff000000,
                    (Material::Canvas, false) => 0xfff1f3f5,
                    (Material::Solid, true) => 0xff202020,
                    (Material::Solid, false) => 0xfff3f3f3,
                    (Material::Glass, true) => 0xe01c1c1c,
                    (Material::Glass, false) => 0xe0d5d5d5,
                };
                assert_eq!(
                    p, expected,
                    "dark={dark} composition={composition} solid={solid} system={system}"
                );
                drop(popup);
                DestroyMenu(menu);
            }
        }
    }
}
#[test]
fn render_opaque_and_glass_at_multiple_scales() {
    unsafe {
        for (dark, labels, locale) in [
            (false, ZH, "zh"),
            (true, ZH, "zh"),
            (false, EN, "en"),
            (true, EN, "en"),
        ] {
            let menu = menu(labels);
            for dpi in [96, 120, 144, 192] {
                let popup = Popup::prepare(menu, dpi, dark, Material::Glass).unwrap();
                assert!(!popup.glass);
                let pixels = render(&popup, false);
                let w = popup.drawing.width as usize;
                let pad = popup.height(0) as usize;
                let row = popup.drawing.row as usize;
                let bg = pixels[0];
                assert_eq!(bg, if dark { 0xff202020 } else { 0xfff3f3f3 });
                assert!(pixels.iter().all(|p| p >> 24 == 255));
                assert!(pixels[..pad * w]
                    .iter()
                    .chain(&pixels[pixels.len() - pad * w..])
                    .all(|&p| p == bg));
                let hover = (pad + row + row / 2) * w;
                assert_eq!(pixels[hover + pad - 1], bg);
                assert_ne!(pixels[hover + pad + 2], bg);
                assert_eq!(pixels[hover + w - pad], bg);
                let gap = popup.height(DIVIDER) as usize;
                let separator = pad + row * 2 + gap / 2;
                let end = (w as f32 * 0.09).round() as usize;
                for y in pad + row * 2..pad + row * 2 + gap {
                    for x in 0..w {
                        let p = pixels[y * w + x];
                        if y == separator && (end..w - end).contains(&x) {
                            assert!(
                                (p as u8)
                                    .abs_diff(bg as u8)
                                    .abs_diff(if dark { 36 } else { 31 })
                                    <= 2
                            );
                        } else {
                            assert_eq!(p, bg);
                        }
                    }
                }
                for top in [pad, pad + row, pad + 2 * row + gap] {
                    let ink = |left: usize, right: usize| {
                        (top..top + row).any(|y| {
                            pixels[y * w + left..y * w + right]
                                .iter()
                                .any(|p| (*p as u8).abs_diff(bg as u8) > 80)
                        })
                    };
                    assert!(!ink(0, px(dpi, 14) as usize));
                    assert!(ink(px(dpi, 15) as usize, px(dpi, 26) as usize));
                    assert!(ink(px(dpi, 36) as usize, w - pad));
                    assert!(!ink(w - pad, w));
                }
                let glass = render(&popup, true);
                let height = glass.len() / w;
                let alpha = |x: usize, y: usize| glass[y * w + x] >> 24;
                let base = alpha(w / 2, pad / 2);
                if dark {
                    assert!(base == 224);
                    assert_eq!(alpha(w / 2, 0), base);
                } else {
                    assert!(base == 224);
                    // The divider darkens the translucent surface as well as
                    // the underlying blurred pixels, without making it opaque.
                    let rule = glass[separator * w + w / 2];
                    assert!((rule as u8).abs_diff(186) <= 2);
                    assert!((rule >> 24).abs_diff(228) <= 2);
                    // Row painters must leave the actual rim to the nonclient pass.
                    assert_eq!(alpha(0, height / 2), base);
                    assert_eq!(alpha(w / 2, 0), base);
                }
                assert!(glass.iter().any(|p| p >> 24 > 245));
                if let Some(dir) = std::env::var_os("EARPAN_MENU_TEST_OUTPUT") {
                    let bytes: Vec<u8> = pixels.into_iter().flat_map(u32::to_le_bytes).collect();
                    let name = format!("menu-{locale}-{dark}-{dpi}-{w}.bgra");
                    std::fs::write(std::path::Path::new(&dir).join(name), bytes).unwrap();
                    if !dark && locale == "zh" && dpi == 192 {
                        let bytes: Vec<u8> = glass.into_iter().flat_map(u32::to_le_bytes).collect();
                        std::fs::write(std::path::Path::new(&dir).join("glass.pbgra"), bytes)
                            .unwrap();
                    }
                }
            }
            DestroyMenu(menu);
        }
    }
}

#[test]
fn hidden_window_material_respects_transparency() {
    unsafe {
        for (dark, transparent) in [(false, false), (false, true), (true, false), (true, true)] {
            let window = CreateWindowExW(
                WS_EX_NOACTIVATE,
                w!("STATIC"),
                w!(""),
                WS_POPUP,
                0,
                0,
                100,
                100,
                null_mut(),
                null_mut(),
                null_mut(),
                null_mut(),
            );
            assert!(!window.is_null());
            let glass = backdrop(window, dark, transparent, 96);
            let accent = glass::active(window);
            let mut material = 0i32;
            let result = DwmGetWindowAttribute(
                window,
                DWMWA_SYSTEMBACKDROP_TYPE as _,
                (&raw mut material).cast(),
                4,
            );
            eprintln!(
                "dark={dark} transparent={transparent} glass={glass} accent={accent:?} DWM result={result} material={material}"
            );
            if !transparent {
                assert!(!glass);
            }
            if result >= 0 {
                assert_ne!(material, DWMSBT_TRANSIENTWINDOW);
            }
            if let Some(active) = accent {
                assert_eq!(active, glass);
            }
            assert_eq!(IsWindowVisible(window), 0);
            DestroyWindow(window);
        }
    }
}
#[test]
fn confirmation_requires_an_enabled_native_highlight() {
    // Detached menus have no USER32 tracking loop to remove MFS_HILITE.
    // Use a fresh popup per command instead of toggling this bit manually.
    unsafe {
        for id in IDS {
            let menu = menu(EN);
            let popup = Popup::prepare(menu, 96, false, Material::Solid).unwrap();
            for (state, expected) in [(MFS_HILITE | MFS_DISABLED, None), (MFS_HILITE, Some(id))] {
                let item = MENUITEMINFOW {
                    cbSize: size_of::<MENUITEMINFOW>() as _,
                    fMask: MIIM_STATE,
                    fState: state,
                    ..Default::default()
                };
                assert_ne!(SetMenuItemInfoW(menu, id, 0, &item), 0);
                assert_eq!(selection::highlighted(menu, None), expected);
                assert_eq!(selection::highlighted(menu, Some(POINT::default())), None);
            }
            drop(popup);
            DestroyMenu(menu);
        }
    }
}
