import {localizeDiagnostic} from './diagnostic-copy.ts';
import {localizedLabels,t,localizeMetadata} from './i18n.ts';
import {starRing,loadingStatus} from './ui/loading.ts';
import {profileFor,acceptanceFor,type DeviceKind} from './catalog.ts';
import {settingControl} from './setting-control.ts';
import {deviceIcon} from './devices.ts';
import {escapeHtml as esc} from './ui/html.ts';
import {settingDescription} from './ui/setting-copy.ts';
import {peerDialog} from './ui/peer-dialog.ts';
import {settingRow} from './ui/setting-row.ts';
import {settingIcon} from './ui/setting-icons.ts';
import {glyph} from './icons.ts';
import {peerStateLabel,type Peer} from './features.ts';
import type {Reading} from './model.ts';

export type SupportedState={key:string;fields:Record<number,number[]>;error:string|null};
export type SupportedControl={key:string;value:number|null;options:number[]};
export type SupportedSnapshot={reading:Reading;states:SupportedState[];peers:Peer[];peers_complete:boolean;peers_error:string|null;controls:SupportedControl[];identity_verified:boolean};
export type SupportedUpdate={state:SupportedState;controls:SupportedControl[];sampled:number};
export const supportedLabels:Record<string,string>=localizedLabels({anc:'supported.19a47d08cf',anc_mode:'supported.1f54325877',anc_level:'supported.850baa0b59',eq:'supported.5e9d80d0e3',auto_pause:'setting.pauseWhenRemoved',dual:'setting.connectTwoDevices',latency:'supported.7e8dacb43c',quality:'supported.f16a9c0ad3',double:'supported.0d1aec8ebf',triple:'supported.5d9c2f8b3f',long:'supported.aa79a41519',swipe:'supported.c165a976a1',power:'supported.049aff473e',language:'supported.e48cf984ec',double_left:'supported.8e53b913b1',double_right:'supported.2296fa6ae1',triple_left:'supported.eb4746d22d',triple_right:'supported.9352a93281',spatial:'supported.e2b0dbf4c8',spatial_mode:'supported.8ff463c135',spatial_scene:'supported.94bb3483db',head_motion:'supported.7f741dd064',head_motion_enabled:'supported.85e727b0f5',head_motion_nod:'supported.0b331b7a99',head_motion_shake:'supported.cb1fec7915',noisy_volume:'supported.f570a608d0'});
export const clip2Sources=['spatial','head_motion','noisy_volume'] as const;
export function sourceKey(key:string){return key.startsWith('spatial_')?'spatial':key.startsWith('head_motion_')?'head_motion':key.startsWith('anc_')?'anc':key.startsWith('double_')?'double':key.startsWith('triple_')?'triple':key}

