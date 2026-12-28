# 耳畔 / Huawei Audio

Windows Tauri 2 蓝牙音频助手，独立项目，非华为官方软件。设备目录覆盖 FreeBuds、FreeClip、FreeLace、FreeArc、Eyewear 和部分 HONOR、HONOR CHOICE 耳机，共 29 组配置、33 个广播名称、32 张产品卡片。设备能力分别判断，演示数据与真实设备状态明确区分，无账号或遥测；产品图与配色默认从本地资源读取。

品牌及素材权利、许可状态和设备使用风险见[免责声明](DISCLAIMER.md)。

## 开发与验证

需要 Node.js、Rust MSVC、Visual Studio C++ Build Tools 和 WebView2。

```powershell
# 已有兼容 node_modules 时直接复用；首次准备依赖前先运行全局依赖复用检查。
npm run typecheck
npm test
cargo test --offline --manifest-path src-tauri/Cargo.toml
node node_modules/@playwright/test/cli.js test --config playwright.config.ts
npm run tauri -- build
```

前端预览：`npm run dev` 后打开 `http://127.0.0.1:5173/?demo=1`。
扩展型号预览：`http://127.0.0.1:5173/?demo=1&device=buds7`，演示设备选择器可切换全部配置；`&panel=1` 预览控制中心。所有演示数据均为模拟。
原生无硬件预览：`src-tauri/target/release/huawei-audio.exe --ui-preview`，后端禁止真实蓝牙与通知发送。预览使用独立 WebView 配置，可与已安装版本并行，不激活或修改日常窗口。
开发：`npm run tauri -- dev`。正常启动将读取已连接设备；真实控制与通知行为由用户操作及偏好决定。

产品库展示全部已收录机型的本地图片和默认配色，区分已连接、已配对未连接和尚未发现；只有实际枚举到的设备提供进入设备页的入口。Windows 已配对/连接设备按完整名称与产品库匹配（忽略大小写及首尾空白），不会凭系列名或自定义昵称猜测型号。

连接提醒开启时，启动后首次发现已经连接的匹配设备也尝试发送静音系统通知；此后每次断开后重连各通知一次。相同列表刷新和枚举失败不会制造新连接事件；即使关闭断开提醒，短时间内重连也不会被上一条连接通知去重。控制中心和演示窗口不重复发送系统通知，电量更新仍只更新已有通知。系统禁用通知时不会强行弹出替代窗口。

NSIS 输出：`src-tauri/target/release/bundle/nsis/耳畔_0.1.0_x64-setup.exe`。构建不会自动安装。

