# 选定蓝白耳机 v12 正式图标

源图：earpan-headphones-blue-white-v12.png，原文件保持不变。生成提示词见同目录 earpan-headphones-blue-white-v12.prompt.md。

使用内置 imagegen 进行过透明外缘清理候选，仍有零散 alpha 杂点，未采用候选替代选定内部图案。最终采用代码原生 SVG 导出边界：earpan-app.svg 内嵌原始 PNG 字节，以 x=76/y=87/width=1103/height=1083/rx=270 的圆角蓝色底板内边界裁切，保留全部内部耳机与渐变。Tauri 本地 CLI 从 SVG 导出透明 PNG 与多尺寸 ICO，未安装新依赖。

用途：src-tauri/icons/icon.png 为 512px 默认窗口/打包图片；icon.ico 含 16/24/32/48/64/256px 32 位图层，用于 Windows EXE、快捷方式与安装包；32x32.png 为托盘明确入口。public/app-icon.png 为 128px 网页/侧栏图标，favicon.ico 为浏览器入口。通知中的耳机产品图片仍为设备图，Studio 默认用黑色产品图。

检查：PNG alpha 连通块由原始 117 块变为正式 512/128/32px 均为 1 块，无游离外缘杂点；已查看浅色/深色底 16–128px 预览。未替换正在运行的旧进程、未安装、未提交/推送。

清理候选提示词：Edit this exact selected app icon ONLY to clean the transparent outer edge. Keep the interior pixels, white continuous headphone arch, two full seamless earcups, their placement and proportions, and blue/white soft gradients visually identical. Do not redesign, redraw, reinterpret, add seams, add highlights, change colors or crop the design. Remove the scattered cyan/blue alpha flecks outside the blue rounded tile and the ragged cyan fringe; make the perimeter smooth with clean antialiasing and the exterior fully transparent. Keep a square canvas with balanced transparent padding and the same rounded blue tile silhouette. Output one production-ready cleaned version.

Windows 资源构建补充：build.rs 明确跟踪 icons/icon.ico、icon.png 和 32x32.png，避免旧 resource.lib 导致新包仍嵌入旧图标。最终构建后逐项核对 ICO 图层载荷是否进入 EXE 和安装包。

NSIS 安装器与卸载器显式指定 icons/icon.ico。最终用 tauri bundle --bundles nsis --no-binary-patching 复用已验证 EXE，仅重新打包；EXE 与安装器均验证六个 ICO 图层载荷完全匹配。
