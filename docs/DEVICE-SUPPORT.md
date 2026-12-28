# 设备支持与协议证据

核对日期：2026-10-22。目标是覆盖已核对蓝牙仓库登记的设备，并逐项实现有明确协议依据的日常控制。型号出现在目录中、上游写了“支持”、本项目单元测试通过、真实设备操作成功，是四种不同证据，不能相互替代。

本项目的型号目录是 [`src/device-profiles.json`](../src/device-profiles.json)。本文件记录该目录的来源、不同型号的协议差异和验证边界。目录中的 `features` 表示可以尝试读取的能力；可写选项还必须通过后端的身份、型号能力、当前设备回复和回读校验。不会按名称相似、系列编号或某个通用 ACK 自动开放全部功能。

## 仓库选择

| 来源 | 本次固定版本 | 能补充的证据 | 不宜直接沿用的假设 |
| --- | --- | --- | --- |
| [OpenFreebuds][of] | `59b77e334f438fb670ba8873e6e721bfabdb7238` | Windows/RFCOMM 基础、旧型号、手势、ANC、EQ、语言、双设备协议 | Pro 3 配置仍有未实测注释；FreeClip 和 Pro 4 复用 Pro 3 驱动，不表示能力完全相同 |
| [HuaweiPods][hp] | `115f080100c07fb51174b3238473c512a2c6d3b8` | README 1.9.1 登记 19 个产品；增加 4E、5、6、7、7i、FreeArc、眼镜和 FreeClip 2 典藏版；有逐型号采集说明 | Android/HyperOS 系统集成不能照搬到 Windows；部分开关仅确认写出，部分档位仍推断 |
| [HuaweiPods-ColorOS][co] | `5a72ab50479207c0ff8b087d460f5cdd9c4d36d7` | 第一代 FreeClip 控制、协议身份和官方资源身份校验 | 与 HuaweiPods 共享大量实现，不能把同一来源的两份代码当作两次独立实测 |
| [fxxkHilife][hl] | `b13f7d7666faa361d4e50c84be5a8c4f99914010` | FreeBuds 6i 的实际 Android 验证记录、连接与状态契约 | 7i 明确是临时保守配置；其他型号主要是能力表，不能扩大为整机实测 |
| [FreeBuddies][fb] | `f5bbdeff2a0bb0789731a5a616479f8d3f3cb3d4` | Pro 4（上游称 FreeBuds 4 Pro，型号 T0022/T0022C）的抓包、ANC/EQ/佩戴/手势协议 | 文档中低时延与音质的命令命名和另外来源冲突；语音语言写入被记录为设备忽略 |
| [Gadgetbridge 官方设备文档][gb] | 2026-10-22 在线核对 | FreeArc、5i、6、Pro、Pro 3、FreeClip 2 的补充记录 | Huawei 机型范围没有超过上述合并目录；FreeClip 2 仍为部分支持，音质切换实际效果不明确 |

因此使用 OpenFreebuds 保留旧型号覆盖，以 HuaweiPods 的逐型号证据补齐新型号，而不是用较新的仓库整体替换基础实现。以上项目均作为协议事实来源，不是本项目的运行依赖。

## 三类设备的证据和限制

2026-12-28 复核。这里将“荣耀第三方”限定为荣耀亲选合作品牌的耳机。按 Windows 报告的完整蓝牙名称选择读取路径，忽略大小写与首尾空白。同一列表可以容纳三类设备，按设备地址保存状态，共享控制通道串行访问。未进行三类设备同时连接的真机测试。

