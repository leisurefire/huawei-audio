import type {IconName} from '../icons.ts';

const icons:Record<string,IconName>={
 eq:'sliders',auto_pause:'wear',dual:'multipoint',dual_enabled:'multipoint',
 latency:'latency',low_latency:'latency',quality:'quality',swipe:'swipe',
 double_left:'tap',double_right:'tap',triple_left:'tap',triple_right:'tap',
 long_left:'hold',long_right:'hold',anc_mode:'anc',anc_level:'anc',
};
export function settingIcon(key:string):IconName {return icons[key]??'settings';}