[GitHub Actions 的 Windows build](https://github.com/leisurefire/huawei-audio/actions/workflows/windows-build.yml) 在推送或发起合并请求到 `main` 时运行，也可手动触发。构建完成后，可在运行详情的 **Artifacts** 中下载 `earpan-windows-x64-nsis`，保留 14 天。

原生预览验收（Windows PowerShell）：

```powershell
$env:TEST_POWERSHELL = (Get-Process -Id $PID).Path
node tests/release-smoke.mjs
```

诊断文件仅本机留存，不提交：

```powershell
New-Item -ItemType Directory -Force evidence
src-tauri/target/release/huawei-audio.exe --diagnose evidence/diagnose.json
src-tauri/target/release/huawei-audio.exe --probe-features evidence/features.json
```

第二条会读取已配对设备列表，可能包含设备标识。身份查询失败即停止批量探测；不要与其他耳机控制软件并发测试。

## 功能和限制

- 荣耀本家仅收录 HONOR Earbuds 2、2 SE、2 Lite，使用 FreeBuds 4i 的只读路径。荣耀亲选仅收录 HONOR CHOICE Earbuds X5 和 X5 Pro，单独尝试读取分项电量、充电状态和降噪模式。两组荣耀机型均待真机验证。详见[三类设备的证据和限制](docs/DEVICE-SUPPORT.md#三类设备的证据和限制)。

- 标准版 **FreeClip 2 已通过用户实机验收**：2026-10-26 测试用户反馈基本功能及颜色识别正常，产品库与设备页已展示该状态。逐项记录及范围见 [FreeClip 2 说明](docs/FREECLIP2-TRIAL.md)。
- **华为电脑管家冲突提示**：用户反馈电脑管家同时运行时会占用 FreeClip 2 蓝牙控制通道，出现 WSA 10048。请先退出电脑管家、稍候重试；仍失败再排查其他控制程序或重连系统蓝牙。关于页可开启仅保存在本机的 [诊断日志](docs/LOCAL-DIAGNOSTICS.md)，重现后关闭并自行取出文件。

- 采用华为协议的新增型号按固定上游协议读取身份、固件和电量；连接后自动读取并显示该型号的音效、降噪、佩戴、手势等能力。精确身份、已知原值和型号选项同时通过才允许单次写入，新会话回读确认结果。旧型号缺少可靠产品身份时保留只读，不按广播名称授权写入。
- 新来源补充 FreeBuds 4E/5/6/7/7i、FreeArc、眼镜和 FreeClip 2 典藏版。矩阵、固定源码版本与尚未实现的高级功能见 [设备支持与协议证据](docs/DEVICE-SUPPORT.md)。新增机型均未在本机实测，不承诺上游登记的每项功能可用。
- 设备页、托盘、控制中心、通知开关、浅深主题和键盘操作。关闭主窗口自动隐藏到任务栏通知区；右键托盘菜单可退出。控制中心点击外部空白关闭，也支持 Escape；设备页与控制中心不再提供互跳按钮。
- 偏好设置提供开机自启开关，按当前用户注册 Windows 登录启动项，登录后在托盘后台运行。安装不会默认开启，预览模式不可修改；开关读取并回读注册状态，实际登录启动仍受 Windows 启动应用设置和策略影响。卸载仅移除指向本安装路径的启动项，更新模式保留设置。
- 关于页版本号读取 Tauri 打包配置；软件更新区域暂标记为准备中，尚未接入更新服务。普通界面文字不可选择并拦截右键菜单，文本输入区域保留选择与编辑菜单。
- FreeClip 身份、电量、EQ及能力驱动控制；长按只读，初代不提供ANC。滑动使用双耳统一控制，只有左右都返回相同的有效状态时自动开放，单次写入后确认两侧回读。
- 双击/三击只开放设备返回的已知动作；设备管理保留上次记录，横向卡片打开设备详情。取消配对需确认一次，只有完整回读确认设备消失后才删除记录，失败保留历史记录并禁用写入。
- 写入最多一次，失败不自动重复或回滚。操作锁覆盖多个控制会话，超时会话不可复用。
- 已优先设备可取消手动优先，由耳机自动选择，不强制指定替代设备；与自动连接开关独立。完整回读未确认时保留待确认状态。
- Studio 已接入独立电量、ANC/透传、级别、自动暂停及被动事件观察；选择后直接应用，无逐次确认弹窗，仍保留原值校验、单次写入和回读；新增 EQ 与双设备管理；主设备页另有八项共享协议扩展测试入口，按需读取并在有效原值校验后开放测试，提示语言只读。具体读取证据和写入待验收边界见 [STUDIO.md](docs/STUDIO.md)。
- 新增手势/双设备写入、真实通知投递与点击激活仍未实机验收；模拟测试通过不代表硬件验证通过。
- 电量区显示整体充电状态；缺少或无法识别的字段显示未知。身份校验后的现有会话收到电量、FreeClip 佩戴、Studio 声音模式和双设备变化事件时同步界面，连接变化合并触发只读刷新；不额外建立持续监听会话，空闲时仍由已有定时读取补充状态。

协议与架构见 [ARCHITECTURE.md](docs/ARCHITECTURE.md)。视觉设计见 [DESIGN.md](docs/DESIGN.md)，图标说明见 [ICONS.md](docs/ICONS.md)，产品图来源见 [SOURCES.txt](public/products/SOURCES.txt)。设计参考 HarmonyOS 电脑界面，不标称为特定版本的官方复刻。

界面更新：偏好设置提供连接、断开、低电量提醒，Windows 通知状态、通知设置入口、显式静音测试及开机自启。通知注册缺失、首次尚未初始化、系统禁用和查询失败分别显示；测试成功只表示已提交 Windows，不代表实际可见。后台刷新复用现有 DOM，保留产品图、菜单、焦点与滚动；侧栏设备与控制中心最近连接共用可拖拽调整的顺序，新设备追加到末尾。通知修复及验收边界见 [NOTIFICATION-ACCEPTANCE.md](docs/NOTIFICATION-ACCEPTANCE.md)。

产品资源及示意图策略覆盖 29 组配置，按精确名称与相互校验的型号/配色 ID 选择官方 PNG。未识别或识别失败时取该型号最小有效配色编号，明确标注默认；没有可靠编号时标注产品示意。图片失败回退同型号默认图，再回退原创 SVG。泛称 HONOR Earbuds 2 无法区分 SE/Lite，保留 SVG。FreeBuds 3 官方黑红资源共用白图时标注默认图，不伪造染色；详情见 [产品图来源](public/products/SOURCES.txt)。眼镜显示镜腿电量，颈挂与头戴显示单组电量。沿用 HarmonyOS 电脑式分组设置、浅深主题和原生窗口，无新增运行依赖或后台蓝牙会话。

扩展机型的可选只读诊断：`huawei-audio.exe --diagnose-supported buds7 <本地报告路径.json>`。需要恰好一台指定机型已连接；仅查询已登记字段，报告剔除蓝牙地址与已配对设备名称，无设置写入。不要与其他控制软件并发诊断；真实硬件测试由用户安排。普通界面在首次连接和定时更新时读取扩展功能，菜单或弹窗交互时跳过。

仓库只保存源码、测试和必要项目资料。设备诊断、个人运行记录、安装包、截图与构建缓存均被忽略。独立上游源码副本未打包或提交。

2026-10-22 追补：实测修复 Studio 单字节型号码的配色解析，黑/金精确配色可离线识别。设备枚举缺项不再丢弃已读取记录；新增连接模块可见窗口定时局部更新，缺项不作为取消配对成功证据。噪声控制使用关闭/透传/降噪三枚图标入口。应用图标采用选定蓝白耳机 v12，PNG/ICO、托盘、侧栏与 favicon 同步更新。

2026-10-23 交互细节：主题始终跟随系统，能力自动更新；控制中心只展示实际连接产品，无连接时展示真实使用历史并支持发起 Windows 音频重连。托盘四方向定位与展开/退出、失焦收起、二元开关、播放频谱圆标、稳定滚动条和侧栏选中态均已调整。兼容设备移至关于页，Studio 按声音/交互/佩戴分组。自动关机、ANC 键范围及智慧动态实时子档位仍缺少可信协议证据，见 [本轮说明与边界](docs/AUTO-CENTER.md)及[验收清单](docs/MANUAL-ACCEPTANCE.md)。

2026-10-25 导航整理：侧栏改为具体设备列表与底部应用入口，右侧按声音、交互、连接、信息分模块。托盘左击展开/收起，显式打开已显示窗口时不重复播放动画。详见 [设计与验证边界](docs/UI-NAVIGATION-2026-10-25.md)。

2026-10-25 鸿蒙电脑集中对齐：统一主题、设备侧栏与概览、分组卡片、偏好与关于页、控制中心、菜单/开关/弹窗及 43 枚原创 SVG。官方参考、适配参数和验证边界见 [本轮说明](docs/HARMONY-DESKTOP-2026-10-25.md)。
