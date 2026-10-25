# EarPan Wry patch

Base: crates.io `wry` **0.57.0**, copied from the existing Cargo registry cache.
The upstream Rust sources, build script, manifest, README and MIT/Apache-2.0
licenses are retained. No Cargo registry cache files are modified.

Local changes are limited to `Cargo.toml` and `src/webview2/mod.rs`:

- Add the Windows-only local `earpan-composition` dependency.
- For webview ID `center`, create a WebView2 CompositionController using that
  dependency. Keep Wry's normal initialization scripts, protocols and IPC.
- Keep the normal controller when `EARPAN_SOLID_CENTER` is present or native
  composition creation fails. Other webviews use the upstream controller.
- Let the native host own composition bounds; skip Wry's windowed-controller
  resize/reparent subclass for this controller, and detach the host on drop.

`src-tauri/Cargo.toml` selects this source through `[patch.crates-io]`. Retain the
lockfile. When updating Wry, rebase these changes explicitly and recheck native
input, focus, DPI, UI Automation and both fallback paths. The production host
is documented in `../../docs/COMPOSITION-CENTER.md`.