export function supportedLabel(kind:string,key:string){
 const form=profileFor(kind)?.form,label=supportedLabels[key]??t('supported.21c4908f06');
 return form==='glasses'?label.replace(t('supported.d0b4e02237'),t('supported.ef646657bb')).replace(t('supported.ebb778c56e'),t('supported.f4b34216c6')):label;
}
function mappedLabel(kind:string,key:string,value:number,mode?:number|null){
 const p=profileFor(kind) as unknown as Record<string,unknown>|undefined;
 const field=key==='eq'?'eq_presets':key==='anc_mode'?'anc_modes':key==='anc_level'?(mode===2?'awareness_levels':'anc_levels'):key.startsWith('double_')?'double_actions':key.startsWith('triple_')?'triple_actions':key==='swipe'?'swipe_actions':'';
 const map=p?.[field];
 if(map&&typeof map==='object'&&!Array.isArray(map)){const label=(map as Record<string,unknown>)[value];if(typeof label==='string')return localizeMetadata(label);}
 return null;
}
export function supportedOptionLabel(kind:string,key:string,value:number,mode?:number|null){
 if(kind==='freeclip2'){
  const options:Record<string,Record<number,string>>={spatial_mode:{0:t('supported.3fd47edce4'),1:t('supported.eb2db0bc55'),2:t('supported.d4b3f49cd2')},spatial_scene:{0:t('supported.844b8cc8df'),1:t('supported.5ffe7e537e'),2:t('supported.6a88149d67'),3:t('supported.553ba3f622')},head_motion_enabled:{0:t('supported.3fd47edce4'),1:t('supported.8da97ddda9')},head_motion_nod:{0:t('supported.1ee2ecd280'),1:t('supported.383cf0663e'),2:t('supported.49b626edba')},head_motion_shake:{0:t('supported.1ee2ecd280'),1:t('supported.383cf0663e'),2:t('supported.49b626edba')},noisy_volume:{0:t('supported.3fd47edce4'),1:t('supported.8da97ddda9')}};
  if(options[key])return options[key][value]??t('supported.64fc97f353', {p0: value});
 }
 const mapped=mappedLabel(kind,key,value,mode);if(mapped)return mapped;
 if(key==='anc_mode')return ({0:t('supported.c647e7d652'),1:t('supported.e6e3a4abdb'),2:t('supported.b3616f5d0d')} as Record<number,string>)[value]??t('supported.64fc97f353', {p0: value});
 if(key==='anc_level'&&mode===2)return ({1:t('supported.b3616f5d0d'),2:t('supported.45d665136f')} as Record<number,string>)[value]??t('supported.64fc97f353', {p0: value});
 if(['auto_pause','dual','latency'].includes(key))return value===0?t('supported.3fd47edce4'):value===1?t('supported.8da97ddda9'):t('supported.64fc97f353', {p0: value});
 if(key==='quality')return ({0:t('supported.d3f5215ce0'),1:t('supported.89398242e8')} as Record<number,string>)[value]??t('supported.64fc97f353', {p0: value});
 if(key==='swipe')return t('supported.322180d700', {p0: value});
 if(key.startsWith('double_')||key.startsWith('triple_'))return t('supported.322180d700', {p0: value});
 return t('supported.64fc97f353', {p0: value});
}
function single(state:SupportedState,tag:number){const values=state.fields[tag];return values?.length===1?values[0]:null}
export function stateValue(kind:string,state:SupportedState){
 if(state.error)return t('supported.251f5e8b56');
 if(state.key==='anc'){const raw=state.fields[1];return raw?.length===2?`${supportedOptionLabel(kind,'anc_mode',raw[1])}${raw[1]!==0?' · '+supportedOptionLabel(kind,'anc_level',raw[0],raw[1]):''}`:t('supported.81c0f23662')}
 if(['double','triple','long','swipe'].includes(state.key)){
  const l=single(state,1),r=single(state,2);if(l!==null||r!==null){const side=profileFor(kind)?.form==='glasses'?t('supported.486005b68e'):t('supported.6448195cd7');return t('supported.8d0aebfb1b', {p0: side, p1: l===null?t('supported.3b33079800'):supportedOptionLabel(kind,state.key==='swipe'?'swipe':state.key+'_left',l), p2: side, p3: r===null?t('supported.3b33079800'):supportedOptionLabel(kind,state.key==='swipe'?'swipe':state.key+'_right',r)});}
 }
 const value=single(state,['eq','latency','quality'].includes(state.key)?2:1);
 if(value!==null)return supportedOptionLabel(kind,state.key,value);
 return Object.keys(state.fields).length?t('supported.5c90cab436'):t('supported.461b1917e3');
}
export function supportedCards(kind:DeviceKind,s:SupportedSnapshot|undefined,busy:boolean,connected:boolean,peers:string,reading=false){
 const acceptance=acceptanceFor(kind);
 const detail=profileFor(kind)?.source==='honor-choice-spp'?t('catalog.choiceReadOnly'):t('supported.226588d664');
 const mode=s?.controls.find(c=>c.key==='anc_mode')?.value;
 const groups=[{name:t('supported.e3908bbbb9'),id:'supported-sound',keys:['anc','eq','quality','latency']},{name:t('supported.ce519b5266'),id:'supported-gestures',keys:['auto_pause','double','triple','long','swipe','power','language']},{name:t('supported.8d07216266'),id:'supported-connectivity',keys:['dual']}];
 if(kind==='freeclip2')groups.push({name:t('supported.e5ded2df45'),id:'supported-clip2-extras',keys:[...clip2Sources]});
 const cards=groups.map(group=>{
  const controls=(s?.controls??[]).filter(c=>group.keys.includes(sourceKey(c.key)));
  const states=(s?.states??[]).filter(state=>group.keys.includes(state.key)&&!controls.some(c=>sourceKey(c.key)===state.key));
  const extra=group.id==='supported-clip2-extras';
  if(!controls.length&&!states.length&&!extra)return '';
  const probe=extra?`<p class="muted">${t('supported.2d1a48d65e')}</p><div class="diagnostic-actions">${clip2Sources.map(key=>`<button data-clip2-probe="${key}" ${busy||reading||!connected||!s?.identity_verified?'disabled':''}>${t('supported.807c0b54a9', {p2: esc(supportedLabels[key])})}</button>`).join('')}</div>`:'';
  return `<section class="card feature-card supported-group" id="${group.id}"><h2>${group.name}</h2>${probe}${controls.map(c=>{
   const valid=c.value!==null&&Number.isInteger(c.value)&&c.options.includes(c.value),options=[...new Set(c.options)].filter(v=>Number.isInteger(v)&&v>=0&&v<=255);
   const label=supportedLabel(kind,c.key),value=c.value===null?t('supported.3b33079800'):supportedOptionLabel(kind,c.key,c.value,mode);
   if(!valid||!options.length)return settingRow({label,description:t('supported.04f486309c'),content:`<span class="state-value">${esc(value)}</span>`,readOnly:true,className:'supported-readonly'});
   return settingRow({label,description:settingDescription(c.key),icon:settingIcon(c.key),controlId:`supported-${c.key}`,content:settingControl('supported',c.key,label,c.value,Object.fromEntries(options.map(v=>[v,supportedOptionLabel(kind,c.key,v,mode)])),busy||!connected||!s?.identity_verified,settingDescription(c.key))});
  }).join('')}${states.map(state=>settingRow({label:supportedLabel(kind,state.key),description:state.error?(extra?t('supported.01dfd6f175'):t('supported.4ee08efdc7')):t('supported.04f486309c'),content:`<span class="state-value">${esc(stateValue(kind,state))}</span>`,readOnly:true,className:'supported-readonly'})).join('')}</section>`;
 }).join('');
 const failures=s?.states.filter(state=>state.error)??[];
 return `<section class="card feature-card compatibility-status" id="supported-overview"><div class="section-heading"><h2>${t('supported.71a31c4ed5')}</h2><button id="supported-probe" ${busy||reading||!connected?'disabled':''}>${reading?starRing()+t('supported.86b6d0d630'):s?t('supported.7814074f07'):t('supported.719629d821')}</button></div><p class="muted"><span class="validation-badge">${esc(acceptance?.label??t('supported.988b37d19b'))}</span> ${esc(acceptance?.detail??detail)}</p>${acceptance?`<p class="muted">${esc(acceptance.connectionNote)}</p>`:''}${!s?`<p class="muted">${reading&&connected?loadingStatus(t('supported.ab6bb29db4')):t('supported.f10cee99d7')}</p>`:!s.identity_verified?`<p class="muted">${t('supported.2af4e3f313')}</p>`:''}${s&&!s.states.length?`<p class="muted">${t('supported.cef5b477ee')}</p>`:''}${failures.length?`<p class="muted">${t('supported.187cdcd96a', {p0: failures.length})}</p><details class="diagnostics"><summary>${t('supported.334ebb3f2d')}</summary>${failures.map(state=>`<p>${t('common.labelValue',{label:esc(supportedLabel(kind,state.key)),value:esc(localizeDiagnostic(state.error))})}</p>`).join('')}</details>`:''}</section>${cards}${profileFor(kind)?.features.includes('dual')?`<section class="card feature-card" id="device-connections"><h2>${t('supported.64e9c22929')}</h2><p class="muted">${t('supported.bf44d36ad9')}</p>${s?.peers_error?`<p class="muted">${t('supported.c87e7d10e1')}</p>`:s&&!s.peers_complete?`<p class="muted">${t('supported.4b5c74e9ad')}</p>`:''}${peers}</section>`:''}`;
}
export function supportedPeerSheet(p:Peer,stale:boolean){return peerDialog(p.name,`<div class="peer-sheet-status"><span class="peer-icon">${glyph(deviceIcon(p.name))}</span><span>${stale?t('supported.6c5da65631'):esc(peerStateLabel(p.state))}</span></div><p class="muted">${t('supported.4031fdedd7')}</p>`) }
// Basic periodic readings contain no EQ probe. Keep that independent setting,
// but always preserve the newest battery, identity and timestamp through a write.
export function latestSupportedReading(snapshot:SupportedSnapshot,reading:Reading|undefined):SupportedSnapshot{
 return reading&&reading.sampled>=snapshot.reading.sampled?{...snapshot,reading:{...reading,eq:snapshot.reading.eq,presets:snapshot.reading.presets}}:snapshot;
}
export function mergeSupportedUpdate(before:SupportedSnapshot,update:SupportedUpdate):SupportedSnapshot{
 const keys=new Set(update.controls.map(c=>c.key));
 const controls=[...before.controls.filter(c=>sourceKey(c.key)!==update.state.key&&!keys.has(c.key)),...update.controls];
 const reading={...before.reading};
 if(update.state.key==='eq'){reading.eq=single(update.state,2);reading.presets=update.state.fields[3]??before.reading.presets}
 return {...before,reading,states:before.states.some(s=>s.key===update.state.key)?before.states.map(s=>s.key===update.state.key?update.state:s):[...before.states,update.state],controls};
}
export function invalidateSupportedControl(before:SupportedSnapshot,key:string,error:string):SupportedSnapshot{
 const source=sourceKey(key);
 return {...before,reading:source==='eq'?{...before.reading,eq:null,presets:[]}:before.reading,controls:before.controls.filter(c=>sourceKey(c.key)!==source),states:before.states.map(s=>s.key===source?{...s,fields:{},error}:s)};
}
export function demoSupportedReading(kind:DeviceKind):Reading{
 const p=profileFor(kind)!;
 if(p.source==='honor-choice-spp')return {model:'',firmware:'',battery:[null,82,79,65],charging:false,eq:null,presets:[],sampled:Date.now()};
 return {model:p.model??t('supported.a63a486a41'),firmware:t('supported.6ad0d43f4d'),battery:p.form==='headband'||p.form==='neckband'?[82,null,null,null]:p.form==='glasses'?[82,82,79,null]:[82,82,79,65],charging:false,eq:null,presets:[],sampled:Date.now()};
}
export function demoSupported(kind:DeviceKind):SupportedSnapshot{
 const p=profileFor(kind)!,states:SupportedState[]=[],controls:SupportedControl[]=[];
 const add=(key:string,value:number,options:number[])=>controls.push({key,value,options});
 for(const key of p.features){
  let fields:Record<number,number[]>={1:[1]};
  if(key==='anc'){fields={1:[0,0]};const values=Object.keys(p.anc_modes??{}).map(Number);if(values.length)add('anc_mode',0,values)}
  else if(key==='eq'){const values=Object.keys(p.eq_presets??{}).map(Number);const first=kind==='buds7'&&values.includes(5)?5:values[0];fields=first===undefined?{}:{2:[first],3:values};if(first!==undefined)add(key,first,values)}
  else if(['auto_pause','dual','latency','quality'].includes(key)){fields={[key==='latency'||key==='quality'?2:1]:[1]};add(key,1,[0,1])}
  else if(['double','triple'].includes(key)){const values=Object.keys(key==='double'?p.double_actions??{}:p.triple_actions??{}).map(Number),left=values.includes(1)?1:values[0],right=values.includes(2)?2:left;fields=left===undefined?{}:{1:[left],2:[right]};if(left!==undefined){add(key+'_left',left,values);add(key+'_right',right,values)}}
  else if(key==='swipe'){const values=Object.keys(p.swipe_actions??{}).map(Number);fields={1:[0],2:[0]};if(values.includes(0))add(key,0,values)}
  states.push({key,fields,error:null});
 }
 const reading=demoSupportedReading(kind),eq=states.find(s=>s.key==='eq');if(eq){reading.eq=eq.fields[2]?.[0]??null;reading.presets=eq.fields[3]??[]}
 const identityVerified=p.resource_ids.length>0;
 return {reading,states,controls:identityVerified?controls:controls.map(c=>({...c,options:[]})),identity_verified:identityVerified,peers:p.features.includes('dual')?[{address:'001122334455',name:t('supported.0a591ea64f'),state:1,preferred:0,auto_connect:1}]:[],peers_complete:true,peers_error:null};
}
