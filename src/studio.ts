import {localizeDiagnostic} from './diagnostic-copy.ts';
import {localizedLabels,t} from './i18n.ts';
import {settingDescription} from './ui/setting-copy.ts';
import {settingRow} from './ui/setting-row.ts';
import {settingIcon} from './ui/setting-icons.ts';
import {escapeHtml as esc} from './ui/html.ts';
import {peerCards} from './devices.ts';
import {settingControl} from './setting-control.ts';
import {glyph} from './icons.ts';
import type {Reading} from './model';
import type {Peer,Setting} from './features.ts';
import {demoStudioExtra,type StudioExtra} from './studio-extra.ts';
export type StudioSnapshot={reading:Reading;anc:{mode:number;level:number}|null;anc_sampled?:number;anc_cycle?:StudioExtra;auto_pause:number|null;dual_enabled?:number|null;peers?:Peer[];peers_error?:string|null;peers_complete?:boolean;peers_notice?:string|null;dual_error?:string|null;gestures?:Setting[];errors:string[]};
export type StudioSettingUpdate={key:string;value:number;anc:StudioSnapshot['anc'];sampled?:number};
export function mergeStudioSetting(s:StudioSnapshot,u:StudioSettingUpdate):StudioSnapshot{
 if(u.key==='mode'||u.key==='level')return {...s,anc:u.anc,anc_sampled:u.sampled??Date.now()};
 if(u.key==='eq')return {...s,reading:{...s.reading,eq:u.value,presets:[1,2,3]}};
 if(u.key==='auto_pause')return {...s,auto_pause:u.value};
 if(u.key==='dual_enabled')return {...s,dual_enabled:u.value,dual_error:null};
 throw Error(t('studio.42e7c0165e'));
}
export function invalidateStudioSetting(s:StudioSnapshot,key:string):StudioSnapshot{
 if(key==='mode'||key==='level')return {...s,anc:null};
 if(key==='eq')return {...s,reading:{...s.reading,eq:null,presets:[]}};
 if(key==='auto_pause')return {...s,auto_pause:null};
 if(key==='dual_enabled')return {...s,dual_enabled:null};
 return s;
}
export const studioModes:Record<number,string>=localizedLabels({0:'studio.c647e7d652',1:'studio.5f261b4402',2:'studio.b3616f5d0d'});
export const studioEq:Record<number,string>=localizedLabels({1:'studio.844b8cc8df',2:'studio.092da35c6b',3:'studio.ba777f7198'});
export function studioLevels(mode:number):Record<number,string>{return mode===1?{0:t('studio.ac080aaf53'),1:t('studio.e10baf9f62'),2:t('studio.e0d6494855'),3:t('studio.a9d58ff42e')}:mode===2?{1:t('studio.45d665136f'),2:t('studio.c9e5535dfb')}:{}}
export function studioValid(s?:StudioSnapshot){const a=s?.anc;return !!a&&a.mode in studioModes&&(a.mode===0||a.level in studioLevels(a.mode))}

export function studioCards(s:StudioSnapshot|undefined,busy:boolean,connected:boolean,peersHtml?:string){
 const modes=[{value:0,label:t('studio.3fd47edce4'),icon:'anc_off'},{value:2,label:t('studio.b3616f5d0d'),icon:'transparency'},{value:1,label:t('studio.e6e3a4abdb'),icon:'anc'}] as const;
 const row=(key:string,label:string,value:number|null|undefined,options:Record<number,string>,enabled:boolean)=>settingRow({label,description:settingDescription(key),icon:key==='level'?undefined:settingIcon(key),controlId:`studio-${key}`,waiting:busy&&connected&&enabled,content:settingControl('studio',key,label,value,options,busy||!connected||!enabled,settingDescription(key))});
 return `<section class="card feature-card" id="studio-sound"><div class="section-heading"><h2>${t('studio.473400815c')}</h2></div>${s?.errors.length?`<details class="diagnostics"><summary>${t('studio.d7ba515ac6')}</summary>${s.errors.map(e=>`<p>${esc(localizeDiagnostic(e))}</p>`).join('')}</details>`:''}
 <div class="noise-control"><div class="noise-heading"><h3>${t('studio.fc0a28aefb')}</h3>${s?.anc?.mode===0?'':row('level',t('studio.c8466516f7'),s?.anc?.level,studioLevels(s?.anc?.mode??255),studioValid(s))}</div>
 <div id="studio-mode" class="noise-modes" role="group" aria-label="${t('studio.fc0a28aefb')}" ${busy&&connected&&studioValid(s)?'data-waiting="true"':''}>${modes.map(m=>`<button id="studio-mode-${m.value}" data-studio-mode="${m.value}" aria-label="${studioModes[m.value]}" aria-pressed="${studioValid(s)&&s?.anc?.mode===m.value}" ${busy||!connected||!studioValid(s)?'disabled':''}><span class="noise-disc">${glyph(m.icon)}</span><span>${m.label}</span></button>`).join('')}</div></div>
 ${row('eq',t('studio.785b185fc0'),s?.reading.eq,studioEq,!!s?.reading.presets.length&&s.reading.eq!=null&&s.reading.eq in studioEq)}

 </section><section class="card feature-card" id="studio-wearing"><h2>${t('studio.b908432b89')}</h2>
 ${row('auto_pause',t('setting.pauseWhenRemoved'),s?.auto_pause,{0:t('studio.3fd47edce4'),1:t('studio.8da97ddda9')},s?.auto_pause===0||s?.auto_pause===1)}
 </section>
 <section class="card feature-card" id="studio-connections"><div class="connections-heading"><h2>${t('studio.7e708dd49f')}</h2></div>
 ${row('dual_enabled',t('setting.connectTwoDevices'),s?.dual_enabled,{0:t('studio.3fd47edce4'),1:t('studio.8da97ddda9')},s?.dual_enabled===0||s?.dual_enabled===1)}
 ${s?.dual_error?`<p class="muted">${t('studio.6b33817930')}</p>`:''}${s?.peers_notice&&!s.peers_error?`<p class="muted">${esc(localizeDiagnostic(s.peers_notice))}</p>`:''}
 ${s?.peers_error?`<p class="muted">${t('studio.6d5bb2522f')}</p>`:''}${peersHtml??peerCards(s?.peers??[])}</section>`;
}
export function demoStudio():StudioSnapshot{return {reading:{model:'BTFM0001',firmware:t('studio.193538685f'),battery:[72,null,null,null],eq:1,presets:[1,2,3],sampled:Date.now()},anc:{mode:1,level:0},anc_cycle:demoStudioExtra('anc_cycle'),auto_pause:1,dual_enabled:1,peers:[{address:'001122334455',name:t('studio.0a591ea64f'),state:0,preferred:0,auto_connect:1}],peers_error:null,gestures:[],errors:[]}}
