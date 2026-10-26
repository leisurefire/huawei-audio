# FreeClip 2 扩展功能测试

2026-10-26。仅标准版 `BTFT0027 / 000167`，已有精确产品身份检查继续生效。典藏版及其他机型未开放这些新增项。初版按待实机验证发布，现根据下述用户反馈将标准版标为“已通过用户实机验收”。

## 用户实机验收反馈（2026-10-26）

项目用户转述测试者反馈：**FreeClip 2 的功能基本都正常，颜色识别也正常**，并明确同意作为验收过的机型展示。因此产品库和设备页显示“已通过用户实机验收”，同时注明基本功能与颜色识别正常；扩展功能入口不再统一标为待实机验证。

本条为用户反馈验收。未提供具体固件、Windows/蓝牙驱动版本、逐功能操作与回读记录，因此不扩写成所有功能、所有固件或典藏版全面验证通过；原有身份、有效状态与写后回读约束保持生效。下方逐项表保留供进一步验证使用，不据概括反馈填造结果。

测试者还反馈，华为电脑管家同时运行会占用控制通道并出现 WSA 10048。遇到该冲突先退出电脑管家，稍候重试；仍失败再排查其他占用或重连系统蓝牙。详情见 [本地诊断说明](LOCAL-DIAGNOSTICS.md#排查-wsa-10048)。

## 本次新增

| 设置 | 已核对协议 | 可选值 |
| --- | --- | --- |
| 空间音频模式 | `2BB4`，tag1=`18`，tag2 | 0 关闭、1 头部跟踪、2 固定 |
| 空间音频场景 | 同上，tag3 | 0 默认、1 有声剧场、2 影院、3 音乐厅 |
| 头动控制开关 | `2BB4`，tag1=`0B`，tag2 | 0 关闭、1 开启 |
| 点头动作 | 同上，tag3 | 0 无操作、1 接听、2 拒接 |
| 摇头动作 | 同上，tag4 | 同上 |
| 嘈杂环境音量提升 | 查询 `2B88/tag1`，写入 `2B87/tag1` | 0 关闭、1 开启 |

在设备页“扩展功能”中，分别点击“读取空间音频”“读取头动控制”“读取嘈杂环境音量提升”。这些读取不加入自动轮询，不随普通电量读取执行。重复读取遵循现有 15 秒合并/冷却。

只有完整、已知状态且产品身份通过检查时才能调整。每次修改先读取当前状态，拒绝过时 UI 原值；只写一次，重新连接并确认同一型号/固件/产品身份，再回读目标。ACK、其他 `2BB4` 子功能回包、未知枚举或残缺状态不能作为成功。失败不自动重发或回滚。回读值一致只证明状态值，不证明听感、电话接听或环境音量行为。

## 建议给测试用户的步骤

1. 安装此测试包，打开关于页并开启本地诊断日志。记下 Windows 版本、耳机固件和操作时间。
2. 先确认身份、电量和基础功能能够读取。如果仍出现 WSA 10048，先记录连接失败；不要把后续功能记为“不支持”。
3. 分别读取三个测试功能组；每次只改一个设置，记下原值、目标、显示的回读结果及实际效果。未知状态或禁用控件保留现场，不反复点击。
4. 空间音频分别体验固定/头部跟踪及不同场景。头动控制需有实际来电才能验证点头/摇头行为。嘈杂环境音量提升需在合适环境比较实际效果。按需由测试用户手动恢复原设置。
5. 关闭本地日志，通过关于页打开日志目录，自行分享需要的 JSONL 文件及下面的记录。应用不会自动上传。

| 测试项 | 原值→目标 | 读取/回读结果 | 实际效果 | 时间/备注 |
| --- | --- | --- | --- | --- |
| 控制通道连接 | — | | | |
| 空间音频模式 | | | | |
| 空间音频场景 | | | | |
| 头动控制 | | | | |
| 点头动作 | | | | |
| 摇头动作 | | | | |
| 嘈杂环境音量提升 | | | | |

原有 EQ、摘下自动暂停、双设备、低延迟及双击/三击/滑动也可单独记录，但本次没有更改它们的命令。传统 ANC 不适用于 FreeClip 2；音质偏好效果存在来源分歧，不能宣称已验证。

## 来源与暂缓项

读取时 HuaweiPods 默认分支仍为 `115f080100c07fb51174b3238473c512a2c6d3b8`。主要依据 [HuaweiFreeClip2Controller.kt](https://github.com/Nshpiter/HuaweiPods/blob/115f080100c07fb51174b3238473c512a2c6d3b8/app/src/main/java/moe/chenxy/huaweipods/pods/HuaweiFreeClip2Controller.kt) 中的查询、状态解释与写入帧。独立实现协议适配，没有复制上游控制实现或引入 Android 运行依赖。单元测试对照该来源的固定十六进制查询/写入样本。

OpenFreebuds 最新提交为 `0b4f14c0b500d491f0fb4ea38f2984ec334e3649`，其父提交就是本项目已引用的 `59b77e33`，新增提交说明为 FreeBuds Pro 4 文档，未发现该更新带来的 FreeClip 2 新能力。

同一 HuaweiPods 控制器还有防掉落提醒、自适应音量和充电盒提示音写入帧；本次未核对到相配的完整查询与状态确认流程，因此暂未加入。账号服务、固件升级、提示音文件传输不在本次范围。

## 三个暂缓项的进一步核查（2026-10-26）

结论：已有项目提供这三个开关及已捕获的写入帧，不能说无人实现；在下面核查的项目中，尚未找到这三个功能全部完成“读取实际状态 → 写入 → 回读校验 → 实机确认”的证据。

| 项目/固定版本 | 实现证据 | 仍缺的确认 |
| --- | --- | --- |
| HuaweiPods `115f0801` | 三个 BooleanFeature 的开启/关闭帧及单测；UI 三个开关；典藏版采集文档记载既有写入 | UI 初始状态使用 SharedPreferences，本地记忆不能代替耳机当前状态；控制器对这三项没有相配的查询/解析/回读链路 |
| HuaweiPods-ColorOS `47bb4e77` | 同样有三个写入开关，当前仓库已迁到 ByteJuno | 同样从本地偏好恢复开关；头动和大音量有独立实际状态查询，但不能据此推定这三项也有 |
| OpenFreebuds `0b4f14c0` | FreeClip 2 配置中存在基础设置处理器 | 自适应音量与掉落提醒仍注释为需要 SPP 研究，未挂载充电盒提示音处理器 |
| fxxkHilife `b13f7d76` | 检查了命令目录及其保留的 OpenFreebuds FreeClip 2 参考配置 | 未发现这三项的完整实现；此结论限于核查范围，不能证明所有项目均未完成 |

可继续研究已有写入协议，但不能凭相似命令编号猜查询帧，也不能把“命令发送完成”显示为“设备状态已确认”。如果后续取得实际回包或官方查询实现，可以补齐后再开放；本测试包没有这些三个设置入口。

来源：

- [HuaweiPods UI 开关及本地偏好](https://github.com/Nshpiter/HuaweiPods/blob/115f080100c07fb51174b3238473c512a2c6d3b8/app/src/main/java/moe/chenxy/huaweipods/ui/components/FreeClip2Controls.kt)
- [HuaweiPods 固定帧测试](https://github.com/Nshpiter/HuaweiPods/blob/115f080100c07fb51174b3238473c512a2c6d3b8/app/src/test/java/moe/chenxy/huaweipods/pods/HuaweiFreeClip2ControllerTest.kt)
- [典藏版采集及验证边界](https://github.com/Nshpiter/HuaweiPods/blob/115f080100c07fb51174b3238473c512a2c6d3b8/docs/FREECLIP2_COLLECTOR_ADAPTATION.md)
- [ColorOS 控制器](https://github.com/ByteJuno/HuaweiPods-ColorOS/blob/47bb4e779c8e67fe68cb4656517ee67658038bbe/app/src/main/java/moe/chenxy/huaweipods/pods/HuaweiFreeClip2Controller.kt) / [UI 状态来源](https://github.com/ByteJuno/HuaweiPods-ColorOS/blob/47bb4e779c8e67fe68cb4656517ee67658038bbe/app/src/main/java/moe/chenxy/huaweipods/ui/components/FreeClip2Controls.kt)
- [OpenFreebuds FreeClip 2 配置](https://github.com/melianmiko/OpenFreebuds/blob/0b4f14c0b500d491f0fb4ea38f2984ec334e3649/openfreebuds/driver/huawei/driver/per_model/free_clip_2.py)
- [fxxkHilife 命令目录](https://github.com/ct-yx/fxxkHilife/blob/b13f7d7666faa361d4e50c84be5a8c4f99914010/app/src/main/java/com/freebuds/controller/adapter/huawei/protocol/HuaweiCommandCatalog.kt)
