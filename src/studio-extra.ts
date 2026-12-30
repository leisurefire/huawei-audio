import {localizeDiagnostic} from './diagnostic-copy.ts';
import {localizedLabels,t} from './i18n.ts';
import {escapeHtml as esc} from './ui/html.ts';
import {settingRow} from './ui/setting-row.ts';
import {settingIcon} from './ui/setting-icons.ts';
import {numericSelectControl} from './setting-control.ts';
import type {Setting} from './features.ts';

export type StudioExtra={key:string;fields:Record<string,number[]>;controls:Setting[];error:string|null;feedback?:string;confirmed?:boolean;notice?:string|null;preferred_tag?:number|null;original?:Record<string,number>;ancDrafts?:Record<string,string[]>};
export const ancCycleChoices=localizedLabels({off:'studio_extra.3fd47edce4',anc:'studio_extra.e6e3a4abdb',awareness:'studio_extra.b3616f5d0d'});
const ancCombinations:Record<number,readonly string[]>={1:['off','anc'],2:['off','anc','awareness'],3:['anc','awareness'],4:['off','awareness']};
export function ancCycleModes(code:number|null|undefined):string[]{return [...(ancCombinations[code??-1]??[])]}
export function ancCycleChannel(state:StudioExtra|undefined):Setting|undefined{
 if(!state||state.error)return;
 const tags=[String(state.preferred_tag??1),'1','2'];
 return tags.map(tag=>state.controls.find(c=>c.key===tag)).find(c=>c?.value!=null&&ancCycleModes(c.value).length>0&&c.options.includes(c.value));
}
export function ancCycleCode(modes:readonly string[]):number|undefined{
 if(new Set(modes).size!==modes.length)return;
 return Object.keys(ancCombinations).map(Number).find(code=>ancCombinations[code].length===modes.length&&ancCombinations[code].every(mode=>modes.includes(mode)));
}
export function ancCycleSelection(state:StudioExtra,tag:string):string[]{return [...(state.ancDrafts?.[tag]??ancCycleModes(state.controls.find(c=>c.key===tag)?.value))]}
export function ancCycleTarget(state:StudioExtra|undefined,tag:string):number|undefined{
 if(!state||state.key!=='anc_cycle'||state.error)return;
 const c=state.controls.find(c=>c.key===tag),code=ancCycleCode(ancCycleSelection(state,tag));
 return c?.value!=null&&ancCycleModes(c.value).length>0&&c.options.includes(c.value)&&code!==undefined&&c.options.includes(code)&&code!==c.value?code:undefined;
}
function nextAncSelection(current:string[],mode:string,checked:boolean,control:Setting):string[]|undefined{
 if(current.includes(mode)===checked)return;
 const next=checked?[...current,mode]:current.filter(value=>value!==mode);
 const code=ancCycleCode(next);
 if(code!==undefined&&control.options.includes(code))return next;
}
export function editAncCycle(states:StudioExtra[],tag:string,mode:string,checked:boolean):StudioExtra[]{
 if(!Object.hasOwn(ancCycleChoices,mode))return states;
 return states.map(state=>{
  const c=state.controls.find(c=>c.key===tag);
  if(state.key!=='anc_cycle'||state.error||c?.value==null||!ancCycleModes(c.value).length||!c.options.includes(c.value))return state;
  const modes=nextAncSelection(ancCycleSelection(state,tag),mode,checked,c);
  if(!modes)return state;
  return {...state,ancDrafts:{...state.ancDrafts,[tag]:modes}};
 });
}
function ancCycleControl(state:StudioExtra,c:Setting,disabled:boolean):string{
 const id=`studio-extra-anc_cycle-${c.key}`,modes=ancCycleSelection(state,c.key);
 const options=Object.entries(ancCycleChoices).map(([mode,label])=>{
  const checked=modes.includes(mode);
  const locked=disabled||!nextAncSelection(modes,mode,!checked,c);
  return `<label><input id="${id}-${mode}" type="checkbox" data-studio-anc-mode="${mode}" data-studio-extra-tag="${esc(c.key)}" ${checked?'checked':''} ${locked?'disabled':''}><span>${label}</span></label>`;
 }).join('');
 return `<fieldset id="${id}" class="studio-anc-cycle" tabindex="-1" aria-describedby="studio-anc-status" ${disabled?'disabled':''}><legend class="visually-hidden">${t('studio_extra.2914af822a')}</legend><div class="studio-anc-options">${options}</div></fieldset>`;
}
export const studioExtraSources:Record<string,string>=localizedLabels({anc_cycle:'studio_extra.7d09c25182',double:'studio_extra.72032536fd',long:'studio_extra.1ce33a472f',triple:'studio_extra.07e742ff65',swipe:'studio_extra.f05eff3514',latency:'studio_extra.7e8dacb43c',quality:'studio_extra.f16a9c0ad3',language:'studio_extra.ec2105e836'});
const primary=['double','long'];
export function extraOption(key:string,tag:string,value:number):string{
 if(key==='double'&&tag!=='4'&&(value===3||value===4))return t('studio_extra.2335d998c2', {p0: value===3?t('studio_extra.d41e949961'):t('studio_extra.33aaf56b23'), p1: value});
 if(key==='long'){
  const reference:Record<number,string>={0:t('studio_extra.357c8b7131'),10:t('studio_extra.d41e949961'),18:t('studio_extra.36e4e1ec68'),19:t('studio_extra.292ec3ce25'),255:t('studio_extra.3fd47edce4')};
  return tag!=='4'&&value in reference?t('studio_extra.95bd5d2428', {p0: reference[value], p1: value}):t('studio_extra.bccb4e8cd1', {p0: value});
 }
 const map:Record<number,string>=key==='anc_cycle'?{1:t('studio_extra.7734a0129e'),2:t('studio_extra.005d2a2a27'),3:t('studio_extra.fa4179783b'),4:t('studio_extra.86f7d2a982')}:key==='quality'?{0:t('studio_extra.5311354b9b'),1:t('studio_extra.89398242e8')}:key==='latency'?{0:t('studio_extra.3fd47edce4'),1:t('studio_extra.8da97ddda9')}:key==='swipe'?{0:t('studio_extra.16bbbad0dd'),255:t('studio_extra.3fd47edce4')}:tag==='4'?{0:t('studio_extra.ec6ed6ed89'),255:t('studio_extra.3fd47edce4')}:{0:t('studio_extra.357c8b7131'),1:t('studio_extra.f03e2b5312'),2:t('studio_extra.33aaf56b23'),7:t('studio_extra.eecdc85924'),255:t('studio_extra.3fd47edce4')};
 return value in map?`${map[value]} (${value})`:t('studio_extra.14a49857ad', {p0: value});
}
export function mergeStudioExtra(states:StudioExtra[],update:StudioExtra):StudioExtra[]{
 if(update.key==='anc_cycle')return [...states.filter(s=>s.key!==update.key),{...update,original:undefined,ancDrafts:undefined}];
 const original={...states.find(s=>s.key===update.key)?.original};
 // Keep the first actionable value for this connection, not the last readback.
 // Restoring it is always an explicit, fresh-checked single-channel write.
 for(const c of update.controls)if(original[c.key]===undefined&&c.value!=null&&c.options.includes(c.value))original[c.key]=c.value;
 return [...states.filter(s=>s.key!==update.key),{...update,original,ancDrafts:undefined}];
}
export function invalidateStudioExtra(states:StudioExtra[],key:string,error:string):StudioExtra[]{return mergeStudioExtra(states,{key,fields:{},controls:[],error})}
export function syncStudioAnc(states:StudioExtra[],update:StudioExtra):StudioExtra[]{
 if(update.key!=='anc_cycle')return states;
 const old=states.find(s=>s.key==='anc_cycle'),unchanged=old&&!old.error&&!update.error&&JSON.stringify(old.fields)===JSON.stringify(update.fields);
 const next=mergeStudioExtra(states,update);
 return next.map(s=>s.key!=='anc_cycle'?s:unchanged?{...s,ancDrafts:old.ancDrafts,feedback:old.feedback,confirmed:old.confirmed,preferred_tag:old.preferred_tag}:s);
}
export function restoreStudioExtraValue(state:StudioExtra|undefined,tag:string):number|undefined{
 if(state?.key==='anc_cycle')return;
 const value=state?.original?.[tag],control=state?.controls.find(c=>c.key===tag);
 return !state?.error&&value!==undefined&&control?.value!=null&&control.value!==value&&control.options.includes(value)&&control.options.includes(control.value)?value:undefined;
}
function extraItem(key:string,states:StudioExtra[],busy:boolean,connected:boolean,pending?:string):string{
 const label=studioExtraSources[key],state=states.find(s=>s.key===key),working=pending===key;
 const heading=settingRow({label,icon:settingIcon(key),description:working?t('studio_extra.1fcce1cdd9'):state?.error?undefined:key==='anc_cycle'?(state?.confirmed?t('studio_extra.a28ae29d5f'):state?t('studio_extra.a514ff5d63'):t('studio_extra.f00f101e68')):state?.feedback?t('studio_extra.4b8f63ec73'):state?t('studio_extra.f31f5a7e82'):t('studio_extra.1628fa411f'),readOnly:true,content:`<button id="studio-extra-read-${key}" data-studio-extra-read="${key}" ${busy||!connected?'disabled':''}>${working?t('studio_extra.d3d21191f3'):state?t('studio_extra.df7392cc96'):t('studio_extra.534cb3fa8f')}</button>`});
 const guidance:Record<string,string>={
  anc_cycle:t('studio_extra.d4021873a8'),
  double:t('studio_extra.6b8618cc5c'),
  long:t('studio_extra.232528c6de'),
 };
 const visibleControls=key==='anc_cycle'?[ancCycleChannel(state)].filter((c):c is Setting=>!!c):(state?.controls??[]);
 const controls=visibleControls.filter(c=>c.value!=null).map(c=>{
  const title=['double','triple','long','anc_cycle'].includes(key)?`${label} · ${c.key==='4'?t('studio_extra.3d5b23d1a1'):t('studio_extra.93cc308a00', {p0: c.key})}`:label;
  const options=Object.fromEntries(c.options.map(v=>[v,extraOption(key,c.key,v)]));
  if(c.value!=null&&!(c.value in options))options[c.value]=extraOption(key,c.key,c.value);
  const enabled=c.value!=null&&c.options.includes(c.value)&&c.options.length>1,id=`studio-extra-${key}-${c.key}`;
  const original=state?.original?.[c.key],restore=restoreStudioExtraValue(state,c.key);
  const row=key==='anc_cycle'?ancCycleControl(state!,c,busy||!connected||!enabled):settingRow({label:title,controlId:id,description:enabled?t('studio_extra.cd8d3962ae'):t('studio_extra.350e05c359'),content:numericSelectControl({id,label:title,describedBy:`${id}-description`,value:c.value,options,disabled:busy||!connected||!enabled,data:{'studio-extra':key,'studio-extra-tag':c.key}})});
  return `<div>${row}${original!==undefined?`<div class="studio-extra-original"><small>${t('studio_extra.be61b2d54f', {p0: esc(extraOption(key,c.key,original))})}</small>${restore!==undefined?`<button id="${id}-restore" data-studio-extra-restore="${key}" data-studio-extra-tag="${c.key}" ${busy||!connected?'disabled':''}>${t('studio_extra.41d169fb34')}</button>`:''}</div>`:''}</div>`;
 }).join('');
 const absent=key==='anc_cycle'?[]:(state?.controls??[]).filter(c=>c.value==null).map(c=>c.key==='4'?t('studio_extra.6ca4add2e1'):t('studio_extra.93cc308a00', {p0: c.key}));
 const languages=key==='language'&&state?.fields['3']?new TextDecoder().decode(new Uint8Array(state.fields['3'])):'';
 return `<div class="studio-extra-item">${heading}${guidance[key]?`<p class="muted">${guidance[key]}</p>`:''}${state?.feedback?`<p class="setting-feedback" role="status">${esc(localizeDiagnostic(state.feedback))}</p>`:''}${controls}${absent.length?`<p class="muted">${t('studio_extra.6ccb6c9176', {p0: esc(absent.join(t('common.listSeparator')))})}</p>`:''}${key==='long'?`<details class="diagnostics"><summary>${t('studio_extra.b808bb8653')}</summary><p>${t('studio_extra.099ae8b0e3')}</p><p>${t('studio_extra.a8bc40cc56')}</p></details>`:''}${key==='language'&&state&&!state.error?`<p class="muted">${t('studio_extra.281fcef48b', {p0: languages?t('studio_extra.a563282f94', {p0: esc(languages)}):t('studio_extra.5f8a166faa')})}</p>`:''}${state&&Object.keys(state.fields).length?`<details class="diagnostics"><summary>${t('studio_extra.062c458825', {p0: esc(label)})}</summary><pre>${esc(JSON.stringify(state.fields,null,2))}</pre></details>`:''}</div>`;
}
export function studioAncCard(states:StudioExtra[],busy:boolean,connected:boolean,pending?:string,refreshing=false){
 const state=states.find(s=>s.key==='anc_cycle'),control=ancCycleChannel(state),working=pending==='anc_cycle';
 const status=!connected?t('studio_extra.202665367e'):!state?t(refreshing?'studio_extra.86b6d0d630':'studio_extra.ancUnavailable'):'';
 return `<section class="card feature-card" id="studio-anc-settings" aria-busy="${working}"><div class="section-heading studio-anc-heading"><h2>${t('studio_extra.7d09c25182')}</h2></div>${control?ancCycleControl(state!,control,busy||!connected):''}<p id="studio-anc-status" class="muted studio-anc-status" role="status">${status}</p></section>`;
}
export function studioExtraCards(states:StudioExtra[],busy:boolean,connected:boolean,pending?:string,refreshing=false){
 return `${studioAncCard(states,busy,connected,pending,refreshing)}<section class="card feature-card" id="studio-interaction"><h2>${t('studio_extra.50b6cc6787')}</h2><p class="muted">${t('studio_extra.80264f06fb')}</p>${primary.map(key=>extraItem(key,states,busy||refreshing,connected,pending)).join('')}</section><section class="card feature-card" id="studio-extras"><h2>${t('studio_extra.e0a178d3fe')}</h2><p class="muted">${t('studio_extra.754b9800e4')}</p>${Object.keys(studioExtraSources).filter(key=>key!=='anc_cycle'&&!primary.includes(key)).map(key=>extraItem(key,states,busy||refreshing,connected,pending)).join('')}</section>`;
}
export function demoStudioExtra(key:string):StudioExtra{
 const values=key==='language'?[]:key==='swipe'?['1']:key==='latency'||key==='quality'?['2']:key==='anc_cycle'?['1','2']:['1','2','4'];
 const fields:Record<string,number[]>=key==='language'?{3:[122,104,45,67,78,44,101,110,45,85,83]}:{};
 const controls=values.map(tag=>{const options=key==='long'&&tag==='4'?[]:key==='swipe'?[0,255]:key==='latency'||key==='quality'?[0,1]:key==='anc_cycle'?[1,2,3,4]:tag==='4'?[0,255]:key==='long'?[0,1,2,3,4,5,6,7,8,9,10]:[0,1,3,4,255];const value=key==='anc_cycle'?3:options[0]??null;if(value!=null)fields[tag]=[value];return {key:tag,value,options,raw:{},error:null}});
 if(['double','triple','long'].includes(key))fields['3']=controls[0].options;
 return {key,fields,controls,error:null};
}
