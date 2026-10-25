//! Per-user startup registration. Never enabled by installation or preview.
use std::{io, path::Path};
use winreg::{enums::{HKEY_CURRENT_USER, KEY_READ, KEY_WRITE}, RegKey};

const RUN_KEY: &str = r"Software\Microsoft\Windows\CurrentVersion\Run";
const VALUE: &str = "dev.leisure.huawei-audio";

fn command(exe: &Path) -> Result<String, String> {
    let path = exe.to_str().ok_or("程序路径无法转换为 Unicode")?;
    let path = if let Some(unc) = path.strip_prefix(r"\\?\UNC\") {
        format!(r"\\{unc}")
    } else {
        path.strip_prefix(r"\\?\").unwrap_or(path).to_owned()
    };
    let command = format!("\"{path}\" --autostart");
    // https://learn.microsoft.com/windows/win32/setupapi/run-and-runonce-registry-keys
    if command.encode_utf16().count() > 260 {
        return Err("程序路径过长，无法添加 Windows 启动项".into());
    }
    Ok(command)
}

fn read(key: &RegKey) -> io::Result<Option<String>> {
    match key.get_value(VALUE) {
        Ok(value) => Ok(Some(value)),
        Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(e),
    }
}

fn write(key: &RegKey, enabled: bool, expected: &str) -> io::Result<bool> {
    if enabled {
        key.set_value(VALUE, &expected)?;
    } else if let Err(e) = key.delete_value(VALUE) {
        if e.kind() != io::ErrorKind::NotFound { return Err(e); }
    }
    let actual = read(key)?.as_deref() == Some(expected);
    if actual != enabled { return Err(io::Error::other("启动项回读不一致")); }
    Ok(actual)
}

pub fn status() -> Result<bool, String> {
    let expected = command(&std::env::current_exe().map_err(|e|e.to_string())?)?;
    match RegKey::predef(HKEY_CURRENT_USER).open_subkey(RUN_KEY) {
        Ok(key) => read(&key).map(|value|value.as_deref() == Some(&expected)).map_err(|e|e.to_string()),
        Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(false),
        Err(e) => Err(e.to_string()),
    }
}

pub fn set(enabled: bool) -> Result<bool, String> {
    let expected = command(&std::env::current_exe().map_err(|e|e.to_string())?)?;
    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    let key = if enabled {
        hkcu.create_subkey(RUN_KEY).map(|(key,_)|key)
    } else {
        match hkcu.open_subkey_with_flags(RUN_KEY, KEY_READ | KEY_WRITE) {
            Err(e) if e.kind() == io::ErrorKind::NotFound => return Ok(false),
            result => result,
        }
    }.map_err(|e|e.to_string())?;
    write(&key, enabled, &expected).map_err(|e|e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn quoted_startup_command_handles_spaces_and_unicode() {
        assert_eq!(command(Path::new(r"C:\应用 程序\耳畔.exe")).unwrap(), "\"C:\\应用 程序\\耳畔.exe\" --autostart");
        assert_eq!(command(Path::new(r"\\?\C:\Apps\earpan.exe")).unwrap(), "\"C:\\Apps\\earpan.exe\" --autostart");
        assert!(command(Path::new(&format!("C:\\{}.exe", "a".repeat(260)))).is_err());
    }

    #[test]
    fn registration_roundtrip_preserves_other_values() {
        // Isolated test key; never touches the Windows Run key.
        let root = RegKey::predef(HKEY_CURRENT_USER);
        let path = format!(r"Software\EarPanTests\Autostart-{}-{}", std::process::id(), std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos());
        let (key, _) = root.create_subkey(&path).unwrap();
        let result = std::panic::catch_unwind(|| {
            key.set_value("unrelated", &"keep").unwrap();
            assert_eq!(read(&key).unwrap(), None);
            assert!(write(&key, true, "\"C:\\Ear Pan.exe\" --autostart").unwrap());
            assert!(!write(&key, false, "\"C:\\Ear Pan.exe\" --autostart").unwrap());
            assert!(!write(&key, false, "\"C:\\Ear Pan.exe\" --autostart").unwrap());
            assert_eq!(key.get_value::<String,_>("unrelated").unwrap(), "keep");
        });
        drop(key);
        root.delete_subkey_all(&path).unwrap();
        if let Err(error) = result { std::panic::resume_unwind(error); }
    }
}
