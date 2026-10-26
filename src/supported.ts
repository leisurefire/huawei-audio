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
export const supportedLabels:Record<string,string>={anc:'降噪与透传',anc_mode:'声音模式',anc_level:'降噪强度',eq:'音效',auto_pause:'摘下自动暂停',dual:'双设备连接',latency:'低延迟',quality:'音质偏好',double:'双击手势',triple:'三击手势',long:'长按手势',swipe:'滑动调节',power:'电源按键',language:'提示音语言',double_left:'左耳双击',double_right:'右耳双击',triple_left:'左耳三击',triple_right:'右耳三击'};
export const clip2Sources=['spatial','head_motion','noisy_volume'] as const;
export function sourceKey(key:string){return key.startsWith('spatial_')?'spatial':key.startsWith('head_motion_')?'head_motion':key.startsWith('anc_')?'anc':key.startsWith('double_')?'double':key.startsWith('triple_')?'triple':key}
Object.assign(supportedLabels,{spatial:'空间音频',spatial_mode:'空间音频模式',spatial_scene:'空间音频场景',head_motion:'头动控制',head_motion_enabled:'头动控制开关',head_motion_nod:'点头动作',head_motion_shake:'摇头动作',noisy_volume:'嘈杂环境音量提升'});
export function supportedLabel(kind:string,key:string){
 const form=profileFor(kind)?.form,label=supportedLabels[key]??'设备设置';
 return form==='glasses'?label.replace('左耳','左镜腿').replace('右耳','右镜腿'):label;
}
function mappedLabel(kind:string,key:string,value:number,mode?:number|null){
 const p=profileFor(kind) as unknown as Record<string,unknown>|undefined;
 const field=key==='eq'?'eq_presets':key==='anc_mode'?'anc_modes':key==='anc_level'?(mode===2?'awareness_levels':'anc_levels'):key.startsWith('double_')?'double_actions':key.startsWith('triple_')?'triple_actions':key==='swipe'?'swipe_actions':'';
 const map=p?.[field];
 if(map&&typeof map==='object'&&!Array.isArray(map)){const label=(map as Record<string,unknown>)[value];if(typeof label==='string')return label;}
 return null;
}
export function supportedOptionLabel(kind:string,key:string,value:number,mode?:number|null){
 if(kind==='freeclip2'){
  const options:Record<string,Record<number,string>>={spatial_mode:{0:'关闭',1:'头部跟踪',2:'固定'},spatial_scene:{0:'默认',1:'有声剧场',2:'影院',3:'音乐厅'},head_motion_enabled:{0:'关闭',1:'开启'},head_motion_nod:{0:'无操作',1:'接听电话',2:'拒接电话'},head_motion_shake:{0:'无操作',1:'接听电话',2:'拒接电话'},noisy_volume:{0:'关闭',1:'开启'}};
  if(options[key])return options[key][value]??`设备值 ${value}`;
 }
 const mapped=mappedLabel(kind,key,value,mode);if(mapped)return mapped;
 if(key==='anc_mode')return ({0:'关闭降噪',1:'降噪',2:'透传'} as Record<number,string>)[value]??`设备值 ${value}`;
 if(key==='anc_level'&&mode===2)return ({1:'透传',2:'人声增强'} as Record<number,string>)[value]??`设备值 ${value}`;
 if(['auto_pause','dual','latency'].includes(key))return value===0?'关闭':value===1?'开启':`设备值 ${value}`;
 if(key==='quality')return ({0:'连接优先',1:'音质优先'} as Record<number,string>)[value]??`设备值 ${value}`;
 if(key==='swipe')return `动作 ${value}`;
 if(key.startsWith('double_')||key.startsWith('triple_'))return `动作 ${value}`;
 return `设备值 ${value}`;
}
function single(state:SupportedState,tag:number){const values=state.fields[tag];return values?.length===1?values[0]:null}
export function stateValue(kind:string,state:SupportedState){
 if(state.error)return '未读取，等待自动更新';
 if(state.key==='anc'){const raw=state.fields[1];return raw?.length===2?`${supportedOptionLabel(kind,'anc_mode',raw[1])}${raw[1]!==0?' · '+supportedOptionLabel(kind,'anc_level',raw[0],raw[1]):''}`:'设备未返回声音模式'}
 if(['double','triple','long','swipe'].includes(state.key)){
  const l=single(state,1),r=single(state,2);if(l!==null||r!==null){const side=profileFor(kind)?.form==='glasses'?'镜腿':'耳';return `左${side}：${l===null?'未读取':supportedOptionLabel(kind,state.key==='swipe'?'swipe':state.key+'_left',l)} · 右${side}：${r===null?'未读取':supportedOptionLabel(kind,state.key==='swipe'?'swipe':state.key+'_right',r)}`;}
 }
 const value=single(state,['eq','latency','quality'].includes(state.key)?2:1);
 if(value!==null)return supportedOptionLabel(kind,state.key,value);
 return Object.keys(state.fields).length?'已读取，当前值暂不可解释':'设备未返回状态';
}
export function supportedCards(kind:DeviceKind,s:SupportedSnapshot|undefined,busy:boolean,connected:boolean,peers:string,reading=false){
 const acceptance=acceptanceFor(kind);
 const mode=s?.controls.find(c=>c.key==='anc_mode')?.value;
 const groups=[{name:'声音体验',id:'supported-sound',keys:['anc','eq','quality','latency']},{name:'手势与佩戴',id:'supported-gestures',keys:['auto_pause','double','triple','long','swipe','power','language']},{name:'连接设置',id:'supported-connectivity',keys:['dual']}];
 if(kind==='freeclip2')groups.push({name:'FreeClip 2 扩展功能',id:'supported-clip2-extras',keys:[...clip2Sources]});
 const cards=groups.map(group=>{
  const controls=(s?.controls??[]).filter(c=>group.keys.includes(sourceKey(c.key)));
  const states=(s?.states??[]).filter(state=>group.keys.includes(state.key)&&!controls.some(c=>sourceKey(c.key)===state.key));
  const extra=group.id==='supported-clip2-extras';
  if(!controls.length&&!states.length&&!extra)return '';
  const probe=extra?`<p class="muted">先读取当前状态，再调整设置；修改后以回读确认状态。</p><div class="diagnostic-actions">${clip2Sources.map(key=>`<button data-clip2-probe="${key}" ${busy||reading||!connected||!s?.identity_verified?'disabled':''}>读取${esc(supportedLabels[key])}</button>`).join('')}</div>`:'';
  return `<section class="card feature-card supported-group" id="${group.id}"><h2>${group.name}</h2>${probe}${controls.map(c=>{
   const valid=c.value!==null&&Number.isInteger(c.value)&&c.options.includes(c.value),options=[...new Set(c.options)].filter(v=>Number.isInteger(v)&&v>=0&&v<=255);
   const label=supportedLabel(kind,c.key),value=c.value===null?'未读取':supportedOptionLabel(kind,c.key,c.value,mode);
   if(!valid||!options.length)return settingRow({label,description:'当前仅支持查看，暂不可调整',content:`<span class="state-value">${esc(value)}</span>`,readOnly:true,className:'supported-readonly'});
   return settingRow({label,description:settingDescription(c.key),icon:settingIcon(c.key),controlId:`supported-${c.key}`,content:settingControl('supported',c.key,label,c.value,Object.fromEntries(options.map(v=>[v,supportedOptionLabel(kind,c.key,v,mode)])),busy||!connected||!s?.identity_verified,settingDescription(c.key))});
  }).join('')}${states.map(state=>settingRow({label:supportedLabel(kind,state.key),description:state.error?(extra?'请通过对应按钮重新读取':'尚未读取，稍后自动更新'):'当前仅支持查看，暂不可调整',content:`<span class="state-value">${esc(stateValue(kind,state))}</span>`,readOnly:true,className:'supported-readonly'})).join('')}</section>`;
 }).join('');
 const failures=s?.states.filter(state=>state.error)??[];
 return `<section class="card feature-card compatibility-status" id="supported-overview"><div class="section-heading"><h2>设备功能</h2><button id="supported-probe" ${busy||reading||!connected?'disabled':''}>${reading?starRing()+'正在读取…':s?'刷新功能':'读取设备功能'}</button></div><p class="muted"><span class="validation-badge">${esc(acceptance?.label??'待实机验证')}</span> ${esc(acceptance?.detail??'实际功能以设备返回为准。')}</p>${acceptance?`<p class="muted">${esc(acceptance.connectionNote)}</p>`:''}${!s?`<p class="muted">${reading&&connected?loadingStatus('正在获取设备功能…'):'尚未读取设备功能'}</p>`:!s.identity_verified?'<p class="muted">当前设备身份尚未核实，仅显示读取结果。</p>':''}${s&&!s.states.length?'<p class="muted">此机型目前提供电量和设备信息。</p>':''}${failures.length?`<p class="muted">${failures.length} 项功能未读到；扩展功能需点击对应读取按钮重试。</p><details class="diagnostics"><summary>查看读取详情</summary>${failures.map(state=>`<p>${esc(supportedLabel(kind,state.key))}：${esc(state.error)}</p>`).join('')}</details>`:''}</section>${cards}${profileFor(kind)?.features.includes('dual')?`<section class="card feature-card" id="device-connections"><h2>已连接设备</h2><p class="muted">仅查看连接记录，请在系统蓝牙设置中管理连接。</p>${s?.peers_error?'<p class="muted">连接记录未更新，等待自动更新。</p>':s&&!s.peers_complete?'<p class="muted">设备返回了部分记录。</p>':''}${peers}</section>`:''}`;
}
export function supportedPeerSheet(p:Peer,stale:boolean){return peerDialog(p.name,`<div class="peer-sheet-status"><span class="peer-icon">${glyph(deviceIcon(p.name))}</span><span>${stale?'上次记录 · 状态待更新':esc(peerStateLabel(p.state))}</span></div><p class="muted">此机型当前仅查看连接记录。请在系统蓝牙设置中管理连接。</p>`) }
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
 return {model:p.model??'演示型号',firmware:'演示固件',battery:p.form==='headband'||p.form==='neckband'?[82,null,null,null]:p.form==='glasses'?[82,82,79,null]:[82,82,79,65],charging:false,eq:null,presets:[],sampled:Date.now()};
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
 return {reading,states,controls:identityVerified?controls:controls.map(c=>({...c,options:[]})),identity_verified:identityVerified,peers:p.features.includes('dual')?[{address:'001122334455',name:'模拟手机',state:1,preferred:0,auto_connect:1}]:[],peers_complete:true,peers_error:null};
}
