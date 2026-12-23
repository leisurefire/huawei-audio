import {localizeDiagnostic} from './diagnostic-copy.ts';
import {t,currentLocale} from './i18n.ts';
export {escapeHtml} from './ui/html.ts';
import {starRing} from './ui/loading.ts';
import {escapeHtml} from './ui/html.ts';
import {peerDialog} from './ui/peer-dialog.ts';
import {glyph,type IconName} from './icons.ts';
import {peerActionAllowed,peerStateLabel,type Peer} from './features.ts';

export type PeerRecord={sampled:number;peers:Peer[]};
export function loadRecords(raw:string|null):Record<string,PeerRecord>{
 try{const data=JSON.parse(raw??'{}');if(!data||typeof data!=='object'||Array.isArray(data))return {};const result:Record<string,PeerRecord>=Object.create(null);
 for(const [id,r] of Object.entries(data).slice(-32)){const v=r as PeerRecord;if(!v||!Number.isFinite(v.sampled)||!Array.isArray(v.peers)||v.peers.length>32)continue;
 if(v.peers.every(p=>p&&/^[a-f\d]{12}$/i.test(p.address)&&typeof p.name==='string'&&p.name.length<=512&&Number.isInteger(p.state)&&[p.preferred,p.auto_connect].every(n=>n===null||Number.isInteger(n))))result[id]=v;}return result;
 }catch{return {}}
}
// Names are only a visual hint. They never determine protocol capabilities.
export function deviceIcon(name:string):IconName{
 if(/watch|手表|手环|band/i.test(name))return 'watch';
 if(/pad|tablet|平板/i.test(name))return 'tablet';
 if(/book|laptop|笔记本/i.test(name))return 'laptop';
 if(/desktop|computer|\bpc\b|电脑|windows/i.test(name))return 'device';
 if(/phone|手机|mate\s*\d|pura|nova|galaxy|redmi|pixel|iphone/i.test(name))return 'phone';
 return 'device';
}
// Stable partition leaves source snapshots and the order within each group intact.
export function connectedFirst<T>(items:readonly T[],isConnected:(item:T)=>boolean):T[]{return [...items.filter(isConnected),...items.filter(item=>!isConnected(item))]}
export function peerCards(peers:Peer[],stale=false,sampled?:number){return `${stale?`<p class="muted record-status">${t('devices.7fa82e3fb0', {p0: sampled?` · ${new Date(sampled).toLocaleString(currentLocale())}`:''})}</p>`:''}<div class="peer-list" aria-label="${t('devices.6a3a650237')}">${(stale?peers:connectedFirst(connectedFirst(peers,p=>[1,9].includes(p.state)),p=>p.state===9)).map(p=>`<button class="peer-tile ${!stale&&[1,9].includes(p.state)?'connected':''}" data-open-peer="${escapeHtml(p.address)}" id="peer-card-${escapeHtml(p.address)}"><strong>${escapeHtml(p.name||t('devices.a403cb27e4'))}</strong><span class="peer-state">${stale?t('devices.70bedc0f38'):escapeHtml(peerStateLabel(p.state))}${!stale&&p.preferred===1?t('devices.05ed254a2e'):''}</span><span class="peer-icon">${glyph(deviceIcon(p.name))}${!stale&&p.state===9?`<span class="playing-badge" role="img" aria-label="${t('devices.e6666b2eb3')}"><svg viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M2 10 C4 10 4 4 6 4 C8 4 8 16 10 16 C12 16 12 6 14 6 C16 6 16 10 18 10"/></svg></span>`:''}</span></button>`).join('')||`<p class="muted">${t('devices.e5eb1691c7')}</p>`}</div>`}
export function peerActionPendingText(action:string){return ({connect:t('devices.8be0ea36a9'),disconnect:t('devices.71f67bf651'),preferred:t('devices.3e4a5318df'),clear_preferred:t('devices.3b12810ce6'),auto_on:t('devices.0734a2d503'),auto_off:t('devices.04f92e52ed'),unpair:t('devices.ebbe9afaec')} as Record<string,string>)[action]??t('devices.fedac08477')}
export function peerSheet(p:Peer,studio:boolean,disabled:boolean,stale:boolean,confirmDelete:boolean,pending?:{action:string;text:string}){
 const prefix=studio?'studio-peer':'peer',attr=studio?'data-studio-peer':'data-peer';
 const action=(a:string,label:string,cls='')=>{
  const auto=a.startsWith('auto_'),preferred=a==='preferred'||a==='clear_preferred',toggle=auto||preferred,on=auto?p.auto_connect===1:p.preferred===1,known=auto?p.auto_connect===0||p.auto_connect===1:p.preferred===0||p.preferred===1;
  const waiting=!!pending&&(pending.action===a||auto&&pending.action.startsWith('auto_')||preferred&&['preferred','clear_preferred'].includes(pending.action)||['connect','disconnect'].includes(a)&&['connect','disconnect'].includes(pending.action));
  return `${toggle?'<span class="switch-control">':''}${toggle&&waiting?`<span class="peer-action-loading" data-reconcile-key="peer-action-loading" role="status" aria-label="${escapeHtml(localizeDiagnostic(pending!.text))}">${starRing()}</span>`:''}${toggle&&!known?`<span class="muted switch-status">${t('devices.3b33079800')}</span>`:''}<button class="${toggle?'peer-switch '+(on?'is-on':''):cls}" id="${prefix}-${escapeHtml(p.address)}-${a==='clear_preferred'?'preferred':a}" ${attr}="${escapeHtml(p.address)}" data-action="${a}" ${waiting?'aria-busy="true"':''} ${toggle?`role="switch" aria-checked="${on}" aria-label="${auto?t('devices.2b0b82b034'):t('devices.0eafc1012c')}"`:''} ${disabled||stale||toggle&&!known||!peerActionAllowed(p,a)?'disabled':''}>${toggle?'<span class="switch-knob"></span>':waiting?starRing()+escapeHtml(localizeDiagnostic(pending!.text)):label}</button>${toggle?'</span>':''}`;
 };
 return peerDialog(p.name,`${confirmDelete?`<p id="peer-delete-description">${t('devices.0033080491')}</p><div class="sheet-actions"><button id="peer-delete-cancel">${t('devices.359fd0efd6')}</button>${action('unpair',t('devices.a3ed03ecc8'),'danger')}</div>`:`<div class="peer-sheet-status"><span class="peer-icon">${glyph(deviceIcon(p.name))}</span><span>${stale?t('devices.6c5da65631'):peerStateLabel(p.state)}</span></div><div class="sheet-options"><div class="feature-row"><span>${t('devices.0eafc1012c')}</span>${action(p.preferred===1?'clear_preferred':'preferred',p.preferred===1?t('devices.01bb58e5bc'):t('devices.3bf595e6c3'))}</div><div class="feature-row"><span>${t('devices.2b0b82b034')}</span>${action(p.auto_connect===1?'auto_off':'auto_on',p.auto_connect===1?t('devices.3fd47edce4'):t('devices.8da97ddda9'))}</div></div><div class="sheet-actions">${action(p.state===0?'connect':'disconnect',p.state===0?t('devices.a5574109f0'):t('devices.a33f380476'),'primary')}<button id="peer-delete" class="danger" ${disabled||stale||!peerActionAllowed(p,'unpair')?'disabled':''}>${t('devices.3ddf89024b', {p6: glyph('trash')})}</button></div>`}`,confirmDelete?'peer-delete-description':undefined);
}
