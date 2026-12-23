# Studio 扩展测试说明

2026-10-28 更新：ANC 循环、双击与长按已移入“手势与按键”；增加初始值手动恢复、完整快照校验和长按参考编码说明，长按通话字段改为只读。下文保留首轮实现记录，当前行为以 [Studio 手势完善](STUDIO-GESTURES-2026-10-28.md) 为准。

## 使用方式

进入 FreeBuds Studio 主设备页的“扩展功能测试”，逐项点击“读取”。只有当前设备响应和选项校验通过后才出现可操作设置。选择后直接应用；回读一致只确认数值保存，触控位置、听感、通话与摘戴效果由用户验收。未知手势码显示“设备动作 N（待测试）”，不自行赋予含义。失败显示原始原因，重新读取后才可再次选择。测试区不自动批量扫描，不持续轮询，不在启动时写设置。

| 测试项 | 读 / 写命令 | 校验与边界 |
| --- | --- | --- |
| 双击 | 0120 / 011F | 通道 1 / 2 取设备 tag 3 枚举；通话 tag 4 只接受 0 / 255 |
| 三击 | 0126 / 0125 | 同上；超时不等于固件明确不支持 |
| 长按 | 2B17 / 2B16 | 需要设备动作枚举；通道含义待测试，不套用左右耳名称 |
| ANC 键 / 长按循环 | 2B19 / 2B18 | 共享分离式协议 1 / 2 / 3 / 4；真实按键归属待测试 |
| 滑动音量 | 2B1F / 2B1E | 两通道原值相同且为 0 / 255，才允许统一写入；回读也需一致 |
| 低延迟 | 2B6C / 2B6C | 读 tag 2，写 tag 1，只接受 0 / 1 |
| 音质偏好 | 2BA3 / 2BA2 | 读 tag 2，写 tag 1，只接受 0 / 1；不承诺 Windows 音频编解码实际改变 |
| 提示语言 | 0C02 / 不写入 | 展示语言列表与原始字段；共享上游没有可靠的当前语言回读 |

所有请求经过 BTFM0001 与非空固件身份校验，并使用现有进程内协调及跨进程互斥。写前重新读取目标功能并比较界面原值；同值不发送；仅发送一次，新会话回读目标并核对其他通道未改变。缺值、未知值、未报告选项和不一致状态拒写。发送或回读失败均不报告成功，不自动重发或回滚。

## 上游覆盖核对

- [OpenFreebuds Studio 专用配置](https://github.com/melianmiko/OpenFreebuds/blob/0b4f14c0b500d491f0fb4ea38f2984ec334e3649/openfreebuds/driver/huawei/driver/per_model/buds_studio.py)：身份、单电量、ANC 档位 / 智慧动态 / 人声增强、自动暂停和三个 EQ 预设，已有实现覆盖。
- [共享手势处理器](https://github.com/melianmiko/OpenFreebuds/tree/0b4f14c0b500d491f0fb4ea38f2984ec334e3649/openfreebuds/driver/huawei/handler)与 [命令常量](https://github.com/melianmiko/OpenFreebuds/blob/0b4f14c0b500d491f0fb4ea38f2984ec334e3649/openfreebuds/driver/huawei/constants/spp_commands.py)：此次八个测试入口的协议事实来源；没有复制实现或引入运行依赖。
- [fxxkHilife 能力表](https://github.com/ct-yx/fxxkHilife/blob/master/app/src/main/java/com/freebuds/controller/protocol/DeviceCapability.kt)：2026-10-27 在线核对，Studio 仍登记基础能力；电源键功能属于 FreeLace Pro，不能当成 Studio 已支持的证据。
- [HuaweiPods](https://github.com/Nshpiter/HuaweiPods/blob/main/app/src/main/java/moe/chenxy/huaweipods/pods/DeviceCapabilities.kt)与 [HuaweiPods-ColorOS](https://github.com/Artifical0/HuaweiPods-ColorOS/blob/main/app/src/main/java/moe/chenxy/huaweipods/pods/DeviceCapabilities.kt)：2026-10-27 在线核对，无 Studio 独立路由。其 FreeClip 2 空间音频、头动等专属协议不移植成 Studio 功能。
- 现有多设备连接、断开、优先、自动连接、取消配对已覆盖独立读取证据与共享双连接协议，继续保留。

本次没有找到可用于 Studio 自动关机、自定义 EQ、固件升级或重置的可靠型号协议，因此删除相关空占位，不构造虚假开关。上游其它耳机专用能力不等同于 Studio 能力。

## 验证范围

Rust 模拟传输覆盖命令形状、通道保留、设备枚举约束、过时原值、滑动非对称状态、同值不写、一次发送、新会话回读及失败不重发。Node 回归覆盖无占位、八个显式读取入口、未读取 / 断连 / 忙碌禁用、局部失效和设备文本转义。浏览器测试中的旧占位断言已更新，但本次遵守项目约定，未执行桌面或浏览器 UI 自动化，未发送耳机设置写入、测试通知或修改自启偏好。

工作记录：`work/runs/20261027T045839Z-studio-capabilities/`，14 天后成为清理候选；回退文件和仍需的验收证据按 manifest 保留，不自动删除。
