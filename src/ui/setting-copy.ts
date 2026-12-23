import {localizedLabels,t} from '../i18n.ts';
/** Short explanations shared by device layouts; unknown protocol values stay unnamed. */
const descriptions:Record<string,string>=localizedLabels({
 latency:'setting_copy.ed7a2eefb5',
 low_latency:'setting_copy.ed7a2eefb5',
 quality:'setting_copy.3a0ef7a1e5',
 swipe:'setting_copy.e0d72354a4',
 spatial_mode:'setting_copy.7ef3df17e7',
 spatial_scene:'setting_copy.dd20ed43b0',
 head_motion_enabled:'setting_copy.82e48aedc0',
 head_motion_nod:'setting_copy.fc4534ef6f',
 head_motion_shake:'setting_copy.a6142c6913',
 noisy_volume:'setting_copy.2c904ee7e8',
});

export function settingDescription(key:string):string|undefined{return descriptions[key]}
export function freeclipEqDescription(){return t('setting_copy.3b96342461')}
