# FreeBuds Studio 能力状态

更新：2026-10-22。本页取代 2026-10-21 的能力限制描述；旧实施记录保留历史验收边界。

## 已实现

- 连接后自动读取一次电量、声音模式、自动暂停、EQ、双设备开关、设备列表及已响应的手势字段；保留手动刷新。首次失败不会自动循环重试，断开重连后重新读取。
- Studio 模式、级别、自动暂停、EQ 和双设备开关选择后直接应用，无逐次确认弹窗。
- 多设备列表支持连接、断开、设为优先、取消优先、自动连接开关和确认后取消配对；只对最新有效记录操作。取消优先允许没有手动优先设备；取消配对和清除优先都以完整回读确认，缺项不宣称成功，见 [设备管理说明](UI-DEVICE-MANAGER.md)。
- 关闭主窗口直接隐藏到任务栏通知区；托盘菜单可以打开设备页、控制中心或直接退出。重新打开会恢复最小化窗口。偏好设置仍有明确退出入口。
- 双击和长按仅展示原始状态，不把 FreeClip 的左右耳语义套到头戴式 Studio。

## 本机只读结果

设备型号 BTFM0001，固件 1.0.0.162，电量 100%。本次没有发送设置写入，ANC 始终 mode=1 / level=3，自动暂停始终 1。用户说明降噪已自行验证有效，并要求不再调整。

| 能力 | 本机读取 | 当前实现与验收边界 |
|---|---|---|
| 身份/电量 0107/0108 | 成功 | 单一耳机电量，不假造左右耳/充电盒 |
| ANC 2B2A | mode=1, level=3 | 用户已验证；本轮未写入 |
| 自动暂停 2B11 | 1 | 单次写入与回读已实现；实际摘戴行为由用户验收 |
| EQ 2B4A | tag1=1, tag2=1 | 当前预设可回读；1/2/3 为 Studio 上游预设，非设备枚举；2B49 切换待用户验收 |
| 双连接 2B2F | tag1=1 | 2B2E 开关待用户验收 |
| 多设备列表 2B31 | 完整返回 7 条 | 含连接、优先、自动连接字段；2B32/2B33 写入待用户验收 |
| 双击 0120 | tag1=1, tag2=1, tag3=[0,1,3,4,255] | 只读；触控位置、动作映射及写入未验收 |
| 长按 2B17 | tag1=0, tag2=0, tag3=[0..10] | 只读；不推断按键或 ANC 循环语义 |
| 三击 0126、滑动 2B1F | 查询超时 | 不在日常自动读取中探测；超时不等于固件明确不支持 |
| 佩戴事件 | 此前静置观察为空 | 不从自动暂停开关或空事件推断佩戴 |

只读原始证据仅保存在本机工作记录中，设备地址和个人设备名不提交仓库。

## 写入规则

身份须为 BTFM0001，固件字段非空。Studio 使用独立身份入口，只复用本项目已有的多设备帧格式、列表解析和有效状态检查。整个操作受跨进程互斥保护。

原值未知、原值变化、非法选项均拒写；同值不发送。每次最多发送一次，并通过新会话重新读取。发送失败、回读失败或不匹配均显示结果未知，不自动重发或回滚。多设备操作可能断开控制链路；此时需刷新状态，不能根据发送成功宣称设备切换成功。

2026-10-22 单项调节优化：`set_studio` 仅查询目标字段（模式/级别共用 ANC 状态），先校验当前值，写入一次，再用新会话回读该字段。返回 `SettingUpdate { key, value, anc }` 局部结果，不再调用完整 `probe`。一次变更从约 9 个会话缩减为 2 个；同值只读原值后返回。设备列表、手势、电量等不在写后回读链路中，避免缺失设备槽位的等待拖慢普通设置。前端合并结果，保留最新电量、设备记录和其他控制；单项失败仅禁用对应控制，不清空整页。设备列表仍由独立刷新更新。

此优化通过模拟传输的精确命令序列、无重发/失配验证和浏览器局部更新回归；没有为测速修改本机耳机设置，实际交互耗时由用户验收。

`--studio-explore <本地JSON路径>` 是显式只读诊断，只允许固定的已知读取命令；没有任意命令输入入口，预览模式禁止执行。普通启动不运行该诊断。

## 参考与判断

- [OpenFreebuds Studio profile](https://github.com/melianmiko/OpenFreebuds/blob/59b77e334f438fb670ba8873e6e721bfabdb7238/openfreebuds/driver/huawei/driver/per_model/buds_studio.py)：基础能力与三种 EQ 预设；上游 wo_read=True 的保守设置不等同于这副实机无法读取。此次本机 2B4A 已返回当前预设。
- [OpenFreebuds shared dual-connect protocol](https://github.com/melianmiko/OpenFreebuds/tree/59b77e334f438fb670ba8873e6e721bfabdb7238/openfreebuds/driver/huawei/handler/dual_connect)：2B2F/2B2E/2B31/2B32/2B33。
- [fxxkHilife capability table](https://github.com/ct-yx/fxxkHilife/blob/b13f7d7666faa361d4e50c84be5a8c4f99914010/app/src/main/java/com/freebuds/controller/protocol/DeviceCapability.kt)：Studio 未登记多设备；其开发日志中电源键的型号说明与实际能力表不一致，未据此开放 Studio 电源键写入。
- [Huawei dual-connect support](https://consumer.huawei.com/uk/support/content/en-gb15761730/)：包括 FreeBuds Studio，证明产品功能存在，不提供私有协议字节依据。
- [TWS-Pods-PC](https://github.com/Zhaoyi-ya/TWS-Pods-PC/blob/main/huawei/PROTOCOL.md) 与 [FreeBuddies](https://github.com/IAL32/freebuddies/blob/main/app/README.md) 针对其他型号，不将其动作编码直接套用于 Studio。

仅参考协议事实，独立实现 Rust 适配器；没有复制上游实现或新增运行依赖。

## 验收交接

用户要求自行完成实机验收。停止窗口操作及耳机实验后，仅执行编译、单元测试和浏览器模拟测试。新增 EQ、多设备写入、自动暂停效果、关闭/恢复及最终标题栏实际输入，均不得标成已实机通过。
