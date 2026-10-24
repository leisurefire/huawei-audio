# 自动更新与控制中心（2026-10-23）

**当前状态（2026-10-24 后续）：** 用户安装反馈模糊版有黑色区域及圆角缺失，原生材质实验已撤回。现在恢复纯色背景、CSS 圆角和原来的整体收放动画；下面有关原生材质接入的段落仅保留为实验历史，不代表当前交付。原因边界和后续方案见 [材质回退与复盘](CENTER-MATERIAL-REVIEW.md)。

主题始终跟随 Windows，忽略旧的手动主题偏好。普通界面移除手动扫描、读取和刷新入口。设备发现使用原有后台枚举；连接后自动读取能力，间隔更新，交互中的菜单/弹窗不会被定时查询打断。未增加后台持续蓝牙会话或依赖。

后续修复：主窗口与控制中心共用 Rust 读取池，自动读取最短间隔 15 秒；后台读取不再占用前台 busy。连接通知先查询共享电量再提交，短暂重连复用电量缓存。详见 [共享读取与连接通知](SHARED-READS.md)。

控制中心只显示 Windows 当前报告已连接的受支持产品；没有连接时显示本软件确实观察过连接的产品（最多 32 项），空安装不会以 FreeClip/Studio 填充。仅配对不产生使用历史。点击历史产品请求 Windows 音频重连，等待后续蓝牙枚举确认，超时允许重试。驱动不提供可重连音频过滤器时明确提示，不把 RFCOMM 控制通道连接当作音频连接。

原生定位使用托盘图标和对应显示器工作区的物理坐标，尽量对齐托盘中心，接近屏幕边缘时限制在工作区内。上下左右分别以靠近托盘的一侧作为缩放原点，整块表面从 80% 展开至 100%，退出时反向缩小并淡出，不再单轴压扁内容。关闭控制中心的原生 shadow，去掉 Windows 无装饰窗口阴影附带的白色边框；不逐帧改变 HWND 尺寸。失去焦点、关闭及 Escape 触发退出动画；代次校验防止旧回调隐藏再次打开的窗口。减少动态效果时立即显示或隐藏。