| 类别 | 已接入范围 | 验证边界 |
| --- | --- | --- |
| 华为本家 | 27 组配置、28 个名称，含专用 FreeClip、Studio 及按型号选择的扩展协议 | 标准版 FreeClip 2 有[用户验收记录](FREECLIP2-TRIAL.md)，Studio 有[既有读取记录](STUDIO.md)。其他型号逐项看下表，不能推定全系可写。 |
| 荣耀本家 | HONOR Earbuds 2、2 SE、2 Lite 共用 4i 的通道 16，先读身份，再尝试电量、降噪、佩戴与手势等字段 | [OpenFreebuds #56](https://github.com/melianmiko/OpenFreebuds/issues/56) 有 2 SE 手动选择 4i 的使用反馈。[上游设备表](https://github.com/melianmiko/OpenFreebuds/blob/main/README_zh-CN.md) 合列三个名称。耳畔缺少可核实的精确产品码，保持只读。未收录 Earbuds 3 Pro 等其他型号。 |
| 荣耀亲选 | 原目录缺失。本次新增 HONOR CHOICE Earbuds X5 和 HONOR CHOICE Earbuds X5 Pro 独立只读入口 | [X5 社区工具](https://github.com/Nezerkill/honor-earbuds) 将 X5 标为实测，[X5 Pro 的 Windows 工具](https://github.com/TeskiOke/HonorEarbuds/blob/main/HonorEarbudsManager/spp_monitor.py) 通过 SPP 访问。耳畔仅经过合成协议帧和界面数据测试。荣耀本家 X5、X5e 与其他亲选型号均不推断匹配。 |

[荣耀音频目录](https://www.honor.com/cn/audio/)与[荣耀亲选目录](https://www.honor.com/cn/honor-choice/)用于区分产品线。协议路由参考 [X5 实现](https://github.com/Nezerkill/honor-earbuds/blob/main/scripts/honor-earbuds.py)和 [X5 Pro 应答解析](https://github.com/TeskiOke/HonorEarbuds/blob/main/HonorEarbudsApp/lib/services/bluetooth_service.dart)，链接指向 2026-12-28 核对的上游分支，不随软件分发。与已有华为机型共用 5A 帧和校验，独立处理以下差异。

- 通过 Windows SDP 查找标准 SPP。只发送无 TLV 的电量查询 `0108` 和模式查询 `2B2A`。不发送华为 `0107`，不猜测固件、精确身份、降噪档位或配色。
- 接受 `0108` 或 `0127` 中恰好 3 字节的 tag 2，按左、右、盒解析。Pro 取低 7 位。0 和超过 100 的数值保守显示为未知。tag 3 仅解析已核对的三项充电标志，Pro 额外接受 2。模式取 tag 1 末字节，仅显示关闭、降噪、透传。失败时保留已读电量。
- 荣耀两组均未取得本项目实机反馈。未对耳机写入，未实现亲选 EQ 或切换模式。新型号请先核对完整广播名、SPP 服务、固件和可复现的只读应答。

## 型号与能力矩阵

目录目前有 29 个配置、33 个名称入口；配置数量不等于独立产品数量。荣耀本家的三个名称与 FreeBuds 4i 共用配置；`FreeBuds 3` 是另一个名称入口。Eyewear 与上游内部 eyewear3 保留各自名称入口；000139 官方名称为 HUAWEI Eyewear（EVI-CG010），并非新版第三代。FreeClip 2 典藏版保留独立产品记录。

以下“能力依据”是固定上游中的协议范围，不等于本项目已开放其中所有写入。除荣耀亲选两款之外，各型号尝试读取身份、固件和电量。无精确身份时只读。`—` 表示此目录尚无经过核对的精确资源 ID，不表示设备没有 ID。SPP `SDP` 表示使用标准 SPP 服务 UUID，由 Windows 解析 RFCOMM 通道；目录的 `port:0` 是此路由标记，不是实际通道 0。调用约定依据 [Microsoft SOCKADDR_BTH 文档](https://learn.microsoft.com/windows/win32/api/ws2bth/ns-ws2bth-sockaddr_bth)。

| 本项目配置 | 产品 / 别名 | 精确资源 ID | SPP | 能力依据与主要边界 |
| --- | --- | --- | --- | --- |
| `freeclip` | HUAWEI FreeClip | `00014B`（资源）/ `BTFT0017`（协议前缀） | 1 | EQ、自动暂停、手势、双设备、低时延、音频偏好；没有传统 ANC。保留本项目专用路径 |
| `studio` | HUAWEI FreeBuds Studio | `00003B` / `BTFM0001` | 1 | 单组电池、ANC、EQ、自动暂停；双设备来自本项目已有设备读取证据，不能把 TWS 左右耳手势套入 |
| `buds3` | HUAWEI FreeBuds 3 / FreeBuds 3 | — | 1 | OpenFreebuds：双击、提示语言。HuaweiPods 另有降噪开关与 9 档空间方向协议，不能使用通用 ANC 档位实现 |
| `buds4i` | FreeBuds 4i / HONOR Earbuds 2 / 2 SE / 2 Lite | — | 16 | ANC、自动暂停、双击、分离长按、提示语言；不推导 EQ 或低时延 |
| `choicex5` / `choicex5pro` | HONOR CHOICE Earbuds X5 / X5 Pro | — | SDP | 仅分项电量、充电状态和降噪模式读取，见上节 |
| `buds5i` | FreeBuds 5i | `000145` | 16 | 三态 ANC/四档、EQ、自动暂停、双设备、低时延、音质、双击/三击/长按/滑动、提示语言 |
| `buds6i` | FreeBuds 6i | `000153` | 1 | 三态 ANC/四档、通透人声、EQ、自动暂停、双设备、低时延、音质和手势；双设备自动连接标记不继承通用写入 |
| `budspro` | FreeBuds Pro | — | 1 | ANC/四档/通透人声、双设备、长按、滑动、提示语言；不推导 EQ |
| `budspro2` | FreeBuds Pro 2 | — | 1 | ANC/三档、EQ、自动暂停、双设备、音质、长按/滑动、提示语言；配置无低时延和动态 ANC |
| `budspro3` | FreeBuds Pro 3 | `000149` | 1 | ANC、手势、低时延有 HuaweiPods 补充依据；EQ、自动暂停、双设备等保留 OpenFreebuds 来源的不确定性，EQ 名称不套 Pro 5 |
| `budspro4` | FreeBuds Pro 4 | — | 1 | OpenFreebuds 复用 Pro 3；HuaweiPods 仅承诺 ANC 两态且无状态回读；FreeBuddies 提供 Pro 4 抓包。无精确身份时不写入 |
| `budspro5` | FreeBuds Pro 5 | `00016D` | 1 | 三态 ANC/四档、EQ、自动暂停、低时延、音质、双设备和手势；以 HuaweiPods 新型号编码覆盖旧通用预设 |
| `budsse` | FreeBuds SE | — | 16 | 电量、双击；没有 ANC/EQ 能力依据 |
| `budsse2` | FreeBuds SE 2 | — | 1 | EQ、低时延、双击/三击、长按；长按配置含通话语义，不按左右 ANC 循环处理 |
| `budsse4` | FreeBuds SE 4 ANC | `000169` | 1 | ANC、EQ、低时延、手势；动态 ANC `03` 在 HuaweiPods 中明确仍待实机对照，不能作为已证实可写档位 |
| `freeclip2` | FreeClip 2 | `000167` / `BTFT0027` | 1 | EQ、自动暂停、手势、双设备、低时延；新来源还有空间音频、头动和音量功能。传统 ANC 不支持，音质切换效果有分歧 |
| `lacepro` | FreeLace Pro | — | 16 | ANC、旧事件协议、电源键/长按、提示语言；连接后等待 2 秒来自 OpenFreebuds 防设备卡死约束 |
| `lacepro2` | FreeLace Pro 2 | — | 1 | 总电量、ANC、EQ、双设备、低时延、音质、长按、提示语言；不展示 TWS 盒电量 |
| `buds4e` | FreeBuds 4E | `000135` | SDP | ANC/关闭，仅轻度和均衡；3 种 EQ、自动暂停、双击、长按；滑动音量说明不等于可配置滑动 |
| `buds5` | FreeBuds 5 | `000141` | SDP | ANC/关闭、三档、4 种 EQ、自动暂停、低时延、音质；手势写入尚缺逐型号依据 |
| `buds6` | FreeBuds 6 | `000155` | SDP | ANC/关闭、三档、部分 EQ、自动暂停、低时延；无通透/深度档，默认 EQ 为 `00`，不继承 6i |
| `buds7` | FreeBuds 7 | `000174` | SDP | 三态 ANC/三档、EQ、自动暂停、低时延、音质、双击/三击/滑动；连接自动切换不等于双设备列表管理 |
| `buds7i` | FreeBuds 7i | `000163` | SDP | 三态 ANC/四档、EQ、自动暂停、低时延、音质、双设备、双击/三击/长按/滑动；ANC 与空间模式编码不复用 7 |
| `freearc` | FreeArc | `00015D` | SDP | 5 种 EQ、双击/三击/长按/滑动；无传统 ANC。滑动已有音量/切歌，不推断“关闭”可写 |
| `eyewear` | HUAWEI Eyewear（第一代入口） | — | SDP | 左右镜腿电量；无充电盒，不借用 Eyewear 3 的 `000139` 身份 |
| `eyewear2` | HUAWEI Eyewear 2 | `00014F` | SDP | 左右镜腿电量、双击、滑动、低时延；滑动写入布局与普通耳机不同 |
| `eyewear3` | HUAWEI Eyewear（EVI-CG010）；上游名称入口 HUAWEI Eyewear 3 | `000139` | SDP | 左右镜腿电量和官方配色；内部别名不表示新版第三代 |
| `freeclip2collector` | FreeClip 2 典藏版 | `000173` | SDP | 独立身份、EQ、自动暂停、低时延、双击/三击/滑动；采集支持复用已确认的 Clip 2 控制，双设备项采集跳过，不能额外宣称已证实 |

型号和别名主要依据 [OpenFreebuds 设备目录][of]、[HuaweiPods 能力表][hp-cap]、[HuaweiPods 精确身份映射][hp-route]。新增型号的设备图应使用该 ID 的真实配色配置，不使用同系列默认色或普通版图片替代典藏版。

2026-10-22 资源复核：FreeClip 官方配置 `00014B` 的内部名为 Dove，华为官方型号表将 Dove-T00/T0017C 映射为 FreeClip。旧合成 fixture 中 `000151` 实际属于 Lipstick 2，已移除这一错误关联。尚无本地 FreeClip 完整 `0107` 抓包证明资源后缀；此次只纠正显示资源，不增加设置权限。证据与其他图片身份例外见 [产品图来源](../public/products/SOURCES.txt)。

## 写入与状态确认

扩展型号的基本控制只在以下条件全部满足时开放：

1. Windows 中的连接目标仍存在且已连接；会话重新确认身份，而不是只相信设备列表中的名称。
2. 完整资源身份与配置一致。身份按 `0107` 的型号、型号前缀、型号代码交叉核对；已知另一型号身份必须拒绝。扩展机型不以单独前缀开放写入，FreeClip 2 与典藏版共用 `BTFT0027`，必须再确认独立产品码。
3. 功能属于该型号的已登记能力，当前状态包长度、枚举和必要字段完整；未知值仍然是未知，不能当作关闭。
4. 可写目标属于该型号允许的选项。现代 EQ 还需要设备返回的支持预设列表，不能把邻近型号的预设编号直接写入。
5. 写入一次后重新查询对应状态，匹配目标才确认成功。通用 ACK、初始握手、能力支持响应和本地缓存都不能替代状态回读。

这使没有本地实机的型号仍可实现有来源的控制路径；在连接到真实设备后由实际协议回复决定能否使用。没有足够身份或状态证据时保留只读信息和明确的失败原因。未知型号不套用功能最多的配置。

当前扩展适配器实现的控制类别为 ANC 模式/档位、内置 EQ、自动暂停、双连开关、低时延、音频偏好、左右双击/三击、统一滑动。每个类别仍受具体配置及以上条件限制；例如眼镜的特殊滑动布局不会使用统一滑动写入。长按、语言和已配对设备详情能够作为只读候选，不表示其写入入口已经实现。

## 必须保留的型号差异

### ANC

写入通常为 `2B04/tag1=[mode,level]`，读取 `2B2A/tag1=[level,mode]`，两者顺序不同。`FF` 可以是切换模式的过渡值，不能因此在 UI 中添加一个“255 档”。下表来自 [HuaweiPods ANC 型号表][hp-anc]，并与旧型号 [OpenFreebuds ANC handler][of-anc] 区分。

| 型号 | ANC 档位（协议值） | 通透边界 |
| --- | --- | --- |
| 4E | 轻度 `1`、均衡 `0` | 无通透 |
| 5 / 6 | 动态 `3`、轻度 `1`、均衡 `0` | 无通透；6 不属于 6i |
| 7 | 动态 `3`、轻度 `1`、均衡 `0` | 普通通透 `2`，没有人声增强选项 |
| 5i / 6i / Pro 5 | 动态 `3`、轻度 `1`、均衡 `0`、深度 `2` | 6i 通透 `2` / 人声 `1`；Pro 5 另有动态通透 `4` |
| Pro 3 / 7i | 动态 `1`、轻度 `0`、均衡 `2`、深度 `3` | 不沿用 6i 的档位排列；Pro 3 与 7i 的通透子模式也不同 |
| SE 4 ANC | 轻度 `1`、均衡 `0`、深度 `2` | 动态 `3` 仅有同族推断，未作为已证实档位开放 |
| FreeBuds 3 | 单独的降噪方向协议 | 不使用该表的通用 ANC 状态/档位 |

### EQ 与手势

- FreeBuds 6 默认预设为 `00`，6i/SE 4 为 `01`。4E 只有 `01/02/03`；FreeArc 增加 `0A`。FreeClip 2 的现代证据是默认 `01`、运动增强 `0A`、高音 `03`、人声 `09`，不能沿用旧配置的低音 `02`。见 [EQ 编码器][hp-eq]、[FreeClip 2 控制器][hp-clip2]和 [FreeBuds 6 适配记录][hp-6]。
- Pro 3 的旧预设映射与其他 Pro 型号不一致，没有足够证据时保留中性预设名称，不把 Pro 5 的“均衡/低音”名称或编号套入。Pro 5 / FreeBuds 7 的场景预设由各自控制器定义。
- 双击/三击动作也按型号解释：FreeBuds 3 的下一曲是 `04`；多数新型号是 `02`；FreeClip 2 双击 `07` 是空间音频，三击 `07` 才是上一曲。见 [HuaweiPods 手势控制器][hp-gesture]。
- 4E 长按 `03` 是降噪、`0E` 是识曲；6i/Pro 3/7i 长按 `0A` 是降噪，`00` 是语音助手。分离长按还有独立的 `2B19/18` 降噪循环，不能用一条通用长按命令覆盖。
- Eyewear 2 滑动包有自己的左右字段布局，FreeArc 的允许动作是音量或切歌。一个命令能发送成功，不证明它适用于其他型号。

### 低时延、音质与大音量

- 低时延为 `2B6C`，状态必须来自已验证的 `tag2` 布尔值。`tag3` 支持性响应不是开关状态。HuaweiPods 的通用写入回调只证明蓝牙写出；[README][hp]也明确保存偏好不等于实时状态。FreeBuds 6 和 7 的独立采集记录补充了真实状态查询。
- 音质偏好使用 `2BA2/2BA3`；不能因 FreeBuddies 文档把它命名为低时延，就与 `2B6C` 互换。[OpenFreebuds 音质处理][of-quality]与现代 HuaweiPods 记录一致。
- FreeClip 2 的 `2B87/2B88` 是嘈杂环境下额外媒体音量上限。它不是音质偏好，也不是自适应音量；[典藏版记录][hp-collector]明确纠正了旧名称。
- [Gadgetbridge][gb]对 FreeClip 2 音质切换仍标注实际效果不明确。不能仅以 OpenFreebuds 的勾选表把该功能描述为已完成实测。

### 电池、身份与连接

- 眼镜展示左右镜腿，不展示充电盒。Studio 和 FreeLace Pro 2 采用总电量布局；协议缺项保持未知，不把聚合电量复制到左右耳或充电盒。
- `000139` 对应 Eyewear 3，即使蓝牙产品名仍为 HUAWEI Eyewear。`000173` 与 `000167` 是典藏版与普通版的不同资源身份。见 [身份路由][hp-route]。
- 官方配色解析需要完整型号后缀、型号码、前缀和配色码一致，通用 `00000A` 不是精确身份。见 [ColorOS 身份解析器][co-identity]。
- OpenFreebuds 的 `assets/debug_profiles` 是模拟数据，不能用于建立真实身份：SE 2 示例复用了 5i 的 `BTFT0014-000145`，4i/SE/FreeLace Pro 示例使用 `idk`。旧型号没有可靠 ID 时保留缺口，不以这些值授权写入。
- 6i 和 FreeLace Pro 2 的 OpenFreebuds 双连接配置禁用了自动连接写入；FreeBuds 7 的连接自动切换不是双设备列表。典藏版采集跳过双设备，不因复用普通版路由推断完整列表管理。

## 验证状态与剩余范围

2026-10-26 补充用户实机验收：标准版 FreeClip 2 的测试用户反馈“功能基本都正常，颜色识别也正常”，项目用户同意按已验收机型展示。产品库及设备页已标为“已通过用户实机验收”。此为该机型的用户反馈，不扩展为典藏版、每个功能或所有固件/Windows 环境的逐项通过；详细记录见 [FreeClip 2 验收与测试说明](FREECLIP2-TRIAL.md#用户实机验收反馈2026-10-26)。同时记录华为电脑管家并行运行导致 WSA 10048 的用户反馈场景，提示先退出电脑管家后重试。

本轮来源核对是代码与文档审计，没有对扩展型号执行真实蓝牙写入。现有 FreeClip / Studio 的项目证据见 [`STUDIO.md`](STUDIO.md)、[`UI-DEVICE-MANAGER.md`](UI-DEVICE-MANAGER.md)；这些记录不能扩展为其他型号的硬件验收。

上游证据也有范围：[fxxkHilife][hl] 的 5 轮 `BT4_STATE_CONTRACT_5` 只覆盖 FreeBuds 6i、Android API 36、固件 `6.0.0.292(F001H003C00)` 和该测试方案；[HuaweiPods 的 FreeBuds 7 记录][hp-7]给出具体手机、固件、写入和回读，但未证明所有音效主观效果、通话或长期稳定性。[FreeBuds 6][hp-6]与[典藏版记录][hp-collector]也分别列出未抓到/跳过的操作。

扩展机型的长按、语音语言、定制 EQ 和多设备列表管理仍需要逐型号完成可写协议与状态确认；当前保留只读或未开放状态。FreeBuds 3 的 ANC 方向盘、空间音频、头动、找耳机、盒音、语音服务和固件更新不因型号登记自动实现。已经有明确新来源的日常功能继续按型号补齐；尚无协议证据的功能明确保留缺口，不以猜测填满支持表。

本轮软件验证结果与候选程序见 [架构记录](ARCHITECTURE.md#本次软件验证)，不能替代真实设备验收。真实设备验收至少记录型号/精确 ID/固件/Windows 蓝牙环境、初始状态、操作、匹配回读、界面表现和设置恢复结果。没有设备时标记“待实机验证”，不标记“已失败”或“全功能支持”。

## 固定来源

[of]: https://github.com/melianmiko/OpenFreebuds/tree/59b77e334f438fb670ba8873e6e721bfabdb7238
[hp]: https://github.com/Nshpiter/HuaweiPods/blob/115f080100c07fb51174b3238473c512a2c6d3b8/README.md
[co]: https://github.com/Artifical0/HuaweiPods-ColorOS/tree/5a72ab50479207c0ff8b087d460f5cdd9c4d36d7
[hl]: https://github.com/ct-yx/fxxkHilife/blob/b13f7d7666faa361d4e50c84be5a8c4f99914010/README.md
[fb]: https://github.com/IAL32/freebuddies/blob/f5bbdeff2a0bb0789731a5a616479f8d3f3cb3d4/app/README.md
[gb]: https://gadgetbridge.org/gadgets/headphones/huawei/
[hp-cap]: https://github.com/Nshpiter/HuaweiPods/blob/115f080100c07fb51174b3238473c512a2c6d3b8/app/src/main/java/moe/chenxy/huaweipods/pods/DeviceCapabilities.kt
[hp-route]: https://github.com/Nshpiter/HuaweiPods/blob/115f080100c07fb51174b3238473c512a2c6d3b8/app/src/main/java/moe/chenxy/huaweipods/pods/HuaweiDeviceInfoRoutePolicy.kt
[hp-anc]: https://github.com/Nshpiter/HuaweiPods/blob/115f080100c07fb51174b3238473c512a2c6d3b8/app/src/main/java/moe/chenxy/huaweipods/pods/HuaweiAncLevelProfile.kt
[hp-eq]: https://github.com/Nshpiter/HuaweiPods/blob/115f080100c07fb51174b3238473c512a2c6d3b8/app/src/main/java/moe/chenxy/huaweipods/pods/HuaweiEqualizerCodec.kt
[hp-gesture]: https://github.com/Nshpiter/HuaweiPods/blob/115f080100c07fb51174b3238473c512a2c6d3b8/app/src/main/java/moe/chenxy/huaweipods/pods/HuaweiGestureController.kt
[hp-clip2]: https://github.com/Nshpiter/HuaweiPods/blob/115f080100c07fb51174b3238473c512a2c6d3b8/app/src/main/java/moe/chenxy/huaweipods/pods/HuaweiFreeClip2Controller.kt
[hp-6]: https://github.com/Nshpiter/HuaweiPods/blob/115f080100c07fb51174b3238473c512a2c6d3b8/docs/FREEBUDS6_ADAPTATION.md
[hp-7]: https://github.com/Nshpiter/HuaweiPods/blob/115f080100c07fb51174b3238473c512a2c6d3b8/docs/FREEBUDS7_ADAPTATION.md
[hp-collector]: https://github.com/Nshpiter/HuaweiPods/blob/115f080100c07fb51174b3238473c512a2c6d3b8/docs/FREECLIP2_COLLECTOR_ADAPTATION.md
[of-anc]: https://github.com/melianmiko/OpenFreebuds/blob/59b77e334f438fb670ba8873e6e721bfabdb7238/openfreebuds/driver/huawei/handler/anc.py
[of-quality]: https://github.com/melianmiko/OpenFreebuds/blob/59b77e334f438fb670ba8873e6e721bfabdb7238/openfreebuds/driver/huawei/handler/sound_quality_preference.py
[co-identity]: https://github.com/Artifical0/HuaweiPods-ColorOS/blob/5a72ab50479207c0ff8b087d460f5cdd9c4d36d7/app/src/main/java/moe/chenxy/huaweipods/pods/HuaweiDeviceInfoIdentity.kt
