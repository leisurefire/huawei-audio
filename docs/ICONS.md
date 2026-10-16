# 原创图标与官方参考

应用资产为 src/icons.ts 的独立24单位几何路径，未从官方字体导出轮廓。统一线性家族、圆端点/转角，选中以颜色与背景表达，禁用降低透明度；原生窗口按钮由Windows绘制。

官方实际形态参考来自 https://developer.huawei.com/consumer/cn/design/harmonyos-symbol/ ，字体与映射仅存放 evidence/symbol-reference，不在public/dist内。公开下载不等于确认Windows再分发许可，未接受新条款或登录。

| 应用语义 | 对照的官方Symbol |
|---|---|
| 蓝牙 | bluetooth U+F0254 |
| 电池 | battery U+F011A |
| 音量 | speaker_wave_2 U+F0048 |
| 设置 | gearshape U+F0020 |
| 刷新 | arrow_clockwise U+F00C7 |
| 展开选择 | chevron_down U+F00DB |
| 通知 | bell U+F01D5 |
| 外观主题 | sun_max U+F0050 / moon U+F002E |
| 设备导航 | headphones_fill U+F0672，应用采用独立线性版本 |

官方参考图已实际渲染查看 official-symbol-board.png。修正了齿轮中心、扬声器与麦克风光学尺寸，电池去掉容易被误解为满电的填充线，刷新改为单圆弧。FreeClip产品形态使用官方产品图片，不将头戴耳机Symbol冒称FreeClip外形。
