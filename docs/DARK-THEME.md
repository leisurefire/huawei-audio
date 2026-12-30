# 鸿蒙电脑深色主题参考

2026-10-22。本轮修正原有偏蓝紫的深灰底色、浅色选中前景和产品图白色承托面。参考材料不随应用分发。

## 来源与证据范围

- [华为开发者：窗口，深浅模式](https://developer.huawei.com/consumer/cn/doc/doccenter-ux-design/window-0000002321868010)：明确的电脑窗口深浅对照，深色内容区为黑色，活动侧栏为受背景影响的炭灰色。这是官方设计示例，不是设置应用的实机截图。
- [华为开发者：色彩](https://developer.huawei.com/consumer/cn/doc/doccenter-ux-design/color-0000001776857164)：深色品牌色、组件背景、文字透明度和交互态。文档使用 ARGB，转换为 CSS 时把透明度移到末尾。该页面 background_primary 的深色表格值与其正文及电脑窗口示例存在冲突，因此主画布依据电脑窗口示例取黑色，不照搬该单元格。
- [华为开发者：深色模式](https://developer.huawei.com/consumer/cn/doc/doccenter-ux-design/dark-mode-0000001823255497)：文字对比度、背景分层和图片适配原则；页面中的手机示例不作为电脑色值证据。
- [HarmonyOS 6 电脑官网](https://consumer.huawei.com/cn/harmonyos-computer/harmonyos-6/)：页面内“设置”视频约 5 秒处展示开启深色模式后的小艺面板，作为深色蓝色控件和半透明面板的辅助参考，不能推断设置应用的全部配色。

没有找到并采用可确认为实机“设置应用深色页”的截图；网页搜索中深色模式开关关闭的浅色截图已排除。

## 本项目映射

| 用途 | CSS 色值 | 依据 |
| --- | --- | --- |
| 主画布 | `#000000` | 官方电脑窗口深色示例 |
| 非原生侧栏 | `#292b2e` | 活动窗口侧栏的近似不透明适配值 |
| 卡片 | `#202224` | 组件主要背景 |
| 详情面板 | `#191a1c` | 次级背景 |
| 菜单浮层 | `#2e3033` | 第四级背景用于分层 |
| 主文字 / 次文字 | `#ffffffe5` / `#ffffff99` | 90% / 60% 白色 |
| 品牌蓝 / 蓝色上的前景 | `#317af7` / `#ffffff` | 深色品牌色与 on-primary |
| 控件 / 悬停 / 按下 | `#ffffff19` / `#ffffff0c` / `#ffffff19` | 半透明叠加态 |
| 选中背景 | `#317af733` | 20% 品牌蓝叠加 |

成功、警告、错误文字采用适合小字号的本项目亮度调整值；不能把所有变量都称为官方 token。侧栏原生 Mica 继续由 Windows 合成，浏览器的近似实色无法证明原生材质表现。产品矢量示意仅加浅色轮廓，以保持黑色型号在深色卡片上可辨，产品照片不反色。

显式深色与跟随系统的深色使用相同变量；菜单、设备详情和控制中心共用这些变量。

2026-10-23 第三轮补充：浮层边框采用深色 `#ffffff26`，菜单阴影 `0 12px 36px #0006`、弹窗阴影 `0 20px 80px #0008`，遮罩 `#0008`。危险操作文字复用 `--error`；这些是应用内的对比度与层级适配值。详情见 [第三轮对齐记录](UI-ALIGNMENT-2026-10-23-ROUND3.md)。

## 2026-10-24 共享组件配色与星环

重新核对上述色彩页的“系统基础与语义 Token 全量表”，不采用其后“智能穿戴 Token 全量表”。同时查看官方[按钮设计](https://developer.huawei.com/consumer/cn/doc/doccenter-ux-design/button-0000001929683228)、[进度条设计](https://developer.huawei.com/consumer/cn/doc/doccenter-ux-design/progress-0000001929656644)与 [LoadingProgress 示例](https://developer.huawei.com/consumer/cn/doc/doccenter-references/api/ts-basic-components-loadingprogress)。

浅色画布改为 `#f1f3f5`，品牌色为 `#0a59f7`，主／次文字采用 90%／60% 黑色，控件底色采用 10% 黑色；深色使用对应的白色透明层。悬停／按下层分别采用 `0c`／`19` alpha，分隔线采用 `33` alpha。主要按钮、开启的开关、滑块进度、选中菜单和设备连接图标统一复用品牌色；搜索图标与下拉箭头使用主题对应的 60% 黑／白。状态指示和电量复用官方确认色，提示背景由对应语义色生成；小字号反馈文字仍保留本项目的对比度适配值。浅色浏览器侧栏改为中性灰近似材质，分类紫色仍是应用自定义值。

加载使用独立的中性配色：浅色 `#666666`、整体不透明度 0.9；深色白色、整体不透明度 0.6；蓝色主按钮内使用白色。透明度在整体合成后应用，避免破坏拖尾各层的渐变。圆环改用 SVG 描边，从 64 单位视图中的 1.8 增至 2.2（约 22%），描边不透明度为 0.65，避免 CSS 边框取整吞掉小幅增粗。3D 轨道、上下浮动、等宽拖尾与沿弧长渐隐保持不变。这些动画参数是本项目的视觉模拟，不代表系统原生实现。

本轮官方页面摘录、浅深主题截图和验证输出保存在 `work/runs/20261024T033317Z-harmony-palette/`，到期时间为 2026-11-07；到期后仅作为清理候选。

同日小尺寸补充：依据 [OpenHarmony LoadingProgressUtill](https://github.com/openharmony/arkui_ace_engine/blob/master/frameworks/core/components_ng/pattern/loading_progress/loading_progress_utill.h) 的描边表与分段线性插值，20px、36px 星环分别采用 1.31px、1.83px 描边；72px 使用本项目的 2.6px 视觉适配值。此设置替代上面的统一 2.2 视图单位描边，使用 SVG `non-scaling-stroke` 保持 CSS 像素宽度，小尺寸不再等比缩细。透明度与轨道参数不变。

轨道间距核对：同一源码以 40vp 为基准，轨道半径 17vp、内环半径 10.5vp，比值约 1.62；本项目 64 单位视图中的值为 25 和 18.94，比值约 1.32。静态半径比例不能支持“本项目整体间距更大”的判断，但也不能直接当成投影后每个角度的屏幕间距：原生 Camera3D 变换与本项目的透视拟合不同。此次保留已认可的轨道和浮动参数，没有据此宣称逐帧一致。

### 官方投影与拖尾叠加对齐（后续替代上述拟合参数）

`loading-geometry.ts` 按 [LoadingProgressModifier](https://github.com/openharmony/arkui_ace_engine/blob/master/frameworks/core/components_ng/pattern/loading_progress/loading_progress_modifier.cpp) 的 Y 30°、X −116°、Z 22° 顺序投影，并交换投影矩阵的 SKEW_Y / SCALE_Y。内环和轨道半径统一为 10.5/40、17/40。Rosen 的 [SkiaCamera 适配](https://github.com/openharmony/graphic_graphic_2d/blob/master/rosen/modules/2d_graphics/src/drawing/engine_adapter/skia_adapter/skia_camera.cpp) 调用 [Sk3DView](https://github.com/google/skia/blob/main/src/utils/SkCamera.cpp)：Y 轴符号、预乘顺序、初始 patch 方向和 −576 的相机位置均纳入计算。

1200ms 周期使用原生轨道贝塞尔曲线；前后顺序由轨道相位是否大于 50% 决定。内环浮动幅度为 `(环直径 + 描边) × 0.06`，小球半径按尺寸表插值，大小和透明度随时间采用原生阶段值。生成器为 20/36/72px 分别计算路径，避免把一个尺寸的透视直接缩放到其他尺寸。这里把原生几何像素映射到 CSS 像素，没有声称覆盖真机屏幕密度、系统版本和底层光栅化差异。

拖尾使用 20 个间隔 3° 的投影样点生成 alpha mask：每个样点先乘本帧透明度，再按 `0.82^index` 衰减，以 source-over 叠加。可见形状是一条等宽、圆端的连续弧线，覆盖 57°，而非将相同衰减系数直接套到屏幕弧长。这样保留投影压缩时的亮度积累及小球接合。每实例遮罩 ID 唯一；重绘时通过局部 reconcile key 保留遮罩及动画节点。

运行 `npm run generate:loading` 生成主程序使用的 `loading-motion.css` 和组件预览页专用的 `loading-motion-large.css`。构建时校验两份文件。20、36、72 px 分别按每圈 60、80、120 段采样，轨迹和透明度遮罩使用相同的时间点。`tests/loading-geometry.test.ts` 逐段核对插值结果与投影坐标，误差上限为 0.05 CSS px。源码参数参考图、各角度验证与回归输出位于 `work/runs/20261024T042234Z-official-orbit/`，到期 2026-11-07。参考图是按源码参数绘制的浏览器对照，不是真机录像。

## 验证

2026-10-24 后续共享控件核对见 [组件一致性与用户视频记录](UI-CONSISTENCY-2026-10-24.md)：补充菜单材质、指针/键盘状态、语义反馈及小尺寸加载的禁用态透明度。控制中心曾试用原生桌面模糊，因用户安装后反馈黑色区域、圆角缺失而撤回；当前恢复共用浅深画布的纯色背景，详见 [材质回退与复盘](CENTER-MATERIAL-REVIEW.md)。

前后截图、官方参考、主题跟随检查、小窗口布局结果与测试结果位于 `work/runs/20261022T082213Z-harmony-dark/`。参考截图、脚本及浏览器输出均为本地验收资料；原生 Mica 和真实设备写入不在本轮验收范围。目录 manifest 记录 2026-11-05 到期，届时仅成为清理候选。
