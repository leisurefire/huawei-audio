import rows from './device-profiles.json' with {type:'json'};
export type DeviceKind='freeclip'|'studio'|'buds3'|'buds4i'|'buds5i'|'buds6i'|'budspro'|'budspro2'|'budspro3'|'budspro4'|'budspro5'|'budsse'|'budsse2'|'budsse4'|'freeclip2'|'lacepro'|'lacepro2'|'buds4e'|'buds5'|'buds6'|'buds7'|'buds7i'|'freearc'|'eyewear'|'eyewear2'|'eyewear3'|'freeclip2collector';
export type DeviceForm='buds'|'clip'|'hook'|'neckband'|'headband'|'glasses';
export type DeviceProfile={kind:DeviceKind;display_name?:string;names:string[];port:number;form:DeviceForm;model:string|null;settle_ms:number;features:string[];resource_ids:string[];source:string;anc_modes?:Record<string,string>;anc_levels?:Record<string,string>;awareness_levels?:Record<string,string>;eq_presets?:Record<string,string>;double_actions?:Record<string,string>;triple_actions?:Record<string,string>;swipe_actions?:Record<string,string>};
export const deviceProfiles=rows as unknown as readonly DeviceProfile[];
export function profileFor(kind:string|undefined){return deviceProfiles.find(p=>p.kind===kind)}
/** User-reported model acceptance, separate from live identity/write authorization. */
export function acceptanceFor(kind:string|undefined){return kind==='freeclip2'?{label:'已通过用户实机验收',detail:'2026-10-26 用户反馈：基本功能与颜色识别正常。',connectionNote:'华为电脑管家同时运行可能占用蓝牙控制通道（WSA 10048）；遇到此问题请先退出电脑管家，再重试。'}:null}
export function formFor(kind:string|undefined):DeviceForm{return profileFor(kind)?.form??'buds'}
export function isExtended(kind:string|undefined){return kind!=='freeclip'&&kind!=='studio'&&!!profileFor(kind)}
export function isDeviceKind(kind:string|null):kind is DeviceKind{return !!kind&&!!profileFor(kind)}
export function batterySlots(kind:string|undefined):{label:string;index:number}[]{
 const form=formFor(kind);
 if(form==='headband'||form==='neckband')return [{label:'耳机',index:0}];
 if(form==='glasses')return [{label:'总体',index:0},{label:'左镜腿',index:1},{label:'右镜腿',index:2}];
 return [{label:'总体',index:0},{label:'左耳',index:1},{label:'右耳',index:2},{label:'充电盒',index:3}];
}
