# 设备管理与界面更新

2026-10-22。依据用户提供的智慧音频设备卡片、设备详情底部弹窗与 HarmonyOS 下拉菜单截图，采用横向卡片、统一的线性设备图标、圆角浮层和选项分隔线。设备类型仅由名称辅助展示，不影响协议能力判断；无法辨认时使用通用设备图标。

## 状态与交互

- 读取成功的设备列表按耳机保存（Studio 的缺项枚举另行标记），重新启动或读取失败时保留“上次记录”。历史记录不宣称当前连接状态，不允许写入。成功读取空列表会覆盖旧记录。
- 常规调节直接应用。只有取消配对需要破坏性操作确认；发送一次后读取完整列表，完整列表中目标地址不存在才视为确认成功。Studio 缺项枚举仍更新实际返回的设备，但标记“取消配对结果待确认”；不重发写入。回读失败后自动做一次只读连接刷新。
- 设置页提供设备通知开关、通知状态、Windows 设置和显式静音测试，并保留退出系统。关闭主窗口继续隐藏到任务栏通知区。
- 渲染先在未挂载节点准备视图，再对现有 DOM 做有键值的差异更新。保留页面、图片、下拉框、横向列表与焦点；已打开菜单仅在控件失效或离开页面时关闭。

## 协议来源

### 取消手动优先（2026-10-22）

FreeClip 与 Studio 的已优先设备现在显示可用的“取消优先”。取消后不自动指定另一台设备，允许所有设备的手动优先标记为 0，由耳机自动选择；“自动连接”开关独立保留。未知能力、未知连接状态和历史记录仍不能写入。切换前后保留操作按钮焦点。

清除优先使用 `2B32 / tag 1 / 00 00 00 00 00 00`，依据固定版本 [OpenFreebuds 优先开关](https://github.com/melianmiko/OpenFreebuds/blob/59b77e334f438fb670ba8873e6e721bfabdb7238/openfreebuds_qt/app/module/dual_connect.py)及 [命令处理](https://github.com/melianmiko/OpenFreebuds/blob/59b77e334f438fb670ba8873e6e721bfabdb7238/openfreebuds/driver/huawei/handler/dual_connect/handler.py)，独立实现。发送前读取最新目标；若目标已不是优先设备，不额外清除别人的新优先设置。发送后要求完整回读且所有设备明确报告 preferred=0；缺项、未知字段或仍有优先设备都不宣称自动优先生效，不自动重发写入。

协议单测覆盖零地址帧、未知能力拒绝、全部标记回读及缺项确认边界；浏览器模拟覆盖 FreeClip / Studio 设为优先再取消、焦点保持、自动连接不变，以及缺项后仅一次只读恢复。未对真实耳机执行该写入。

取消配对的命令与 tag 来自 [OpenFreebuds 固定版本常量](https://github.com/melianmiko/OpenFreebuds/blob/59b77e334f438fb670ba8873e6e721bfabdb7238/openfreebuds/driver/huawei/handler/dual_connect/constants.py)及同目录 handler.py；独立实现，不复制上游控制代码。

配色身份参考 [HuaweiPods-ColorOS 的 0107 身份解析](https://github.com/Artifical0/HuaweiPods-ColorOS/blob/5a72ab50479207c0ff8b087d460f5cdd9c4d36d7/app/src/main/java/moe/chenxy/huaweipods/pods/HuaweiDeviceInfoIdentity.kt)：tag 10 完整型号后缀、tag 2 型号码、tag 15 型号前缀、tag 25 配色码必须相互匹配；通用代号 00000A 不作为精确身份。型号前缀 BTFM0001 本身不足以确定配色。

当前设备页和控制中心使用本地官方图片清单，不因显示配色访问网络。以下远端配色查询仅保留为显式诊断能力。配色名称来自 [同项目记录的官方资源协议](https://github.com/Artifical0/HuaweiPods-ColorOS/blob/5a72ab50479207c0ff8b087d460f5cdd9c4d36d7/app/src/main/java/moe/chenxy/huaweipods/smartaudio/OfficialSmartAudioResource.kt)，固定请求 `https://smarthome-drcn.dbankcdn.cn/device/guide/AAM001/{modelId}/{modelId}.json`，校验型号、营销名称和精确配色条目，不使用默认色。只查询公开型号代码，不上传 MAC、序列号或个人设备名。使用系统 WinHTTP、有界读取、超时和禁止重定向，不增装网络客户端依赖。

所有有可靠资源的型号按精确产品与配色 ID 使用本地官方产品图。未读取、未知身份或识别失败时显示该型号最小有效配色编号并标记“默认”；缺少可靠编号时标记“产品示意”。图片失败先回退同型号默认图，再回退原创 SVG；不借用其他型号或模糊颜色名称选图。耳机列表与设备卡片均将已连接项优先展示，同组保持原顺序；历史记录沿用上次状态排序，仍标注状态待刷新。本机 Studio 1.0.0.162 已实测返回 BTFM0001-00003B、单字节型号码 3B 和配色码 02；对这个已核实型号兼容单字节格式。00003B 的 02 黑色、0D 金色已依据官方资源配置（2024101801）内置，避免 WinHTTP 请求超时影响识别。

## 验证边界

自动测试覆盖完整列表删除确认、失败保留记录、刷新恢复、缓存重载、未知配色回退、协议帧、菜单键盘操作，以及连续五次电量更新时页面/产品图/菜单节点身份保持。浏览器模拟可验证写入界面流程，不能证明真实配对删除。本机已只读验证配色身份、双设备开关和六条实际返回记录。此前设备管理阶段未发送耳机写入、未调降噪；本轮产品图与通知原生验收记录单独见 NOTIFICATION-ACCEPTANCE.md 和交付清单。

## 2026-10-22 实机缺项枚举修复

删除后的耳机两次返回 count=7、index=4/6/5/3/2/0，缺 index=1。此前代码要求实收条数严格等于 count，等待五秒后把六条有效记录一并丢弃。不能根据该现象断言 count 的所有固件语义。

Studio 现在区分完整枚举、正常空闲截止时的缺项枚举和传输/协议错误。缺项时保留有效行并提示；CRC、截断、重复地址/索引冲突、条数变动仍拒绝。没有任何列表响应不等于空列表，只有显式 count=0 才是完整空列表。取消配对后的缺项不能证明目标已删除，界面保留待确认提示，不自动补发操作。

设备管理自动局部刷新，仅调用 0107、2B2F、2B31；可见主窗口每 30 秒局部刷新，打开菜单/弹窗或其他操作进行时跳过。列表读取失败不影响双设备开关的独立结果。现有设置继续沿用原写入与回读逻辑，不修改降噪协议。

只读诊断入口：--diagnose-color <file>、--diagnose-connections <file>。诊断记录白名单身份字段或匿名连接状态，不记录 MAC、设备名或序列号。配色远端单独记录到 remoteLookup，本次 WinHTTP 12002（请求超时），正常 Studio 显示走已核实的内置映射。

官方配色配置：https://smarthome-drcn.dbankcdn.cn/device/guide/AAM001/00003B/00003B.json 。相关上游枚举兼容参考：https://github.com/melianmiko/OpenFreebuds/blob/59b77e334f438fb670ba8873e6e721bfabdb7238/openfreebuds/driver/huawei/handler/dual_connect/handler.py 。
