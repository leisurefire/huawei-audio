/** Short explanations shared by device layouts; unknown protocol values stay unnamed. */
const descriptions:Record<string,string>={
 auto_pause:'摘下后自动暂停播放',
 dual:'允许同时连接两台设备，播放切换由耳机处理',
 dual_enabled:'允许同时连接两台设备，播放切换由耳机处理',
 latency:'减少声音与画面的延迟，实际效果取决于连接设备',
 low_latency:'减少声音与画面的延迟，实际效果取决于连接设备',
 quality:'在连接稳定性与音质之间选择偏好',
 swipe:'开启后可通过滑动调节音量',
 eq:'选择适合当前内容的声音风格',
};

export function settingDescription(key:string):string|undefined{return descriptions[key]}
export const freeclipEqDescription='选择声音风格；数字命名的预设暂未确认含义';
