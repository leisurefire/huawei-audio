fn main() {
    // Recompile Windows resources when branding changes; tauri-build otherwise
    // watches configuration/capabilities but can retain the previous resource.lib.
    for icon in ["icons/icon.ico", "icons/icon.png", "icons/32x32.png"] {
        println!("cargo:rerun-if-changed={icon}");
    }
    tauri_build::build()
}
