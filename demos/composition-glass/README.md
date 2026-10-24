# Windows Composition 玻璃控制中心原型

这是可独立运行的 Windows 专用宿主演示。背景、圆角、阴影和真实 WebView2 网页属于同一棵 Windows Composition 视觉树，共用父节点的缩放、位移与透明度动画。耳畔正式控制中心仍保留纯色背景。

## 运行

需要 Windows 11（build 22000 或以上）、已安装的 Microsoft Edge WebView2 Runtime 和可用的桌面合成。直接运行交付的 `earpan-composition-demo.exe`，无需安装，不连接耳机。

- **整块重播 / F2**：400 ms 展开，带轻微回弹。
- **收起后返回 / Esc**：220 ms 收起，停留 700 ms 后自动返回。
- **慢动作**：将展开、收起分别放慢至 1.8 秒。
- **定格 / 恢复**：停在进度 45%，检查边缘、缩放后的点击和拖动。
- **切换深浅**：同时切换原生材质着色与网页主题。
- 拖动标题移动玻璃，观察不同背景上的采样；输入框、滑块、计数按钮可交互。
- 关闭玻璃右上角或对照背景窗口，退出整个 demo。

程序默认在 EXE 旁的 `work/runs/<timestamp>-glass-demo/` 创建隔离 WebView2 profile、日志和 14 天到期清单；也可通过 `--data-dir <目录>` 指定。到期只代表可清理候选，不自动删除。不会读取或修改耳畔的应用数据。

## 实现结构

```text
WS_EX_NOREDIRECTIONBITMAP popup HWND
└─ DesktopWindowTarget
   └─ ContainerVisual root
      └─ ContainerVisual group  ← 唯一动画父节点
         ├─ LayerVisual shadow
         │  └─ rounded silhouette + DropShadow
         └─ ContainerVisual clipped ← CompositionGeometricClip
            ├─ SpriteVisual: HostBackdropBrush
            ├─ SpriteVisual: light/dark tint
            └─ ContainerVisual: WebView2 CompositionController.RootVisualTarget
```

背景通过 `DWMWA_USE_HOSTBACKDROPBRUSH` 和 `CreateHostBackdropBrush` 采样窗口后的桌面，由系统合成。网页背景完全透明；页面没有整体 CSS transform、CSS backdrop-filter 或网页外层阴影。圆角由原生几何裁切负责，不使用 `SetWindowRgn`，也没有 `WS_EX_LAYERED` 全窗口透明度。

**不能把 WebView 子树一起放进带阴影的 LayerVisual 做离屏扁平化。** 本机测试时这样会导致网页区域变黑。阴影现在只对独立圆角轮廓做离屏合成；阴影层与网页层仍属于同一个动画父节点。定格、深色和动画中间帧均已检查，没有固定尺寸的可见外框。

CompositionPropertySet 的单一进度 `P` 驱动 scale、offset、opacity。原生 compositor 自行逐帧运行，网页只发开始/收起等命令。完成回调带 generation，旧回调不能覆盖新动作。背景随透明度降低时，对照方格会逐渐显露，这是整组淡出的结果。

输入坐标先除 DPI，再逆变换父节点缩放与位移，最后转换为 WebView 物理像素。圆角空白区不命中网页。鼠标按下获取捕获并将键盘焦点交给 WebView；标题使用原生非客户区拖动。DPI 改变更新尺寸、圆角、阴影和 WebView rasterization scale，移动通知 WebView 更新父窗口位置。运动中的指针输入暂时禁用，稳定状态和定格状态可交互。

## 验证范围与尚未覆盖的部分

2026-10-24 本机 Windows、200% 缩放下通过 Computer Use 检查：

- 深浅主题、背景采样、圆角、网页内容正常显示。
- 正常尺寸及 89% 缩放定格下点击计数有效；中英文文本写入、Tab 切换和滑块拖动有效。
- 定格时拖动标题有效，位置改变后背景采样更新。
- 收起中间帧的内容、背景与圆角同向缩小并淡出，收起后自动返回。
- Rust 坐标与圆角测试覆盖 100%、125%、150%、200%、250% 的数学变换。

这不是可直接替换 Tauri/Wry 的正式宿主。触摸/笔的 `SendPointerInput`、真正的 IME 候选窗、跨不同 DPI 显示器拖动、屏幕阅读器、系统节能/关闭透明效果、其它显卡组合尚未验收。WebView 暴露的 UI Automation 边界尚未跟随父视觉变换；自动化按元素矩形定位可能偏移，本次用实际画面坐标验证鼠标。网页内键盘输入和 Tab 正常，但完整的原生焦点边界与无障碍桥接仍需补齐。

背景模糊由 Windows 提供，受系统透明效果与电源策略影响；目前没有承诺与鸿蒙的材质参数逐像素一致。若集成到正式应用，应先补齐上述宿主能力与材质回退，再接入现有控制中心页面和业务 IPC。

## 构建

复用现有 Rust/MSVC 和 Cargo 缓存，依赖由独立 `Cargo.lock` 固定。脚本使用离线构建，不下载安装依赖，也不修改正式 Tauri 构建入口：

```powershell
./demos/composition-glass/build.ps1 -Run
cargo test --manifest-path demos/composition-glass/Cargo.toml --target-dir src-tauri/target/composition-demo --locked --offline
```

稳定构建缓存放在 `src-tauri/target/composition-demo/`，不当作一次性测试输出删除。若缺工具或缓存，先运行全局 `Get-DependencyReusePlan.ps1 -ProjectRoot <repo>` 检查可复用安装。

## 官方参考

- [WebView2 CompositionController、RootVisualTarget 与输入转发](https://learn.microsoft.com/en-us/microsoft-edge/webview2/reference/win32/icorewebview2compositioncontroller)
- [HostBackdropBrush 桌面采样与系统策略](https://learn.microsoft.com/en-us/uwp/api/windows.ui.composition.compositor.createhostbackdropbrush)
- [LayerVisual 的离屏合成与阴影](https://learn.microsoft.com/en-us/uwp/api/windows.ui.composition.layervisual)
- [DWMWA_USE_HOSTBACKDROPBRUSH](https://learn.microsoft.com/en-us/windows/win32/api/dwmapi/ne-dwmapi-dwmwindowattribute)
