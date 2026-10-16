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

- 设备页、托盘、控制中心、通知开关、浅深主题、键盘操作及关闭取消/隐藏/退出。
- FreeClip 身份、电量、EQ及能力驱动控制；当前长按和滑动只读，初代不提供ANC。
- 双击/三击只开放设备返回的已知动作；双设备操作要求有效能力和最新状态，写后重新读取确认。禁止删除配对。
- 写入最多一次，失败不自动重复或回滚。操作锁覆盖多个控制会话，超时会话不可复用。
- Studio 的电量、EQ、ANC及其他控制仍待实体设备验证，保持禁用。
- 新增手势/双设备写入、真实通知投递与点击激活仍未实机验收；模拟测试通过不代表硬件验证通过。

协议与架构见 [ARCHITECTURE.md](docs/ARCHITECTURE.md)。视觉设计见 [DESIGN.md](docs/DESIGN.md)，图标说明见 [ICONS.md](docs/ICONS.md)，产品图来源见 [SOURCES.txt](public/products/SOURCES.txt)。设计参考 HarmonyOS 电脑界面，不标称为特定版本的官方复刻。

仓库只保存源码、测试和必要项目资料。设备诊断、个人运行记录、安装包、截图与构建缓存均被忽略。独立上游源码副本未打包或提交。
