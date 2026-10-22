# 耳畔 / Huawei Audio

Windows Tauri 2 华为耳机助手，独立项目，非华为官方软件。首批识别初代 FreeClip 和 FreeBuds Studio。设备能力分别判断，演示数据与真实设备状态明确区分，无账号、遥测或云端依赖。

## 开发与验证

需要 Node.js、Rust MSVC、Visual Studio C++ Build Tools 和 WebView2。

```powershell
npm ci
npm run typecheck
npm test
cargo test --offline --manifest-path src-tauri/Cargo.toml
npx playwright test --config runtime-playwright.config.ts
npm run tauri -- build
```

前端预览：`npm run dev` 后打开 `http://127.0.0.1:5173/?demo=1`。
原生无硬件预览：`src-tauri/target/release/huawei-audio.exe --ui-preview`，后端禁止真实蓝牙与通知发送。
开发：`npm run tauri -- dev`。正常启动将读取已连接设备；真实控制与通知行为由用户操作及偏好决定。

NSIS 输出：`src-tauri/target/release/bundle/nsis/耳畔_0.1.0_x64-setup.exe`。构建不会自动安装。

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

- 设备页、托盘、控制中心、通知开关、浅深主题和键盘操作。关闭主窗口自动隐藏到任务栏通知区；托盘菜单可重新打开或直接退出，偏好设置保留退出入口。
- FreeClip 身份、电量、EQ及能力驱动控制；当前长按和滑动只读，初代不提供ANC。
- 双击/三击只开放设备返回的已知动作；设备管理保留上次记录，横向卡片打开设备详情。取消配对需确认一次，只有完整回读确认设备消失后才删除记录，失败保留历史记录并禁用写入。
- 写入最多一次，失败不自动重复或回滚。操作锁覆盖多个控制会话，超时会话不可复用。
- 已优先设备可取消手动优先，由耳机自动选择，不强制指定替代设备；与自动连接开关独立。完整回读未确认时保留待确认状态。
- Studio 已接入独立电量、ANC/透传、级别、自动暂停及被动事件观察；选择后直接应用，无逐次确认弹窗，仍保留原值校验、单次写入和回读；新增 EQ 与双设备管理，手势只读，具体读取证据和写入待验收边界见 [STUDIO.md](docs/STUDIO.md)。
- 新增手势/双设备写入、真实通知投递与点击激活仍未实机验收；模拟测试通过不代表硬件验证通过。

协议与架构见 [ARCHITECTURE.md](docs/ARCHITECTURE.md)。视觉设计见 [DESIGN.md](docs/DESIGN.md)，图标说明见 [ICONS.md](docs/ICONS.md)，产品图来源见 [SOURCES.txt](public/products/SOURCES.txt)。设计参考 HarmonyOS 电脑界面，不标称为特定版本的官方复刻。

界面更新：偏好设置仅保留退出系统；后台刷新复用现有 DOM，只更新变化字段，保留产品图、菜单、焦点与滚动。配色自动使用 0107 中相互校验的型号和子型号查询华为官方配置，仅发送公开型号代号，不发送设备地址或序列号；资源缺失时默认展示黑色并标注“黑色（默认）”；已连接耳机和设备卡片优先展示。配色与取消配对的实机验收由用户完成。实现依据与验收边界见 [UI-DEVICE-MANAGER.md](docs/UI-DEVICE-MANAGER.md)。

仓库只保存源码、测试和必要项目资料。设备诊断、个人运行记录、安装包、截图与构建缓存均被忽略。独立上游源码副本未打包或提交。

2026-10-22 追补：实测修复 Studio 单字节型号码的配色解析，黑/金精确配色可离线识别。设备枚举缺项不再丢弃已读取记录；新增连接模块独立刷新和可见窗口定时局部更新，缺项不作为取消配对成功证据。噪声控制使用关闭/透传/降噪三枚图标入口。应用图标采用选定蓝白耳机 v12，PNG/ICO、托盘、侧栏与 favicon 同步更新。
