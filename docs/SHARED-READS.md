# 共享读取与连接通知（2026-10-23）

## 已修复的竞争

主窗口与控制中心原来各自发起读取，共用的 `try_lock` 在竞争时立即报错；前端又把自动读取和用户修改共用一个 busy 状态，并在失败时丢弃已知数据，造成“设备操作正在进行”和整页不可用。

现在 Rust 端维护进程内共享读取池：同一设备、同一读取项共享结果与正在执行的请求，自动读取最短间隔 **15 秒**。正常完整更新仍为 **60 秒**，Studio 连接列表为 **30 秒**，只由获得焦点的窗口发起；本地事件邮箱读取不发送蓝牙查询。缓存只保存在内存，没有新增依赖、常驻蓝牙连接或数据库。

用户修改优先于自动读取。后台工作在完成一条协议查询后检查是否让位；写入与对应字段回读不会被取消，也不自动重发写入。等待队列有 30 秒上限。修改使对应设备的设置缓存失效，断连使设置快照失效；电量缓存独立保留，避免普通设置修改和短暂重连绕过电量限频。

前端把后台读取和修改状态分开。自动刷新不禁用所有设置，临时竞争不清空电量和已知设置。首次读取被让位时延迟恢复；Studio 迟到的自动读取不能覆盖刚刚完成的修改。真实列表读取失败保留上次记录，但删除配对等操作等待列表重新确认。

## 连接、电量、通知

顺序为：Windows 连接事件 → 共享电量查询 → 提交通知。通知启用时每次首次连接或重连各处理一次，不为重复枚举发送提醒。

- 电量接口只读取身份与电量，不全量探测音效、手势等设置。后续页面读取复用同一个电量缓存；多次连接通知与两个窗口不会各自重复查电量。
- **同一设备 15 秒内复用电量查询结果，包括短暂断连重连。** 真实失败也有冷却；排队被让位不当作设备失败。设置的必要安全回读不受这个后台读取间隔限制。
- 通知等待电量最多 12 秒；失败或超时仍提示连接，未知百分比不显示。超时不重复发送提醒；原生已开始的只读操作按自身边界结束，不强行中断协议帧。
- 等待期间设备断开，或新的连接代次替代旧代次，旧通知丢弃。关闭连接提醒时不为通知查询电量。
- 使用现有的本地华为设备 PNG 图片；显示 `🔋 耳机 88%` 或 `🔋 左耳 80% · 右耳 78% · 充电盒 65%`。未知槽位省略，真实 0% 保留。断开通知不显示旧电量。

15 秒是程序的请求间隔，不代表实测省电比例；本轮没有测量耳机功耗。

## 开仓事件与动画核查

核查的公开实现未给出可直接用于本项目的、已确认的华为独立开盖事件：

- [OpenFreebuds 电量处理](https://github.com/melianmiko/OpenFreebuds/blob/59b77e334f438fb670ba8873e6e721bfabdb7238/openfreebuds/driver/huawei/handler/battery.py) 和[命令定义](https://github.com/melianmiko/OpenFreebuds/blob/59b77e334f438fb670ba8873e6e721bfabdb7238/openfreebuds/driver/huawei/constants/spp_commands.py)：`01/08` 是查询，`01/27` 是电量变化通知，不能把电量变化解释成开盖。
- [协议作者对电量字段的说明](https://mmk.pw/en/posts/freebuds-4i-proto/)：tag 2 为左右耳/盒电量，tag 3 为充电状态。充电状态、佩戴状态也不能直接替代仓盖状态。
- [HuaweiPods ColorOS 的解析器](https://github.com/Artifical0/HuaweiPods-ColorOS/blob/83074d7ef0a988ba01c3b13a697ff5cc31ca9bf5/app/src/main/java/moe/chenxy/huaweipods/pods/HuaweiRfcommResponseParser.kt) 与[系统弹窗桥](https://github.com/Artifical0/HuaweiPods-ColorOS/blob/83074d7ef0a988ba01c3b13a697ff5cc31ca9bf5/app/src/main/java/moe/chenxy/huaweipods/hook/ColorOsAccessoryPopupBridge.kt)：已有 Android 连接、电量及系统卡片接入，但这些本身不证明 Windows 上可识别每一次开盖。

因此本版支持“开仓导致重新连接”的连接通知；**保持连接时单独开仓通知尚未实现**。没有为猜测开盖添加持续扫描或主动高频查询。将来需先确认对应机型的广播/事件字段、身份匹配和去重边界。

检索了 HuaweiPods、HuaweiPods ColorOS、[AirPodsDesktop](https://github.com/SpriteOvO/AirPodsDesktop) 和 [WinPods](https://github.com/changcheng967/WinPods)。未找到能直接采用且对应华为机型的开仓动画素材。按用户要求保留静态华为产品图，不引入 Apple 产品动画、Qt/.NET 动画运行时或其他动画依赖。未下载第三方动画包。

## 验证范围

自动测试覆盖两个请求合并、15 秒间隔、失败冷却、快速重连、电量与设置缓存分别失效、用户操作优先、后台读期间操作可用、迟到结果隔离，以及电量先于通知/超时回退/旧连接通知取消。完整测试数量与安装包哈希记录在本批次 deliverables 的 manifest 中。

没有控制桌面、安装或运行图形程序、切换蓝牙、发送真实系统通知或修改真实耳机。实际连接通知显示和真实耳机操作仍由用户验收。
