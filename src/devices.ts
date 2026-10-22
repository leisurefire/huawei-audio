import {glyph,type IconName} from './icons.ts';
import {peerActionAllowed,peerStateLabel,type Peer} from './features.ts';
export const escapeHtml=(v:unknown)=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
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
export function peerCards(peers:Peer[],stale=false,sampled?:number){return `${stale?`<p class="muted record-status">上次记录${sampled?` · ${new Date(sampled).toLocaleString()}`:''}</p>`:''}<div class="peer-list" aria-label="设备列表">${connectedFirst(peers,p=>[1,9].includes(p.state)).map(p=>`<button class="peer-tile ${!stale&&[1,9].includes(p.state)?'connected':''}" data-open-peer="${escapeHtml(p.address)}" id="peer-card-${escapeHtml(p.address)}"><strong>${escapeHtml(p.name||'未命名设备')}</strong><span class="peer-state">${stale?'状态待刷新':escapeHtml(peerStateLabel(p.state))}${!stale&&p.preferred===1?' · 优先':''}</span><span class="peer-icon">${glyph(deviceIcon(p.name))}</span></button>`).join('')||'<p class="muted">暂无设备记录</p>'}</div>`}
export function peerSheet(p:Peer,studio:boolean,disabled:boolean,stale:boolean,confirmDelete:boolean){
 const prefix=studio?'studio-peer':'peer',attr=studio?'data-studio-peer':'data-peer';
 const action=(a:string,label:string,cls='')=>`<button class="${a.startsWith('auto_')?'peer-switch '+(p.auto_connect===1?'is-on':''):cls}" id="${prefix}-${escapeHtml(p.address)}-${a==='clear_preferred'?'preferred':a}" ${attr}="${escapeHtml(p.address)}" data-action="${a}" ${a.startsWith('auto_')?`role="switch" aria-checked="${p.auto_connect===1}" aria-label="自动连接"`:''} ${disabled||stale||!peerActionAllowed(p,a)?'disabled':''}>${a.startsWith('auto_')?'<span class="switch-knob"></span>':label}</button>`;
 return `<dialog id="peer-dialog" aria-labelledby="peer-title"><div class="sheet-heading"><h2 id="peer-title">${escapeHtml(p.name||'未命名设备')}</h2><button id="peer-close" class="round-close" aria-label="关闭设备详情">${glyph('close')}</button></div>${confirmDelete?`<p>取消配对后，需要重新配对才能连接。</p><div class="sheet-actions"><button id="peer-delete-cancel">保留设备</button>${action('unpair','取消配对','danger')}</div>`:`<div class="peer-sheet-status"><span class="peer-icon">${glyph(deviceIcon(p.name))}</span><span>${stale?'上次记录 · 状态待刷新':peerStateLabel(p.state)}</span></div><div class="sheet-options"><div class="feature-row"><span>优先设备</span>${action(p.preferred===1?'clear_preferred':'preferred',p.preferred===1?'取消优先':'设为优先')}</div><div class="feature-row"><span>自动连接</span>${action(p.auto_connect===1?'auto_off':'auto_on',p.auto_connect===1?'关闭':'开启')}</div></div><div class="sheet-actions">${action(p.state===0?'connect':'disconnect',p.state===0?'连接':'断开连接','primary')}<button id="peer-delete" class="danger" ${disabled||stale||!peerActionAllowed(p,'unpair')?'disabled':''}>${glyph('trash')}取消配对</button></div>`}</dialog>`;
}
