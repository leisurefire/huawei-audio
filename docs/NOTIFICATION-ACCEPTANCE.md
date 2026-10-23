# 通知修复与验收记录

更新：2026-10-23。当前状态：**候选软件验收通过；真实桌面安装与通知验收 pending**。安装验收正在进行，完成后另行补充结果。代码、本地 Shell 和原生预览验证不能代替安装版实际投递。

## 本轮确认的问题

1. 安装注册使用 `canonicalize` 后的 `\\?\C:\...` 路径设置 ShellLink 目标。当前系统 `IShellLinkW::SetPath` 返回 `0x80070057`，后续 AUMID/ToastActivatorCLSID 属性未写入。已保留规范路径进行身份比较，仅在写入 ShellLink 和 COM 命令时转换为普通 Win32 路径；支持 UNC 转换。
2. 已有 Tauri 快捷方式的 AUMID 是 `VT_BSTR`，旧校验只接受 `VT_LPWSTR`，因而把有效 AUMID 判为不匹配。两种字符串表示现在均按完整值校验，其他属性类型和不匹配的应用 ID 仍拒绝。
3. Tauri 生成的卸载脚本在 `PREUNINSTALL` 之后才询问是否关闭运行中的程序；旧钩子先注销通知，用户取消卸载也会失去通知注册。钩子现在先运行模板同一进程检查，再注销。安装钩子也使用配置后的实际开始菜单文件夹。
4. 注销先删除 CLSID 时，随后 AUMID 删除失败会失去重试所有权依据。现在最后删除 CLSID，不存在的目标键可幂等重试。
5. COM 点击激活现在恢复最小化的控制中心，并记录运行时激活器初始化/注册失败。持久注册成功仍不能证明运行中的激活器成功或通知已显示。

## 权限与交互

当前使用系统内置 `Windows.UI.Notifications` 和桌面 COM 激活器，无新增运行时依赖。Windows 桌面应用没有网页式 `Notification.requestPermission()` 对话框；界面应提供“打开 Windows 通知设置”，固定打开 `ms-settings:notifications`，不修改用户通知开关，不打开通知访问隐私页。

- `registration-incomplete`：此 EXE 没有完整的应用身份，使用当前用户安装版或重新运行安装程序修复。便携/开发 EXE 不借用已安装 EXE 的身份。
- `first-notification`：身份完整，但 `Setting` 返回 `0x80070490`，等待首次通知记录；不是“Windows 拒绝权限”。不发送隐藏初始化通知。
- `available`：Windows 允许提交通知；不能据此宣称横幅已显示。免打扰、系统通知中心设置仍可能影响展示。
- `disabled`：区分应用、当前用户、组策略、manifest 或未知设置值。所有明确禁用都阻止提交。
- `query-failed` / `activation-failed`：显示具体错误并允许刷新，不假定授权。
- `preview`：禁止实际测试通知和打开 Windows 设置。

`notification_status` 只读查询，不会调用 `Show`。`test_notification` 只由用户主动点击触发，发送明确写着“耳畔通知测试”的静音通知，使用独立 `test` 组，不虚构耳机连接事件。返回 `submitted-to-windows` 仅表示提交成功，`deliveryVerified` 始终为 false。

真实设备通知的 PNG 与设备页使用同一产品资源选择：精确型号/颜色匹配，失败时用该型号最小颜色编号；产品图解析失败时才回退应用图标。资源从现有打包资产读取，不重复嵌入整套图片，缓存文件名包含内容标识，升级不会沿用旧图片。

## 观察上下文与真实桌面基线

本轮发现 Codex 执行上下文与 Explorer 桌面上下文对同一 AppData 逻辑路径的观察不同，必须分别记录：

- `notification/context-observation-codex.json`：请求 `%LOCALAPPDATA%\耳畔\huawei-audio.exe` 时，文件句柄解析到 `%LOCALAPPDATA%\Packages\OpenAI.Codex_*\LocalCache\Local\耳畔\huawei-audio.exe`。
- `notification/context-observation-explorer.json`：相同请求解析到真实桌面的 `%LOCALAPPDATA%\耳畔\huawei-audio.exe`。两次观察的进程包查询都返回无包身份，因此仅凭逻辑路径或“无包身份”不能证明观察的是桌面文件。
- `notification/desktop-installed-runtime.json` 与 `notification/desktop-installed-evidence.json` 是真实桌面安装版的只读基线：本应用 HKCU AUMID、CLSID/LocalServer32 和 Windows 通知设置记录均不存在；开始菜单快捷方式存在且目标匹配，但通知身份属性未完整匹配。旧 EXE 的 SHA-256 为 `0094D904F251E85EE94731C6382A354B0F21A591D95884126B8B06427B5A3E33`。

此前 `notification/installed-runtime-before.json` 中的 COM/AUMID 匹配只反映 Codex 视图，不能据此宣称真实桌面已经注册。`--runtime-status` 在应用激活线程启动前退出，只能核对持久身份及 Windows 设置，不能证明运行时 COM 激活、通知实显或点击成功。