时长与曲线参考 [Microsoft Timing and easing](https://learn.microsoft.com/en-us/windows/apps/design/motion/timing-and-easing)：展开 250ms、`cubic-bezier(0,0,0,1)`，退出 167ms、`cubic-bezier(1,0,1,1)`。这是 Windows 动效原则的项目适配，不声称复刻系统全部窗口动画。原生阴影行为依据 [Tauri WindowConfig](https://tauri.app/reference/config)。

## 界面细节

2026-10-24 后续接入原生桌面模糊：`center_material.rs` 使用已有 window-vibrancy 的 composition blur，WebView 仅绘制浅深主题的半透明色层与卡片。背景、内容、轮廓共用同一动画进度：CSS 缩放内容，`SetWindowRgn` 按同一缩放和 DPI 更新整窗圆角区域（基础半径 22 CSS px），`SetLayeredWindowAttributes` 淡入淡出整个窗口。DWM 固定边框、固定圆角和窗口阴影关闭，避免出现不随动画变化的外框。显示前先设置空区域和零 alpha；每帧补回 Tao 显示/聚焦可能移除的 layered 标记。

每次最多发送一个原生帧；新的展开代次使旧收起帧与隐藏回调失效。原生 API 失败时回退为原有实色圆角面板；减少透明度和高对比模式也使用实色。模糊及色层是视频观感的 Windows 适配，不代表从录像测得官方 blur 半径。API 依据：[SetWindowRgn](https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-setwindowrgn)、[SetLayeredWindowAttributes](https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-setlayeredwindowattributes)、[window-vibrancy](https://github.com/tauri-apps/window-vibrancy)。

- 下拉框按内容确定宽度，统一描边箭头和选中标记。二元开关使用胶囊轨道与白色圆形滑块；未知状态文字标明未读取并禁用，不伪装成已关闭。音质偏好、音效、手势动作等多种语义仍使用菜单。
- 侧栏分隔线与悬停背景使用不同伪元素，悬停背景限制在按钮边界内，键盘焦点轮廓置于边界内。自动更新保留当前导航项。
- 滚动容器预留固定滚动条区域，主内容左右对称，动态内容增减不会挤动控件；保留原生滚轮、拖动、键盘滚动。
- 耳机内的设备列表按正在播放、已连接、未连接分组，同组保持原顺序；过期记录不推断实时播放。已确认播放状态的图标右下角显示频谱曲线圆标，减少动态效果时静止。
- Studio 分为声音、交互、佩戴。关闭噪声控制时级别位置留空。兼容产品库迁移至侧栏“关于”。
- 控制中心移除顶部设备切换条，直接展示设备卡片。多台同时连接时跟随主设备页选择，所选设备断开后回退至已连接设备，不继续显示断开设备的控制。
- 单组电池产品把绿色环形电量放在设备卡片右侧，取消重复电量卡；多组电池仍分别展示。未知显示破折号，0% 保留零值；只有确认正在充电才显示闪电，充电文字保留给辅助阅读，不常驻显示。
- 声音、交互、佩戴、设备管理共用标题字号/字重、行高、左右留白、图标尺寸与分隔线。参考 [华为鸿蒙电脑声音设置](https://consumer.huawei.com/cn/support/content/zh-cn16049878/)，尺寸为本项目适配值。优先使用本机已安装的 HarmonyOS Sans，缺失则使用 Windows 字体，不新增字体下载或安装包字体负担。
- Studio 修改等待期间保留现有可用设置观感，只在操作处显示进度。设备状态变化或回读未确认时立即只读同步对应字段，必要时 2.5 秒后再只读尝试一次；不重发写入、不全量探测、不清空无关设置。同步后的实际值与目标不同则提示重新选择；仍无法确认时该字段保持未知，正常自动更新继续恢复。断开重连或后续操作会使旧重试失效。

## Studio 协议边界

本轮仅重用已确认的命令，不新增未经验证的硬件写入：

| 项目 | 已确认 | 本版处理 |
| --- | --- | --- |
| 智慧动态 | `2B/2A` 的 tag 1 返回级别和模式；级别 3 表示动态 | 显示“智慧动态”。没有可靠字段说明此刻实际采用轻度/均衡/深度，不添加推测括注 |
| ANC 键范围 | 其他型号有长按动作命令，Studio 上游配置未启用此处理器 | 交互区提示在智慧生活设置；不移植其他型号写入命令 |
| 自动关机 | 华为确认 Studio 最新固件支持 1/2/3/12/24 小时 | 佩戴区提供智慧生活设置指引；公开实现未找到可靠读写命令，不提供无效菜单 |

证据：[OpenFreebuds Studio 固定版本](https://github.com/melianmiko/OpenFreebuds/blob/59b77e334f438fb670ba8873e6e721bfabdb7238/openfreebuds/driver/huawei/driver/per_model/buds_studio.py)、[同版本 ANC 处理](https://github.com/melianmiko/OpenFreebuds/blob/59b77e334f438fb670ba8873e6e721bfabdb7238/openfreebuds/driver/huawei/handler/anc.py)、[华为 Studio 自动关机说明](https://consumer.huawei.com/cn/support/content/zh-cn15768813/)。

重连依据：[Microsoft KSPROPERTY_ONESHOT_RECONNECT](https://learn.microsoft.com/en-us/windows-hardware/drivers/audio/ksproperty-oneshot-reconnect)。该 API 返回成功仅表示驱动接受请求，不能单独证明设备已连接。`--audio-reconnect-status <报告.json>` 只枚举匹配过滤器及控制接口，不发送重连请求。

## 验证边界

定位几何、动画代次、历史筛选、开关映射、状态回读及布局可以自动验证；真实托盘/多屏缩放、焦点收起、Windows 音频重连、通知可见与点击、所有硬件设置仍需人工验收。此次未自动安装、启动图形程序、操控桌面、发送真实通知或控制真实耳机。

上述边界描述的是 2026-10-23 轮次。2026-10-24 原生材质补充：已运行隔离数据目录的 Windows 调试预览窗口，在当前 200% DPI 下检查展开、收起及圆角，读取真实 HWND 区域和整窗 alpha；并验证四方向几何、浅深主题、减少动态效果、失败回退和打断重开。窗口截图不等于完整桌面合成录像，模糊强度的最终观感、多屏和不同 Windows 版本仍需实际桌面验收。本轮未安装发布包、修改系统主题或执行耳机写入。日志和隔离配置在 `work/runs/20261024T053941Z-native-center/`，到期日 2026-11-07，到期仅作为清理候选。
