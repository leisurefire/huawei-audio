# UI 组件复用约定

前端沿用 TypeScript、HTML 字符串模板与 DOM 协调，不增加运行框架。新功能先组合已有组件，再扩展业务页面；组件不调用 Tauri，不读取全局设备状态，也不决定设备写入权限。

## 模块职责

| 模块 | 职责 |
| --- | --- |
| `src/ui/html.ts` | 文本与属性值转义；属性名只来自开发者定义 |
| `src/ui/controls.ts` | 选择框、原生开关的语义、标签、禁用状态和数据属性 |
| `src/ui/setting-row.ts` | 设置行的标题、说明、图标、标签关联、只读与等待状态 |
| `src/ui/setting-icons.ts` | 跨机型设置项的统一图标映射 |
| `src/ui/setting-copy.ts` | 跨机型功能的简短说明，不推测未知设备值的语义 |
| `src/ui/device-sections.ts` | 设备摘要、电量区与设备信息区 |
| `src/ui/peer-dialog.ts`、`src/ui/dialog.css` | 设备详情与确认共用的标题、关闭入口、可滚动正文和主题样式 |
| `src/setting-control.ts` | 设备枚举到 UI 的适配；保留明确的二元键、未知值和滑动开关反向编码 |
| `src/components.ts` | 统一挂载及更新入口 `enhanceControls(root)` |
| `src/ui/select-menu.ts` | 下拉菜单、键盘导航、焦点、顶层浮层与监听器清理 |
| `src/ui/range.ts`、`src/ui/segmented.ts` | 滑块进度和分段键盘导航，不覆盖业务事件处理器 |
| `src/tokens.css` | 颜色、字体、圆角、控件尺寸和设置行尺寸 |
| `src/ui/styles.css` | 产品页与组件验收页共用的样式入口及加载顺序 |
| `src/ui/select.css`、`src/ui/switch.css` | 选择框与开关样式的唯一组件定义 |
| `src/ui/loading.ts`、`src/ui/loading.css` | 共用星环、可访问加载状态、设置等待标记；中性灰／白配色 |
| `src/ui/feedback.ts`、`src/ui/feedback.css` | 中性说明、警告、错误和通知状态共用的语义图标、背景与文字层级 |

FreeClip、Studio、扩展机型和通知偏好共用 `settingRow`。所有设备页共用 `deviceSummary` / `deviceInformation`。机型能力判断和命令绑定继续留在业务模块；组件不把任意两个选项当成开关。

## 新增设置项

```ts
const control = switchControl({
 id: 'notification-pref-connected',
 label: '设备连接',
 describedBy: 'notification-pref-connected-description',
 checked: prefs.connected,
 data: {'notification-preference': 'connected'},
});
const html = settingRow({
 label: '设备连接',
 description: '连接耳机时显示通知',
 controlId: 'notification-pref-connected',
 content: control,
});
```

`label`、`description`、选项文本和属性值自动转义。`content` 是组件生成的可信 HTML；设备名称、错误和固件等外部文本先经过 `escapeHtml`。`data` 的键、组件类名和属性名由代码定义，不直接使用设备响应生成。

可操作设置行使用 `label` 和稳定的 `controlId`；只读行使用 `readOnly: true`，生成 `div`。同一页面的 ID 必须唯一，保持现有 `data-*` 命令路由。未知、只读、断开和等待状态由业务调用方传入，展示层不补造能力。

有说明的设置行会生成 `${controlId}-description`。直接组合控件时用 `describedBy` 指向该 ID；通过 `settingControl` 生成控件时，把同一说明传入末尾的可选参数。没有说明时不添加悬空关联。设备设置与偏好设置共用 `settings-layout.css` 的层级，不为单个页面复制行样式。

DOM 更新后调用 `enhanceControls()`。它可重复调用，不重复包裹选择框、不叠加监听器，也不覆盖 `oninput` / `onkeydown`。选项或选中值更新会关闭过期菜单；移除或禁用触发器时释放浮层和临时监听器。没有选项或全部禁用时不能提交。

菜单入口滚出祖先容器时关闭浮层，不提交尚未确认的候选值。设备弹窗由 `peerDialog` 生成外框，调用方仅传入名称、可信正文和可选说明 ID；设备操作、确认状态与焦点恢复留在业务协调层。弹窗正文使用 `.sheet-body` 滚动，关闭按钮不随正文滚出视区。

## 样式与验收

两个入口只导入 `src/ui/styles.css`；验收页再加载自己的网格布局。颜色使用语义 token，开关轨道和滑块尺寸不在业务页面单独定义。原生 checkbox 开关与设备详情中的命令按钮开关共用尺寸和位移，但保留各自 `change` / `click` 绑定契约。

未知进度统一使用 `starRing` / `loadingStatus`，不以品牌蓝表示加载。普通场景使用 `--loading-color`，主按钮内使用 `--on-blue`；小／中／大尺寸共用同一 3D 轨道、浮动和连续等宽拖尾。整体透明度在父级合成，不能把半透明颜色直接用于渐变叠层。颜色映射及官方参考见 [主题配色记录](DARK-THEME.md)。

加载覆盖：设备扫描／重连、各机型首次读取与刷新、设置行和控制中心音效操作、设备连接列表刷新、设备详情中的连接／断开／优先／自动连接／取消配对、通知状态查询及测试提交。只有请求执行中才显示动画；“尚未读取”“等待事件”和失败后等待下次自动刷新不表示进行中。设备断开后清除对应加载反馈；操作弹窗保持到结果返回。`tests/loading.spec.ts` 使用可挂起的本地模拟响应检查成功、失败和断开时的生命周期，不操作真实设备。

加载按钮应标记 `aria-busy`，避免禁用样式再次降低星环透明度。重连卡片也遵守同一规则；不能为某个加载入口复制 SVG 或修改全局轨道尺寸。小尺寸使用 20px 参数组，不缩放大尺寸动画。加载回归同时检查实际遮罩引用、拖尾结构、主题颜色和祖先透明度。

下拉菜单默认左对齐触发器，间距 8px，默认最小宽度 224px；降噪等级的小型菜单保留 160px 适配，所有菜单都避让窗口边缘。鼠标悬停使用中性色叠加，键盘导航显示焦点描边，选中状态保留勾号。浮层使用浅深主题成对的半透明背景与背景模糊；减少透明度或高对比模式回退到实色。

普通环境说明使用 `.banner[data-tone=neutral]`，需用户处理的警告使用 `.banner[data-tone=warning]`，失败使用 `.error`。`enhanceControls` 同时调用幂等的 `enhanceFeedback`；语义图标采用官方一级/二级警示色，正文沿用主文字色，不能只靠颜色表达状态。通知权限沿用业务提供的 `data-tone`，不在装饰层推断权限。

`components.html` 直接使用产品的 `selectControl`、`switchControl`、`settingRow` 与交互增强器，展示默认、悬停、按下、焦点、禁用、选中及浅深主题。滑块仍是独立样例。

修改共享组件后运行 `npm test`、`npm run build`，以及组件、设置页、Studio、扩展机型、通知、滚动和焦点相关 Playwright 回归。新增生命周期覆盖在 `tests/ui-components.spec.ts`，枚举与转义边界覆盖在 `tests/ui-components.test.ts`。浏览器测试不能代替安装版、系统通知或真实耳机验收。
