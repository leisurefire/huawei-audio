# 本地诊断日志

2026-10-26 新增。关于耳畔 → 本地诊断日志：开启/关闭、刷新状态、打开日志目录。默认关闭，选择在重启后保留。启用日志不会主动连接耳机，也不会发送测试通知或改变设备设置。

- 目录：`%LOCALAPPDATA%\dev.leisure.huawei-audio\diagnostics`，以关于页显示的实际路径为准。
- 文件：`diagnostics-0.jsonl`（最新）、`diagnostics-1.jsonl`、`diagnostics-2.jsonl`。每个最多 1 MiB，总计最多 3 MiB，写满轮转；关闭后保留已有文件。`enabled` 文件只保存开关状态。
- 内容：时间、运行标识/PID/线程、应用版本及构建标识、Windows 构建号、设备目录中的机型、系统连接状态、RFCOMM 会话编号/通道/连接阶段/耗时/WSA 错误码、命令编号与长度、请求结果。FreeClip 2 扩展功能仅记录已知控件与数值枚举，便于比较读取/目标/回读。
- 不记录：蓝牙地址、用户设备名称、序列号、原始请求/响应报文、音频、个人路径。错误按类别和数字错误码记录，不序列化任意错误文本。
- 本功能无上传、遥测或远程日志接口。用户如需分享，可自行选择 JSONL 文件。原有显式 CLI 诊断是独立机制，不受这个界面开关控制，也不会因这个功能被自动运行。
- 写入、轮转或配置保存失败会显示在关于页。磁盘写入失败不阻断蓝牙操作；存储异常消除后重新开启日志可重置错误状态。普通日志写入使用同一互斥锁；成功关闭后不再写记录。

## 排查 WSA 10048

此码是 `WSAEADDRINUSE`。微软的 Bluetooth connect 文档解释为请求的端口/通道正在使用，不能仅凭此码断言耳机拒绝连接或判定具体占用者。界面已改为“蓝牙控制通道被占用”。

让复现者先开启日志，再重现错误并记下时间，然后关闭日志，使用“打开日志目录”取出上述文件。重点看同一 run/session 的 `rfcomm_connect_start`、`rfcomm_connect_result`（stage、wsa、耗时）、`rfcomm_closed` 以及 `control_operation_busy`。失败可能在查询身份之前发生，此时没有硬件功能测试结果。

来源：[Microsoft Bluetooth and connect](https://learn.microsoft.com/en-us/windows/win32/bluetooth/bluetooth-and-connect)。机械测试覆盖默认关闭、重启恢复、关闭停止写入、轮转上限/JSON 完整性、存储异常与敏感错误脱敏。视觉交互和其他用户的硬件复现需另行验收。