## 已执行证据

本轮证据目录：`work/runs/20261022T140646Z-usable-release/notification/`，生命周期由上级 run manifest 管理。

| 检查 | 结果与证据 |
|---|---|
| Codex 视图的旧版状态 | `installed-runtime-before.json`：此上下文中的 COM/AUMID 和快捷方式目标匹配，快捷方式身份不完整；不代表真实桌面注册状态 |
| 两种上下文的路径差异 | `context-observation-codex.json`、`context-observation-explorer.json`：同一 AppData 逻辑路径分别解析到 Codex LocalCache 和真实桌面文件 |
| 真实桌面旧版状态 | `desktop-installed-runtime.json`、`desktop-installed-evidence.json`：本应用 HKCU AUMID、CLSID/LocalServer32 均缺失；通知设置记录也未建立，持久身份未通过 |
| 注册失败定位 | `shortcut-roundtrip-failure.txt`：只在本轮 scratch 写测试链接，精确复现 SetPath 的 `0x80070057` |
| 修复后持久化链接 | `shortcut-roundtrip-fixed.txt`、`notification-fixture.lnk`：重新加载后目标/AUMID/CLSID 全部匹配，类型为 31/72；未写开始菜单或注册表 |
| 状态/权限/XML/字符串表示 | `notifications-final-tests.txt`：10 项普通单测通过；需要显式 scratch 的链接持久化测试已在上一步单独通过 |
| 产品图选择 | `artwork-tests.txt`：3 项通过，覆盖默认最小颜色、共享协议名独立产品图、所有引用为本地 PNG |
| 只读阶段保护 | `installed-unchanged.json` 记录当时 Codex 视图；`desktop-installed-evidence.json` 另行确认真实桌面旧进程仍在、快捷方式哈希与修改时间。它们是各自时间点的基线，不是后续安装成功证据 |

### 候选文件与软件检查

交付目录为 `deliverables/20261022-usable-candidate/`，文件身份以该目录 `manifest.json` 为准：

| 文件 | 大小 | SHA-256 |
|---|---:|---|
| `耳畔_0.1.0_x64-setup.exe` | 14,145,036 字节（13.49 MiB） | `53A7861AD07A9BCD7B61711189E94BC3BD958CC2C1566266F9BA6049B64E1C48` |
| `huawei-audio.exe` | 22,599,680 字节 | `51D18DE35F9B4B04C29057957827A0B2AC6F6778B4286FC90F5D7203EE977D78` |

已通过 40 项前端单测、44 项浏览器回归、81 项 Rust 单测及 1 项独立 scratch 快捷方式持久化检查；之后的 6 项目录回归与 15 项图片目录单测也通过。这些分批检查可能覆盖相同功能，不合并为独立测试总数。没有新增依赖。

### 最终候选原生预览（2026-10-23）

本轮 run 下 `native-final/manifest.json` 的 18 项检查全部通过，`input-final/input.json` 的真实鼠标和键盘交互通过。检查使用上述候选 release EXE。包括静音通知 XML、预览后端拒绝发送/打开系统设置、窗口与控制中心可见状态、深浅 Mica、菜单/焦点/滚动保持、隐藏到托盘和显式退出。

原生输入额外发现并修复两项体验问题：最大化后 DWM 未处理按钮命中时，改用系统标题栏按钮矩形；窄窗口品牌区旁的空白纳入拖动区，保持原视觉位置。原失败坐标保留，真实点击最大化/还原、拖动、缩放、关闭、搜索和导航均通过。预览不修改已安装实例，也不能证明 Windows 实际通知可见。

## 回退证据与保留范围

`work/runs/20261022T140646Z-usable-release/installation-backup/` 保留早期 EXE、卸载程序、快捷方式、两个注册导出及各自哈希。该备份来自 Codex 上下文；其中 EXE 哈希为 `3A58593E260D8438C7F2F2AE54EE393FA0AC7A9E75A460AD54893DDCB5D5FD45`，与上面的真实桌面旧 EXE 不同。不得将这组注册导出直接当成桌面原状恢复。真实桌面安装前须另存其旧 EXE、快捷方式及应用专用键“原本缺失”的基线，并记录恢复目标和文件哈希。

run manifest 的候选清理时间为 `2026-11-05T14:06:47Z`。到期不是删除授权；`before/`、`installation-backup/` 及后续真实桌面回退证据应保留至用户接受安装候选且无需回退后再审查。候选交付文件是保留成果。

### 真实桌面升级（2026-10-23）

`notification/installed-acceptance/desktop-backup/manifest.json` 已记录真实旧 EXE、卸载器和两份快捷方式的原件/副本一致哈希，并导出旧安装登记；AUMID、CLSID、通知设置键原本缺失。随后通过旧实例自己的“偏好设置 → 退出系统”正常退出，执行候选安装包 `/S /UPDATE`，安装程序返回 0，保留原安装位置和应用数据。过程见 `upgrade-events.jsonl`。

