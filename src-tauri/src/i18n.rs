//! Native UI copy uses the same checked-in catalogs as the webviews.
use std::{collections::HashMap, sync::{OnceLock, atomic::{AtomicBool, Ordering}}};
use tauri::{Manager, menu::{Menu, MenuItem}};
static ENGLISH: AtomicBool = AtomicBool::new(false);
fn catalog(english: bool) -> &'static HashMap<String, String> {
    static ZH: OnceLock<HashMap<String, String>> = OnceLock::new();
    static EN: OnceLock<HashMap<String, String>> = OnceLock::new();
    if english { EN.get_or_init(|| serde_json::from_str(include_str!("../../src/locales/en.json")).expect("English catalog")) }
    else { ZH.get_or_init(|| serde_json::from_str(include_str!("../../src/locales/zh-CN.json")).expect("Chinese catalog")) }
}
pub fn text(key: &str) -> &str {
    catalog(ENGLISH.load(Ordering::Relaxed)).get(key).map(String::as_str).unwrap_or(key)
}
#[tauri::command]
pub fn set_display_language(app: tauri::AppHandle, locale: String) -> Result<(), String> {
    if !matches!(locale.as_str(), "en" | "zh-CN") { return Err("Unsupported display language".into()); }
    ENGLISH.store(locale == "en", Ordering::Relaxed);
    let apply = || -> tauri::Result<()> {
        if let Some(tray) = app.tray_by_id("earpan-tray") {
            let open = MenuItem::with_id(&app, "main", text("tray.open"), true, None::<&str>)?;
            let center = MenuItem::with_id(&app, "center", text("tray.center"), true, None::<&str>)?;
            let exit = MenuItem::with_id(&app, "exit", text("tray.exit"), true, None::<&str>)?;
            tray.set_menu(Some(Menu::with_items(&app, &[&open, &center, &exit])?))?;
            tray.set_tooltip(Some(text("window.main")))?;
        }
        for (label, key) in [("main", "window.main"), ("center", "window.center"), ("notice", "window.notice")] {
            if let Some(window) = app.get_webview_window(label) { window.set_title(text(key))?; }
        }
        Ok(())
    };
    apply().map_err(|e|e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn native_catalogs_have_matching_keys() {
        let zh=catalog(false);let en=catalog(true);
        assert_eq!(zh.len(),en.len());
        for key in zh.keys(){assert!(en.get(key).is_some_and(|value|!value.is_empty()),"{key}");}
        for key in ["tray.open","window.main","native.toast.open","native.toast.testTitle"] {assert!(en.contains_key(key));}
    }
}
