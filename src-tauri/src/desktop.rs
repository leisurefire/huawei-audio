//! Explicit user actions in the installed app. Destinations are fixed here.
use crate::public_json::{self, FetchError, Resource};
use serde::Deserialize;
use std::ptr::{null, null_mut};
use windows_sys::{
    core::{w, PCWSTR},
    Win32::UI::{Shell::ShellExecuteW, WindowsAndMessaging::SW_SHOWNORMAL},
};

fn allow(window: &tauri::WebviewWindow, center: bool) -> Result<(), &'static str> {
    if !crate::preview_mode()
        && (window.label() == "main" || (center && window.label() == "center"))
    {
        Ok(())
    } else {
        Err("unavailable")
    }
}

fn open(target: PCWSTR) -> Result<(), &'static str> {
    let result = unsafe {
        ShellExecuteW(
            null_mut(),
            w!("open"),
            target,
            null(),
            null(),
            SW_SHOWNORMAL,
        )
    } as isize;
    if result <= 32 {
        Err("open-failed")
    } else {
        Ok(())
    }
}

#[tauri::command]
pub fn open_bluetooth_settings(window: tauri::WebviewWindow) -> Result<(), &'static str> {
    allow(&window, true)?;
    open(w!("ms-settings:bluetooth"))
}

#[tauri::command]
pub fn open_app_releases(window: tauri::WebviewWindow) -> Result<(), &'static str> {
    allow(&window, false)?;
    open(w!(
        "https://github.com/leisurefire/huawei-audio/releases/latest"
    ))
}

#[derive(Deserialize)]
struct Release {
    tag_name: String,
    draft: bool,
    prerelease: bool,
}

fn release_tag(bytes: &[u8]) -> Result<String, &'static str> {
    let release: Release = serde_json::from_slice(bytes).map_err(|_| "invalid")?;
    if release.draft || release.prerelease || release.tag_name.len() > 64 {
        return Err("invalid");
    }
    Ok(release.tag_name)
}

fn latest_tag() -> Result<String, &'static str> {
    let bytes = public_json::get(Resource::LatestRelease).map_err(|error| match error {
        FetchError::Status(403 | 429) => "limited",
        FetchError::Status(404) => "missing",
        _ => "network",
    })?;
    release_tag(&bytes)
}

#[tauri::command]
pub async fn check_app_update(window: tauri::WebviewWindow) -> Result<String, &'static str> {
    allow(&window, false)?;
    tauri::async_runtime::spawn_blocking(latest_tag)
        .await
        .map_err(|_| "network")?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_the_public_release_tag_crosses_the_bridge() {
        let release =
            br#"{"draft":false,"prerelease":false,"tag_name":"v0.10.1","html_url":"unused"}"#;
        assert_eq!(release_tag(release).unwrap(), "v0.10.1");
        for json in [
            r#"{"draft":true,"prerelease":false,"tag_name":"v0.2.0"}"#,
            r#"{"draft":false,"prerelease":true,"tag_name":"v2.0.0"}"#,
            r#"{"draft":false,"tag_name":"v1.0.0"}"#,
            r#"{"message":"Not Found"}"#,
            "bad",
        ] {
            assert_eq!(release_tag(json.as_bytes()), Err("invalid"));
        }
    }

    #[test]
    #[ignore = "manual opt-in to a public GitHub request"]
    fn read_public_release() {
        let tag = latest_tag().expect("GitHub latest release");
        assert!(tag.starts_with('v'));
        println!("Public release {tag}");
    }
}
