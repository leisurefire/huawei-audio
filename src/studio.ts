import {peerCards} from './devices.ts';
import {glyph,type IconName} from './icons.ts';
import type {Reading} from './model';
import {peerActionAllowed,peerStateLabel,type Peer,type Setting} from './features.ts';
export type StudioSnapshot={reading:Reading;anc:{mode:number;level:number}|null;auto_pause:number|null;dual_enabled?:number|null;peers?:Peer[];peers_error?:string|null;peers_complete?:boolean;peers_notice?:string|null;dual_error?:string|null;gestures?:Setting[];errors:string[]};
export type StudioSettingUpdate={key:string;value:number;anc:StudioSnapshot['anc']};
export function mergeStudioSetting(s:StudioSnapshot,u:StudioSettingUpdate):StudioSnapshot{
 if(u.key==='mode'||u.key==='level')return {...s,anc:u.anc};
 if(u.key==='eq')return {...s,reading:{...s.reading,eq:u.value,presets:[1,2,3]}};
 if(u.key==='auto_pause')return {...s,auto_pause:u.value};
 if(u.key==='dual_enabled')return {...s,dual_enabled:u.value,dual_error:null};
 throw Error('未知 Studio 设置');
}
export function invalidateStudioSetting(s:StudioSnapshot,key:string):StudioSnapshot{
 if(key==='mode'||key==='level')return {...s,anc:null};
 if(key==='eq')return {...s,reading:{...s.reading,eq:null,presets:[]}};
 if(key==='auto_pause')return {...s,auto_pause:null};
 if(key==='dual_enabled')return {...s,dual_enabled:null};
 return s;
}
export const studioModes:Record<number,string>={0:'关闭降噪',1:'主动降噪',2:'透传'};
export const studioEq:Record<number,string>={1:'默认',2:'低音增强',3:'高音增强'};
export function studioLevels(mode:number):Record<number,string>{return mode===1?{0:'均衡降噪',1:'轻度降噪',2:'深度降噪',3:'动态降噪'}:mode===2?{1:'人声增强',2:'普通透传'}:{}}
export function studioValid(s?:StudioSnapshot){const a=s?.anc;return !!a&&a.mode in studioModes&&(a.mode===0||a.level in studioLevels(a.mode))}
const esc=(v:unknown)=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
export function studioCards(s:StudioSnapshot|undefined,busy:boolean,connected:boolean,observed='佩戴状态未知',peersHtml?:string){
 const rowIcons:Record<string,IconName>={eq:'sliders',auto_pause:'wear',dual_enabled:'multipoint'};
 const modes=[{value:0,label:'关闭',icon:'anc_off'},{value:2,label:'透传',icon:'transparency'},{value:1,label:'降噪',icon:'anc'}] as const;
 const row=(key:string,label:string,value:number|null|undefined,options:Record<number,string>,enabled:boolean)=>`<label class="feature-row"><span class="feature-label">${rowIcons[key]?glyph(rowIcons[key]):''}${label.replace(/^Studio /,'')}</span><select id="studio-${key}" data-studio="${key}" aria-label="${label}" ${busy||!connected||!enabled?'disabled':''}>${value==null?'<option>未知</option>':Object.entries({...options,...(value in options?{}:{[value]:`设备值 ${value}（未识别）`})}).map(([v,l])=>`<option value="${v}" ${Number(v)===value?'selected':''}>${esc(l)}</option>`).join('')}</select></label>`;
 return `<section class="card feature-card"><div class="section-heading"><h2>声音与佩戴</h2><button id="studio-probe" ${busy||!connected?'disabled':''}>${busy?'正在读取…':'刷新'}</button></div>${s?.errors.length?`<details class="diagnostics"><summary>部分功能暂不可用</summary>${s.errors.map(e=>`<p>${esc(e)}</p>`).join('')}</details>`:''}
 <div class="noise-control"><div class="noise-heading"><h3>噪声控制</h3>${row('level','Studio 声音级别',s?.anc?.level,studioLevels(s?.anc?.mode??255),studioValid(s)&&s?.anc?.mode!==0)}</div>
 <div id="studio-mode" class="noise-modes" role="group" aria-label="噪声控制">${modes.map(m=>`<button id="studio-mode-${m.value}" data-studio-mode="${m.value}" aria-label="${studioModes[m.value]}" aria-pressed="${studioValid(s)&&s?.anc?.mode===m.value}" ${busy||!connected||!studioValid(s)?'disabled':''}><span class="noise-disc">${glyph(m.icon)}</span><span>${m.label}</span></button>`).join('')}</div></div>
 ${row('eq','Studio 音效',s?.reading.eq,studioEq,!!s?.reading.presets.length&&s.reading.eq!=null&&s.reading.eq in studioEq)}

 ${row('auto_pause','Studio 摘下自动暂停',s?.auto_pause,{0:'关闭',1:'开启'},s?.auto_pause===0||s?.auto_pause===1)}
 <div class="feature-row"><span class="feature-label">${glyph('ear')}佩戴状态</span><button id="observe" ${busy||!connected?'disabled':''}>观察 8 秒</button></div><p class="muted">${esc(observed)}</p></section>
 <section class="card feature-card" id="studio-connections"><div class="connections-heading"><h2>设备管理</h2><button id="refresh-connections" aria-label="刷新设备连接" ${busy||!connected?'disabled':''}>${glyph('refresh')}</button></div>
 ${row('dual_enabled','双设备连接',s?.dual_enabled,{0:'关闭',1:'开启'},s?.dual_enabled===0||s?.dual_enabled===1)}
 ${s?.dual_error?'<p class="muted">双设备开关状态未更新</p>':''}${s?.peers_notice&&!s.peers_error?`<p class="muted">${esc(s.peers_notice)}</p>`:''}
 ${s?.peers_error?'<p class="muted">设备状态未更新，请刷新</p>':''}${peersHtml??peerCards(s?.peers??[])}</section>`;
}
export function demoStudio():StudioSnapshot{return {reading:{model:'BTFM0001',firmware:'演示',battery:[72,null,null,null],eq:1,presets:[1,2,3],sampled:Date.now()},anc:{mode:1,level:0},auto_pause:1,dual_enabled:1,peers:[{address:'001122334455',name:'模拟手机',state:0,preferred:0,auto_connect:1}],peers_error:null,gestures:[],errors:[]}}
