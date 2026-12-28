import {t} from './i18n.ts';
import rows from './device-profiles.json' with {type:'json'};
export type DeviceKind='freeclip'|'studio'|'buds3'|'buds4i'|'buds5i'|'buds6i'|'budspro'|'budspro2'|'budspro3'|'budspro4'|'budspro5'|'budsse'|'budsse2'|'budsse4'|'freeclip2'|'lacepro'|'lacepro2'|'buds4e'|'buds5'|'buds6'|'buds7'|'buds7i'|'freearc'|'eyewear'|'eyewear2'|'eyewear3'|'freeclip2collector'|'choicex5'|'choicex5pro';
export type DeviceForm='buds'|'clip'|'hook'|'neckband'|'headband'|'glasses';
export type DeviceProfile={kind:DeviceKind;display_name?:string;names:string[];port:number;form:DeviceForm;model:string|null;settle_ms:number;features:string[];resource_ids:string[];source:string;anc_modes?:Record<string,string>;anc_levels?:Record<string,string>;awareness_levels?:Record<string,string>;eq_presets?:Record<string,string>;double_actions?:Record<string,string>;triple_actions?:Record<string,string>;swipe_actions?:Record<string,string>};
export const deviceProfiles=rows as unknown as readonly DeviceProfile[];
const byKind=new Map<string,DeviceProfile>(deviceProfiles.map(p=>[p.kind,p]));
export function profileFor(kind:string|undefined){return kind===undefined?undefined:byKind.get(kind)}
/** User-reported model acceptance, separate from live identity/write authorization. */
export function acceptanceFor(kind:string|undefined){return kind==='freeclip2'?{label:t('catalog.e48df758cf'),detail:t('catalog.dffb6db2f9'),connectionNote:t('catalog.0a67fd5015')}:null}
export function formFor(kind:string|undefined):DeviceForm{return profileFor(kind)?.form??'buds'}
export function isExtended(kind:string|undefined){return kind!=='freeclip'&&kind!=='studio'&&!!profileFor(kind)}
export function isDeviceKind(kind:string|null):kind is DeviceKind{return !!kind&&!!profileFor(kind)}
export function batterySlots(kind:string|undefined):{label:string;index:number}[]{
 const form=formFor(kind);
 if(form==='headband'||form==='neckband')return [{label:t('catalog.1bc009fa87'),index:0}];
 if(form==='glasses')return [{label:t('catalog.237b9d64d8'),index:0},{label:t('catalog.ef646657bb'),index:1},{label:t('catalog.f4b34216c6'),index:2}];
 return [{label:t('catalog.237b9d64d8'),index:0},{label:t('catalog.d0b4e02237'),index:1},{label:t('catalog.ebb778c56e'),index:2},{label:t('catalog.1bcdbd79bf'),index:3}];
}
