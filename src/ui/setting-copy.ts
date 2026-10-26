/** Short explanations shared by device layouts; unknown protocol values stay unnamed. */
const descriptions:Record<string,string>={
 auto_pause:'摘下后自动暂停播放',
 dual:'允许同时连接两台设备，播放切换由耳机处理',
 dual_enabled:'允许同时连接两台设备，播放切换由耳机处理',
 latency:'减少声音与画面的延迟，实际效果取决于连接设备',
 low_latency:'减少声音与画面的延迟，实际效果取决于连接设备',
 quality:'在连接稳定性与音质之间选择偏好',
 swipe:'开启后可通过滑动调节音量',
 spatial_mode:'待实机验证；头部跟踪与固定模式的听感需实际确认',
 spatial_scene:'待实机验证；选择空间音频的场景效果',
 head_motion_enabled:'待实机验证；通过点头或摇头处理来电',
 head_motion_nod:'待实机验证；来电时点头执行的动作',
 head_motion_shake:'待实机验证；来电时摇头执行的动作',
 noisy_volume:'待实机验证；嘈杂环境下的音量增强',
};

export function settingDescription(key:string):string|undefined{return descriptions[key]}
export const freeclipEqDescription='数字命名的预设暂未确认含义';