安装后 EXE 为 22,599,680 字节，SHA-256 `6BFA1CFE9923730E283296D7719730F5CD177E5BC271E18EF63B11019659CEC3`。它与独立运行 EXE 的哈希不同：Tauri CLI 2.12.3 打包时将偏移 19894538 的唯一 bundle-type 标记从 UNK 改为 NSS，打包后恢复独立文件；按此算法在内存中生成的哈希与真实安装文件完全一致。此为已验证的打包差异，不能用任意哈希差异放宽检查。[固定版本打包源码](https://github.com/tauri-apps/tauri/blob/tauri-cli-v2.12.3/crates/tauri-bundler/src/bundle.rs)

`installer-result-readonly.json` 已确认真实桌面文件路径和新的 AUMID/CLSID 注册目标；完整快捷方式身份、运行时激活、系统可见通知及点击结果继续分别验收。

## 安装版最终验收步骤（pending）

以下项目的最终状态尚未写入本记录。需要在真实 Explorer 桌面上下文对上述候选安装包执行，逐项补充证据；不能用 Codex 映射视图、演示模式或旧 EXE 的结果代替。

1. 固定候选安装包/EXE 哈希，在真实桌面上下文保存旧安装文件、开始菜单快捷方式和本应用专用 HKCU AUMID/CLSID 原状（当前基线为缺失）。正常退出旧程序后运行候选 current-user 安装包，保留开始菜单快捷方式。
2. 候选 `--runtime-status` 验证六项持久身份全部通过；正常启动后界面 `activation.state=ready`。首次记录不存在时应显示等待首次通知，测试按钮可用。
3. 主动点击一次“发送静音测试”，确认 Windows 横幅/通知中心出现“耳畔通知测试”、无声音、应用图标正常。API 返回成功仍需这一步可见确认。
4. 点击通知正文和“打开控制中心”，分别验证程序在前台、隐藏/最小化、正常退出后的激活；不发送耳机控制命令。
5. 在 Windows 设置主动禁用本应用通知后刷新：应显示应用被禁用且测试按钮不可用；恢复原设置后刷新。不要直接修改系统策略或注册表来伪造权限场景。
6. 在隔离验收安装或用户确认卸载时，验证取消卸载保留注册、成功卸载仅清理本程序专用注册。不要为此卸载用户日常安装版。

## 2026-10-23 产品库与连接提醒补充

用户已确认此前蓝牙适配器提示由关闭系统蓝牙引起，重新开启后恢复。本次通过候选程序 `--inventory` 做只读枚举，匹配到 FreeClip 和 Studio，采样时两台的 `connected` 均为 false，`transportTrace` 为空；没有发送耳机控制或真实通知。

新增的产品库卡片覆盖全部 31 个已收录名称（30 个外观条目），展示默认配色、本机已连接/已配对/尚未发现状态。匹配仍使用完整名称，不能由产品图或相近名称开放协议写入。

根据新的用户要求，初始成功快照中的已连接设备现在也尝试通知；相同快照不重复发送。连接状态转换带独立事件标识，避免“关闭断开提醒后在 30 秒内重连”被旧连接通知去重。Windows 通知开关、应用连接提醒开关继续生效，次要窗口不重复发送；测试、演示与真实通知仍分开。

证据目录为 `work/runs/20261023-catalog-connections/`：`connected-inventory.json` 是只读采样；`unit-final.log`、`rust.log`、`browser.log`、`product-final.log` 和 `gallery-final.log` 是离线验证。真实系统通知显示、点击和冷启动依然需要按清单验收，不能以模拟调用 `notify` 的次数代替。

## 依据

- [Microsoft DesktopToasts 示例](https://github.com/microsoft/Windows-classic-samples/blob/main/Samples/DesktopToasts/CPP/DesktopToastsSample.cpp)：ShellLink 的 AUMID/CLSID 属性和 COM 目标。
- [NotificationSetting](https://learn.microsoft.com/en-us/uwp/api/windows.ui.notifications.notificationsetting?view=winrt-26100)：禁用原因和枚举含义。
- [Windows 设置 URI](https://learn.microsoft.com/en-us/windows/apps/develop/launch/launch-settings)：系统通知页使用 `ms-settings:notifications`。
- [Microsoft Toolkit 首次设置记录行为](https://raw.githubusercontent.com/CommunityToolkit/WindowsCommunityToolkit/main/Microsoft.Toolkit.Uwp.Notifications/Toasts/Compat/ToastNotifierCompat.cs)：未打包应用首次通知前的设置记录边界。
- [Chromium ShellLink 读取实现](https://chromium.googlesource.com/chromium/src/+/HEAD/base/win/shortcut.cc)：AUMID 的 `VT_BSTR` / `VT_LPWSTR` 两种 Shell 表示。
