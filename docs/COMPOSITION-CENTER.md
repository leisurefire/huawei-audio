# Windows Composition control center

The control center uses the local `earpan-composition` host and a minimal Wry
0.57.0 patch. The main window retains its existing host. Tauri protocols and IPC
remain managed by Wry; this is not a separate browser or a second application.

## Rendering and material

One animated ContainerVisual contains a shadow-only SpriteVisual and a
rounded-clipped container holding HostBackdropBrush, neutral tint, and WebView2's
root visual. Scale, offset and opacity are applied to their shared parent.
The shadow opacity mask comes from an off-tree rounded ShapeVisual through a
CompositionVisualSurface. The opaque mask shape is never displayed behind the
material: separately antialiased visible shapes can leak a pale fringe around
dark corners. The WebView subtree must not be flattened into a LayerVisual:
that can produce black content. The page and its compact layout must both be
transparent and have no CSS corner clipping in this mode. The native geometric
clip is the single owner of the outer radius. `DWMWA_BORDER_COLOR=COLOR_NONE`
also suppresses the stationary HWND frame independently of the animated shadow.

The material is Mica-like, not the system Mica wallpaper material. It samples
the window backdrop and uses a dense neutral tint to reduce colour contamination:
light `(243,243,243)` / dark `(32,32,32)`, alpha `224/255`. Shadow blur is 14 DIP,
vertical offset 4 DIP, opacity 0.14 light / 0.24 dark. Radius is 12 DIP with 16 DIP
padding reserved around the surface. Open/close durations are 250/167 ms.
Windows animation preferences are respected.

## Input and DPI

- Forward mouse buttons, capture, leave, wheel and horizontal wheel through the
  composition controller; forward touch/pen pointer data through its pointer API.
- Use physical pixels for native bounds and pointer positions. Subtract the
  surface padding once. Controller bounds also include the resting padding so
  UI Automation and IME positioning have the correct origin.
- Set WebView rasterization scale from the window DPI. Reflow after size/DPI
  messages; notify WebView when its parent moves. Move to the target monitor
  before applying that monitor's physical size.
- Expose the WebView automation provider through `WM_GETOBJECT`. Transfer focus
  when opening finishes and when the host receives focus.
- Disable pointer forwarding during the short transform animation. Resting
  visuals have unit scale, so input does not require a changing inverse matrix.
- The page reports its current header drag rectangle, excluding action buttons,
  after rendering, resize and scroll. The composition host starts the Windows
  move loop directly from mouse down in that rectangle. The entire composition
  follows it; the original host retains Tauri drag regions. Stale animation/close
  callbacks cannot hide a reopen. Mouse leave sends zero coordinates/keys, as
  required by WebView2, rather than converting its unused LPARAM as a point.

## Fallbacks

In **偏好设置 → 控制中心外观 → 背景材质**, choose **纯色背景** to keep native
motion with an opaque surface. **原生磨砂** is the default. The preference is
stored as `center-material` and shared between windows. Disabled Windows advanced
effects also select an opaque surface when appearance is applied.

If native host creation fails, Wry uses its original windowed controller and the
existing solid CSS center. For diagnosis, launch with environment variable
`EARPAN_SOLID_CENTER=1` to force that original host. This is distinct from the
in-app material preference. Full graphics-device-loss reconstruction is not
implemented; restart with the original host if the graphics stack fails.

## Verification and build

2026-10-24: 56 frontend unit tests, 93 application Rust tests (1 ignored),
2 composition geometry tests, and all 19 control-center browser tests passed.
The native-mode/material regressions and an additional native drag-region test
were rerun after the final changes and all three passed (20 distinct center tests).
TypeScript/Vite and NSIS build
completed. The geometry tests cover 100%, 125%, 150%, 175%, 200% and 250% scaling.

Native UI checks used an isolated profile and the release executable with
`--ui-preview --preview-device=studio`. On this Windows machine at 200% scaling,
menu selection, wheel scrolling, Escape after opening, native dragging, rounded
clipping, material switching and forced original-host fallback were exercised.
No real headphone operations or installer installation were performed. Browser
tests do not establish native graphics or device acceptance.

Mixed-DPI physical monitors, touch/pen hardware, IME candidate windows, live
Windows-wide theme switching and other GPU/Windows combinations remain unverified.

2026-10-24 follow-up: native light/dark application palettes and materials were
checked at 200% scaling, using both normal timing and 12x slow-motion sampling.
Open, resting, close and hidden states showed no pale corner rim, black blocks
or stationary outer frame in the sampled captures. Slow motion uses the same
composition graph/easing and changes duration only. The system theme was not
changed. Six focused browser regressions and two geometry tests passed; the
release/NSIS build succeeded. Evidence and the replacement installer are retained
in `deliverables/20261024T135825Z-composition-edges/`; scratch profiles and copies
are in the matching `work/runs/` directory, expiring on 2026-11-07.

For isolated visual diagnostics, add `--preview-theme=light` or
`--preview-theme=dark` alongside `--ui-preview --preview-device=studio`. These
select the application's CSS palette and native material without changing the
Windows theme. `--preview-slow-motion` stretches native animation time by 12
and extends the close fallback timer accordingly; it requires `--ui-preview`.
Production timing and system-theme behaviour are unchanged. Slow-motion captures
help inspect intermediate geometry but must be followed by normal-speed checks.

Build from the repository root using installed Node/Cargo and existing caches:

```powershell
$env:PATH="$HOME/.cargo/bin;C:/Program Files/nodejs;$env:PATH"
$env:CARGO_NET_OFFLINE='true'
& 'C:/Program Files/nodejs/node.exe' node_modules/@tauri-apps/cli/tauri.js build --bundles nsis
```

Use the existing `src-tauri/target` directory; do not clean or relocate caches.
This run's scratch output is `work/runs/20261024T130920Z-composition-center/`
(expires 2026-11-07). The retained test installer and compact verification record
are in `deliverables/20261024T130920Z-composition-center/`.

References: [WebView2 CompositionController](https://learn.microsoft.com/en-us/microsoft-edge/webview2/reference/win32/icorewebview2compositioncontroller),
[HostBackdropBrush](https://learn.microsoft.com/en-us/uwp/api/windows.ui.composition.compositor.createhostbackdropbrush),
[DropShadow opacity mask](https://learn.microsoft.com/en-us/uwp/api/windows.ui.composition.dropshadow.mask),
[CompositionVisualSurface](https://learn.microsoft.com/en-us/uwp/api/windows.ui.composition.compositionvisualsurface),
[Microsoft WebView2 input sample](https://github.com/MicrosoftEdge/WebView2Samples/blob/main/SampleApps/WebView2APISample/ViewComponent.cpp).
