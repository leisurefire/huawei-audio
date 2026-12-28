# 选定蓝白耳机 v12 正式图标

## 当前导出入口

| 场景 | 源文件 | 输出 |
| --- | --- | --- |
| 浅色与深色任务栏的托盘 | `earpan-tray.svg` | `src-tauri/icons/tray.png` 和 `tray-dark.png`，透明底 32 px，颜色分别为 #181818 和 #f5f5f5 |
| 通知顶部应用标识 | `earpan-notification.svg` | `public/notification-icon.png`，蓝底白色耳机 128 px，安装到 EXE 旁 |
| 侧栏品牌 | `earpan-app.svg` | `public/brand-icon.png` |
| 窗口、安装器 | `earpan-app.svg` | `src-tauri/icons/icon.ico` 和窗口 PNG |

从项目根目录执行 `node scripts/generate-tray-icon.mjs <run> --tray-only` 可只导出两种托盘配色。去掉 `--tray-only` 会同时重建通知和侧栏图标。窗口资源使用 `node scripts/generate-window-icon.mjs <run>`。运行目录必须已包含 manifest.json。

## 历史记录 · 2026-10-28 小尺寸场景优化

- 托盘：`earpan-tray.svg` 为透明背景的简化耳机，蓝色实心主体与浅色轮廓兼顾深浅背景；导出至 `src-tauri/icons/tray.png`（32px）。不再使用完整蓝色底板缩略图。
- 通知顶部应用标识：`earpan-notification.svg` 保留蓝色圆角底板，使用占比更大的平面白色耳机；导出至 `public/notification-icon.png`（128px）。安装资源和通知注册内容自检均指向此专用图标。通知正文产品图、测试通知和未知设备回退图仍保留原逻辑。
- 左上角品牌：原立体图案仅通过 SVG 视口收紧留白，导出 `public/brand-icon.png`（128px），显示尺寸由 28px 调整为 32px；折叠侧栏同步调整水平内边距保持居中。
- 可复现导出入口：`node scripts/generate-tray-icon.mjs <包含 manifest.json 的运行目录>`，复用本地 Tauri CLI，无新增依赖。系统字体 mstmc.ttf 的解析警告不影响这些不含文字的 SVG。
- 桌面、任务栏、安装器、关于页继续使用原有完整图标。本轮仅对静态资源做深浅底、多尺寸目视检查，不等同于 Windows 托盘和通知实际显示验收。

以下为此前完整图标的来源和导出记录。

源图：earpan-headphones-blue-white-v12.png，原文件保持不变。生成提示词见同目录 earpan-headphones-blue-white-v12.prompt.md。

使用内置 imagegen 进行过透明外缘清理候选，仍有零散 alpha 杂点，未采用候选替代选定内部图案。最终采用代码原生 SVG 导出边界：earpan-app.svg 内嵌原始 PNG 字节，以 x=76/y=87/width=1103/height=1083/rx=270 的圆角蓝色底板内边界裁切，保留全部内部耳机与渐变。Tauri 本地 CLI 从 SVG 导出透明 PNG 与多尺寸 ICO，未安装新依赖。

用途：src-tauri/icons/icon.png 为 512px 默认窗口/打包图片；icon.ico 含 16/24/32/48/64/256px 32 位图层，用于 Windows EXE、快捷方式与安装包；32x32.png 为托盘明确入口。public/app-icon.png 为 128px 网页/侧栏图标，favicon.ico 为浏览器入口。通知中的耳机产品图片仍为设备图，Studio 默认用黑色产品图。

2026-10-27：托盘入口改为独立的 `src-tauri/icons/tray.png`。运行 `node scripts/generate-tray-icon.mjs <包含 manifest.json 的运行目录>`，使用现有 SVG 和本地 Tauri CLI 导出 32px 图标；仅将导出视口从 `0 0 1254 1254` 收紧到 `64 64 1128 1128`，保留原图内部与圆角，底板宽度占比由约 88% 提升到约 98%。应用、EXE 和安装器图标保持原导出。

通知顶部的应用标识独立于正文 `appLogoOverride` 产品图。安装包将 `public/app-icon.png` 安装为 EXE 同目录的 `notification-icon.png`；通知注册写入 AUMID `IconUri`，并自检路径及文件内容。快捷方式显式指向 EXE 的第 0 个图标资源。参考 [Windows Community Toolkit 的通知注册实现](https://github.com/CommunityToolkit/WindowsCommunityToolkit/blob/main/Microsoft.Toolkit.Uwp.Notifications/Toasts/Compat/ToastNotificationManagerCompat.cs)。

检查：PNG alpha 连通块由原始 117 块变为正式 512/128/32px 均为 1 块，无游离外缘杂点；已查看浅色/深色底 16–128px 预览。未替换正在运行的旧进程、未安装、未提交/推送。

清理候选提示词：Edit this exact selected app icon ONLY to clean the transparent outer edge. Keep the interior pixels, white continuous headphone arch, two full seamless earcups, their placement and proportions, and blue/white soft gradients visually identical. Do not redesign, redraw, reinterpret, add seams, add highlights, change colors or crop the design. Remove the scattered cyan/blue alpha flecks outside the blue rounded tile and the ragged cyan fringe; make the perimeter smooth with clean antialiasing and the exterior fully transparent. Keep a square canvas with balanced transparent padding and the same rounded blue tile silhouette. Output one production-ready cleaned version.

Windows 资源构建补充：build.rs 明确跟踪 icons/icon.ico、icon.png 和 32x32.png，避免旧 resource.lib 导致新包仍嵌入旧图标。最终构建后逐项核对 ICO 图层载荷是否进入 EXE 和安装包。

NSIS 安装器与卸载器显式指定 icons/icon.ico。最终用 tauri bundle --bundles nsis --no-binary-patching 复用已验证 EXE，仅重新打包；EXE 与安装器均验证六个 ICO 图层载荷完全匹配。

2026-12-01：Windows 托盘恢复原版蓝底白色耳机，直接嵌入已有的 `src-tauri/icons/32x32.png`。旧的透明底托盘 SVG 导出仅供历史对照。

2026-12-01 后续调整：当前 Windows 托盘采用透明底单色耳机线框。两种配色共用 `earpan-tray.svg` 的路径；在已有 manifest 的运行目录执行 `node scripts/generate-tray-icon.mjs <run> --tray-only` 可单独导出两张 32px PNG。配色跟随任务栏的 Windows 系统模式。

2026-12-01：任务栏和窗口图标使用原版蓝白耳机图。运行 `node scripts/generate-window-icon.mjs <run>` 按居中的 1127 × 1127 视口导出多尺寸 ICO 和窗口 PNG。48px 图层的可见底板为 46 × 46px。

后续任务栏校准：按源图圆角底板边界导出正方形图标，各图层的中轴均铺满画布。主窗口通过 WM_SETICON 提供独立的 256px 大图标。
