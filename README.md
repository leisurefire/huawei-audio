<p align="center">
  <img src="public/app-icon.png" width="88" alt="耳畔图标">
</p>

# 耳畔 · Windows 蓝牙音频助手

在 Windows 托盘里查看耳机和充电盒电量，切换降噪模式，管理手势和双设备连接。耳畔支持部分华为、荣耀及荣耀亲选设备，具体功能取决于型号和固件。无需账号，无遥测。

**[下载 Windows x64 安装包](https://github.com/leisurefire/huawei-audio/releases/latest/download/earpan-windows-x64-setup.exe)**　·　[SHA-256 校验文件](https://github.com/leisurefire/huawei-audio/releases/latest/download/earpan-windows-x64-setup.exe.sha256)　·　[版本说明](https://github.com/leisurefire/huawei-audio/releases/latest)　·　[机型清单](docs/DEVICE-SUPPORT.md)

[![Windows build](https://github.com/leisurefire/huawei-audio/actions/workflows/windows-build.yml/badge.svg?branch=main)](https://github.com/leisurefire/huawei-audio/actions/workflows/windows-build.yml)

## 第一次使用

1. 在 Windows 的“蓝牙和设备”中配对并连接耳机，保留原始蓝牙名称。
2. 运行 `earpan-windows-x64-setup.exe` 并打开耳畔。需要 Windows x64、蓝牙适配器及 WebView2 运行时。在“关于”页点击“检查更新”，可查看最新正式版并前往 GitHub 发布页下载安装包。
3. 从侧栏选择已连接的设备。已在耳畔连接过的设备断开后，可在设备页点击“连接设备”。左击托盘图标可快速查看电量和常用控制，右击托盘图标可退出。关闭主窗口后，耳畔会留在托盘。
4. 在“偏好设置”里选择登录自启和设备提醒。低电量提醒默认为 20%，可按 5% 的间隔在 10% 到 30% 之间选择。登录自启默认关闭。

<details>
<summary>如何核对下载文件？</summary>

将安装包和同一版本的 `.sha256` 文件放在同一个目录，在该目录打开 PowerShell。结果为 `True` 表示文件哈希一致。

```powershell
$file = 'earpan-windows-x64-setup.exe'
$expected = (Get-Content "$file.sha256" -Raw).Split(' ')[0]
(Get-FileHash $file -Algorithm SHA256).Hash -eq $expected
```

</details>

## 我的耳机能用哪些功能？

当前目录包含 **29 组配置、33 个蓝牙名称、32 张产品卡片**。在“关于耳畔”的产品库中，可按品牌筛选，输入型号或蓝牙名称搜索，点击已发现的设备进入设备页。按 Ctrl+F 聚焦当前页面的搜索框，按 Esc 清空关键词。

| 设备类别 | 已收录机型 | 可以使用或尝试的功能 |
| --- | --- | --- |
| 华为 | 部分 FreeBuds、FreeClip、FreeLace、FreeArc 和 Eyewear 系列 | 按型号读取电量和状态，部分支持降噪、音效、手势及双设备管理。[标准版 FreeClip 2](docs/FREECLIP2-TRIAL.md) 有用户实机反馈，[FreeBuds Studio](docs/STUDIO.md) 有读取记录。 |
| 荣耀 | HONOR Earbuds 2、2 SE、2 Lite | **只读**。尝试读取身份、电量、降噪、佩戴和手势等信息，待真机验证。 |
| 荣耀亲选 | HONOR CHOICE Earbuds X5、X5 Pro | **只读**。尝试读取左右耳与充电盒的电量、充电状态和降噪模式，待真机验证。 |

三类设备可以出现在同一列表中，状态按设备分别保存。三类设备同时连接的实机表现仍待验证。荣耀亲选 X5 的适配范围不含荣耀本家 X5 或 X5e。详见[各型号的协议证据和限制](docs/DEVICE-SUPPORT.md#三类设备的证据和限制)。

修改耳机设置前，耳畔会检查设备身份、型号能力和当前值。每次操作最多写入一次，再读取结果确认。若显示待确认，请先检查耳机实际状态。

## 常见问题

**Windows 能播放声音，耳畔却没有识别设备？**

先核对[机型清单](docs/DEVICE-SUPPORT.md)中的完整蓝牙名称。匹配时忽略大小写和首尾空白，自定义昵称可能导致识别失败。播放音频和读取设备状态使用不同通道。

**提示 WSA 10048 或无法读取电量？**

华为电脑管家或其他耳机控制程序可能占用了蓝牙控制通道。请先退出相关程序，稍候重试，必要时在 Windows 中重新连接耳机。

**收不到提醒？**

在偏好设置中检查提醒开关和 Windows 通知状态。系统允许通知时，横幅仍可能受到勿扰模式影响。详见[通知排查与验收](docs/NOTIFICATION-ACCEPTANCE.md)。

**如何反馈问题？**

请提供耳机型号、固件版本、Windows 版本及复现步骤。需要日志时，可在“关于”页开启[本机诊断](docs/LOCAL-DIAGNOSTICS.md)，复现后关闭。公开反馈前请遮盖蓝牙地址、设备标识和个人路径，避免上传完整诊断文件。

## 本地开发

使用 Tauri 2、TypeScript 和 Rust。Windows 构建环境需要 Node.js 24、Rust MSVC、Visual Studio C++ Build Tools、Windows SDK 和 WebView2。CI 使用 Rust 1.98.1 x64 MSVC。

```powershell
npm ci                 # 首次安装或锁文件变更时执行
npm run dev            # 前端预览
```

在浏览器打开 [模拟设备列表](http://127.0.0.1:5173/?demo=1) 或 [荣耀亲选 X5 Pro 演示](http://127.0.0.1:5173/?demo=1&device=choicex5pro)。附加 `&panel=1` 可预览控制中心。演示使用模拟数据。运行 `npm run tauri -- dev` 会访问真实蓝牙设备。

```powershell
npm run typecheck
npm test
cargo test --locked --manifest-path src-tauri/Cargo.toml
npm run tauri -- build --ci --bundles nsis -- --locked
```

安装包输出到 `src-tauri/target/release/bundle/nsis/`。运行 `src-tauri/target/release/huawei-audio.exe --ui-preview` 可在独立窗口预览，禁用真实蓝牙和通知发送。

### 自动构建与发布

[Windows build](.github/workflows/windows-build.yml) 在推送到 `main`、向 `main` 提交 PR 或手动触发时运行测试并构建 x64 安装包。运行详情中的 `earpan-windows-x64-nsis` 包含安装包、SHA-256 校验文件和同一提交的源码压缩包，保留 14 天。

正式发布时，维护者将 npm、Cargo、Tauri 版本和锁文件同步，在 `.github/releases/vX.Y.Z.md` 准备说明，再推送同名版本标签 `vX.Y.Z`。标签校验、测试、打包和哈希校验通过后，独立发布任务会创建 GitHub Release，附上安装包、SHA-256 文件和 `earpan-source.zip`。普通构建不会发布版本。

[架构](docs/ARCHITECTURE.md) · [共享读取](docs/SHARED-READS.md) · [界面设计](docs/DESIGN.md) · [图标](docs/ICONS.md) · [手动验收](docs/MANUAL-ACCEPTANCE.md)

## 许可证与素材

耳畔的原创代码和文档采用 [GNU GPL 第 3 版](LICENSE)（`GPL-3.0-only`）。你可以使用、修改和商用。分发受 GPL 约束的修改版时，须保留相关声明、注明修改和日期，并按 GPLv3 授权。分发可执行文件时，还须按许可证第 6 条提供完整的对应源码。

**[官方发布页](https://github.com/leisurefire/huawei-audio/releases)提供免费下载。** 如果你从第三方购买了受 GPLv3 约束的版本，你也有权获得对应源码，并可按 GPLv3 继续修改和分发。

耳畔由独立开发者维护，与华为、荣耀无官方关联。第三方图片和商标的权利由各自权利人保留。请参阅[版权与源码说明](NOTICE.txt)、[产品图来源](public/products/SOURCES.txt)和[免责声明](DISCLAIMER.md)。
