# 控制中心材质回退与后续方案（2026-10-24）

当前交付恢复纯色背景。用户实际安装后反馈原生模糊版出现黑色区域、圆角未显示，因此撤回该实现，不能将之前的 HWND 区域/alpha 回读或浏览器测试当作最终桌面合成通过。

## 本次回退

- 恢复之前的原生窗口管理，不再添加整窗 layered alpha、逐帧 SetWindowRgn 或原生 blur。
- 恢复 WebView 内的实色画布与 22px CSS 圆角；内容、背景、圆角一起执行 0.8 → 1 的缩放及淡入淡出。原生宿主继续透明且无阴影，不增加固定底板。
- 保留四方向托盘锚点、关闭代次保护、减少动态效果，以及此前已认可的星环、组件配色。
- 移除实验专用原生命令、动画驱动、样式与测试；实验源码副本保存在本轮临时目录，便于复盘。

## 已知事实与尚未确认的原因

1. 旧实现同时驱动 WebView 的 CSS transform、HWND 区域裁剪及整窗 alpha；它们并不是同一次合成提交。相同插值参数也不能保证显示帧同步。
2. Microsoft 明确说明，使用窗口区域或逐像素 alpha 的窗口无法使用系统自动圆角。旧实现主动关闭 DWM 圆角并自行裁剪；区域回读正确只能证明 USER32 接收了区域，不能证明 WebView 和桌面模糊的最终像素正确。[系统圆角限制](https://learn.microsoft.com/en-us/windows/apps/desktop/modernize/ui/apply-rounded-corners)
3. 旧调试中曾实际遇到 Tao 显示窗口重写扩展样式，导致 layered alpha 调用失败；补回样式解决的是该调用错误，未证明整个合成路径可靠。
4. 用户报告的黑色像素与圆角缺失尚未通过其桌面逐帧捕获定位到具体渲染层。合成路径不兼容是工作假设，不归因于用户显卡、主题或系统设置。

## 更值得验证的方向

建议先做一个独立的 composition-hosted WebView2 原型。官方 `ICoreWebView2CompositionController.RootVisualTarget` 可以把 WebView 接入 DirectComposition 或 Windows Composition 的 visual tree。目标是将内容、背景材质放在同一父 visual 下，由合成器统一处理缩放、淡出和圆角裁剪，避免 JS 每帧跨 IPC 设置窗口区域。[WebView2 visual hosting](https://learn.microsoft.com/en-us/microsoft-edge/webview2/reference/win32/icorewebview2compositioncontroller)

这是待验证的架构方向，不是即插即用的修复：当前锁定 wry 0.57.0 使用 `CreateCoreWebView2Controller[WithOptions]` 的窗口承载方式。接入 composition controller 需要调整宿主，并处理鼠标、触摸、光标、焦点、DPI、无障碍、输入法及弹出菜单。桌面 backdrop 能否与该 visual tree 正确组合、在不支持或禁用透明度时如何回退，也必须在原型中确认。

更保守的取舍是让系统管理固定尺寸的材质面板，仅淡入淡出或移动；但无法同时保证用户要求的整块背景随缩放变化，因此不作为本轮替代实现。单独增加模糊窗口、截图模拟模糊、继续叠加 HWND 样式都不优先采用。

原型验收应覆盖实际桌面深浅/高对比背景、冷启动与快速重开、收起、100%–200% DPI 和跨屏，录制整个合成画面并检查每帧黑边/固定矩形/圆角。原型通过前保持当前纯色版本。

## 本轮证据

`work/runs/20261024T090513Z-solid-center/`：实验源码副本、回归与构建日志，到期日 2026-11-07，仅作为清理候选。测试包独立保留在 deliverables。此次不自动安装、不操作真实耳机，不声称完成用户安装环境验收。
