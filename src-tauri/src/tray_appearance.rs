use tauri::image::Image;
use winreg::{enums::HKEY_CURRENT_USER, RegKey};

pub fn light_taskbar() -> bool {
    // Windows custom mode lets the taskbar and applications use opposite themes.
    RegKey::predef(HKEY_CURRENT_USER)
        .open_subkey(r"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize")
        .and_then(|key| key.get_value::<u32, _>("SystemUsesLightTheme"))
        .unwrap_or(0) != 0
}

pub fn icon(light_taskbar: bool) -> tauri::Result<Image<'static>> {
    let png: &[u8] = if light_taskbar {
        include_bytes!("../icons/tray.png")
    } else {
        include_bytes!("../icons/tray-dark.png")
    };
    Image::from_bytes(png)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn taskbar_icons_have_the_same_outline_and_opposite_ink() {
        let black = icon(true).unwrap();
        let white = icon(false).unwrap();
        assert_eq!((black.width(), black.height()), (32, 32));
        assert_eq!((white.width(), white.height()), (32, 32));
        let mut opaque = 0;
        for (a, b) in black.rgba().chunks_exact(4).zip(white.rgba().chunks_exact(4)) {
            assert_eq!(a[3], b[3]);
            if a[3] == 255 {
                assert_eq!(&a[..3], &[24; 3]);
                assert_eq!(&b[..3], &[245; 3]);
                opaque += 1;
            }
        }
        assert!(opaque > 0);
        assert_eq!(black.rgba()[3], 0);
    }
}
