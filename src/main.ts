import {enterSurface,exitSurface} from './motion';
import {productImage,colorSwatch} from './appearance';
import {reconcile} from './reconcile';
import {peerCards,peerSheet,loadRecords,connectedFirst,type PeerRecord} from './devices';
import {studioCards,demoStudio,mergeStudioSetting,invalidateStudioSetting,type StudioSnapshot,type StudioSettingUpdate} from './studio';
import {decorate} from './decorate';
import {labels,optionLabel,eqLabel,peerStateLabel,peerActionAllowed,demoFeatures,type Features,type Setting,type Peer} from './features';
import {invoke} from '@tauri-apps/api/core';
import {listen} from '@tauri-apps/api/event';
import {capability,EventTracker,preferences,type Device,type Reading,type Notice} from './model';
import './style.css';
import './components.css';
import './scrollbars.css';
let root=document.querySelector<HTMLDivElement>('#app')!;
const params=new URLSearchParams(location.search),panel=params.has('panel'),noticeWindow=params.has('notice');
const native='__TAURI_INTERNALS__' in window,demo=native?await invoke<boolean>('preview_mode'):params.has('demo');
document.documentElement.dataset.nativeFrame=String(native&&!panel&&!noticeWindow);
let generation=0;
let prefs=preferences(localStorage.getItem('preferences')),devices:Device[]=[],selected='',readings=new Map<string,Reading>(),error='',notificationError='',busy=false,settings=false,closeDialog=false,notice:Notice|null=null;
const tracker=new EventTracker();
let closeOrigin='device-page';
function openClose(){closeOrigin=document.activeElement?.id||'device-page';closeDialog=true;render()}
function cancelClose(){closeDialog=false;render();document.getElementById(closeOrigin)?.focus({preventScroll:true})}
const features=new Map<string,Features>();
const studios=new Map<string,StudioSnapshot>();
const colorKey=demo?'demo-colors':'device-colors';
const colorNames=new Map<string,string>();const colorTried=new Set<string>();
function colorIdentity(r?:Reading){return r?.appearance?JSON.stringify(r.appearance):''}
function cachedColor(r?:Reading){const key=colorIdentity(r);if(!key)return '';try{const saved=localStorage.getItem(colorKey+key);return colorNames.get(key)??(saved&&saved.length<=80?saved:'')}catch{return colorNames.get(key)??''}}
async function ensureColor(){const d=current(),r=d?readings.get(d.id):undefined,key=colorIdentity(r);if(!native||demo||!d||!key||colorTried.has(key)||cachedColor(r))return;colorTried.add(key);try{const name=await invoke<string>('lookup_color',{kind:d.kind,identity:r!.appearance});if(typeof name==='string'&&name.length<=80){colorNames.set(key,name);try{localStorage.setItem(colorKey+key,name)}catch{}render()}}catch{/* Unknown color uses the black display fallback; refreshing may retry. */}}
const peerStorageKey=demo?'demo-peer-records':'peer-records';
let peerRecords=loadRecords(localStorage.getItem(peerStorageKey));
let activePeer='',deletePeer=false;
function rememberPeers(id:string,peers:Peer[]){peerRecords={...peerRecords,...loadRecords(localStorage.getItem(peerStorageKey)),[id]:{sampled:Date.now(),peers:structuredClone(peers)}};try{localStorage.setItem(peerStorageKey,JSON.stringify(peerRecords))}catch{error='设备记录未能保存'}}
function peerView(){const d=current();const snapshot=d?.kind==='studio'?studios.get(d.id):d?features.get(d.id):undefined;const live=!!d?.connected&&!!snapshot&&Array.isArray(snapshot.peers)&&!snapshot.peers_error;const cached=d?peerRecords[d.id]:undefined;return {peers:live?snapshot!.peers!:cached?.peers??[],stale:!live,sampled:cached?.sampled}}
function deviceCards(){const v=peerView();return peerCards(v.peers,v.stale,v.sampled)}
const initializedDevices=new Set<string>();
async function ensureInitial(){
 const d=current();if(!native||demo||noticeWindow||(panel&&!document.hasFocus())||busy||!d?.connected||initializedDevices.has(d.id))return;
 initializedDevices.add(d.id);
 if(d.kind==='studio'){await studioAction();return}
 await read();if(current()?.id===d.id&&current()?.connected&&readings.has(d.id))await featureAction();
}
function refreshCurrent(){const d=current();if(d)colorTried.delete(colorIdentity(readings.get(d.id)));if(current()?.kind==='studio')void studioAction();else void read().then(()=>{if(current()?.connected)void featureAction()})}
let observed='尚未取得佩戴事件，状态未知';
async function observeEvents(){const d=current();if(!d||busy)return;busy=true;error='';render();try{const events=demo?(d.kind==='studio'?[{command:'2B2A',in_ear:null}]:[{command:'2B03',in_ear:1}]):await invoke<{command:string;in_ear:number|null}[]>('observe_events',{id:d.id});const last=events.filter(e=>e.in_ear!==null).at(-1);observed=last?`最近事件：${last.in_ear===1?'已佩戴':last.in_ear===0?'未佩戴':`设备值 ${last.in_ear}`} · ${new Date().toLocaleTimeString()}`:events.length?`收到 ${events.length} 条状态事件；未确认佩戴状态`:'本次 8 秒未观察到新事件，佩戴状态未知';if(!demo)await scan()}catch(e){observed=String(e)}finally{busy=false;render()}}
function featureCards(d:Device){const f=features.get(d.id);return `<section class="card feature-card"><div class="section-heading"><h2>耳机设置</h2><button id="probe" ${busy||!d.connected?'disabled':''}>刷新</button></div>${f?f.settings.map(s=>`<label class="feature-row"><span>${esc(labels[s.key]??s.key)}${!s.options.length?'<small>暂不可调整</small>':''}</span><select id="feature-${esc(s.key)}" data-feature="${esc(s.key)}" aria-label="${esc(labels[s.key])}" ${busy||!d.connected||s.value===null||!s.options.length?'disabled':''}>${[...new Set([...(s.value===null?[]:[s.value]),...s.options])].map(v=>`<option value="${v}" ${s.value===v?'selected':''}>${esc(optionLabel(s.key,v))}</option>`).join('')||'<option>未读取</option>'}</select></label>`).join(''):'<p class="muted">等待读取</p>'}</section><section class="card feature-card" id="device-connections"><h2>设备管理</h2>${f?.peers_error?'<p class="muted">设备状态未更新，请刷新</p>':''}${deviceCards()}</section>`}
async function featureAction(key?:string,value?:number,address?:string,action?:string){const focusKey=document.activeElement?.id;const d=current();if(!d||busy)return;busy=true;error='';const g=generation;render();try{let f=features.get(d.id);if(demo){if(!f)f=demoFeatures();if(key){const s=f.settings.find(s=>s.key===key);if(s&&s.options.includes(value!))s.value=value!}else if(address){const p=f.peers.find(p=>p.address===address);if(p&&peerActionAllowed(p,action!)){if(action==='connect')p.state=1;if(action==='disconnect')p.state=0;if(action==='preferred'){for(const row of f.peers)row.preferred=0;p.preferred=1}if(action==='clear_preferred'){for(const row of f.peers)if(row.preferred!==null)row.preferred=0}if(action==='auto_on')p.auto_connect=1;if(action==='auto_off')p.auto_connect=0;if(action==='unpair')f.peers=f.peers.filter(x=>x.address!==address)}}}else if(address){const peers=await invoke<Peer[]>('manage_peer',{id:d.id,address,action});if(f){f.peers=peers;f.peers_error=null}}else if(key){const s=await invoke<Setting>('set_feature',{id:d.id,key,value});if(f)f.settings=f.settings.map(x=>x.key===key?s:x)}else{f=await invoke<Features>('probe_features',{id:d.id})}if(g===generation&&f){features.set(d.id,f);if(!f.peers_error)rememberPeers(d.id,f.peers)}}catch(e){error=String(e);if(key){const f=features.get(d.id);if(f)f.settings=f.settings.map(s=>s.key===key?{...s,value:null,options:[],error:String(e)}:s)}else if(address){const f=features.get(d.id);if(f){f.peers=[];f.peers_error='操作结果未知，请只读刷新；'+String(e)}}else{features.delete(d.id)}}finally{busy=false;render();if(focusKey)document.getElementById(focusKey)?.focus({preventScroll:true})}}
const esc=(x:unknown)=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
const icon=(studio=false,r?:Reading)=>productImage(studio,cachedColor(r??readings.get(current()?.id??'')));

function applyTheme(){document.documentElement.dataset.theme=prefs.theme;if(native)void invoke<boolean>('set_native_theme',{theme:prefs.theme}).then(ok=>{document.documentElement.dataset.mica=String(ok)}).catch(()=>{document.documentElement.dataset.mica='false'})}
function save(){localStorage.setItem('preferences',JSON.stringify(prefs));applyTheme();}
function current(){return devices.find(d=>d.id===selected)??devices[0];}
function announce(n:Notice){if(native&&!demo&&!panel&&!noticeWindow){const r=n.device_id?readings.get(n.device_id):undefined;void invoke('notify',{notice:{...n,battery:r&&Date.now()-r.sampled<=60000?r.battery:[]}}).catch(e=>{notificationError=String(e);render()});}else if(demo){notice=n;render();}}
function updateNotice(id:string,r:Reading){if(native&&!demo&&!panel&&!noticeWindow&&Date.now()-r.sampled<=60000)void invoke<{group:string;status:string}[]>('update_notification',{id,battery:r.battery}).then(results=>{if(results.some(r=>r.status==='failed'))throw new Error('Windows 未能更新已有通知；没有重新弹出通知')}).catch(e=>{notificationError=String(e);render()});}
function ingest(next:Device[]){if(JSON.stringify(next)===JSON.stringify(devices))return;const notices=tracker.connections(next,prefs);for(const d of devices){if(d.connected&&!next.find(n=>n.id===d.id)?.connected){initializedDevices.delete(d.id);readings.delete(d.id);features.delete(d.id);studios.delete(d.id);observed='尚未取得佩戴事件，状态未知';generation++}}devices=next;if(!devices.some(d=>d.id===selected))selected=(devices.find(d=>d.connected)??devices[0])?.id??'';render();if(!panel&&!noticeWindow)notices.forEach(announce);}
function battery(r?:Reading){const labels=current()?.kind==='studio'?['耳机']:['总体','左耳','右耳','充电盒'];return `<div class="batteries">${labels.map((l,i)=>`<div><span>${l}</span><strong>${r?.battery[i]??'—'}${r?.battery[i]!=null?'<small>%</small>':''}</strong><i style="--level:${r?.battery[i]??0}%"></i></div>`).join('')}</div>`;}
function desktopLayout(d:Device|undefined,r:Reading|undefined){
 if(panel)return;
 const side=root.querySelector('aside');if(side){side.querySelector('p')?.remove();side.querySelector('.brand')?.insertAdjacentHTML('afterend','<input id="setting-search" type="search" aria-label="搜索耳机设置" placeholder="搜索耳机设置">');side.querySelector('#device-page')?.insertAdjacentHTML('afterend','<button class="nav" id="nav-sound"><span data-glyph="volume"></span>声音与音效</button><button class="nav" id="nav-gesture"><span data-glyph="ear"></span>手势与佩戴</button><button class="nav" id="nav-connect"><span data-glyph="bluetooth"></span>双设备连接</button>')}
 if(settings||!d)return;
 const host=root.querySelector('.device-content');if(!host)return;const c=capability(d,r);
 host.innerHTML=`<section class="card summary-card"><div class="setting-line device-summary">${icon(d.kind==='studio')}<div class="line-copy"><h2>${esc(d.name)}</h2><span class="muted">${demo?'模拟设备 · ':''}${d.connected?'已连接':'未连接'}</span></div><button id="read" ${busy||!d.connected||!c.read?'disabled':''}>${busy?'正在读取…':'读取电量与音效'}</button></div><div class="setting-line battery-line"><span>电量</span>${battery(r)}</div><p class="sample">${r?`更新于 ${new Date(r.sampled).toLocaleTimeString()}`:'等待读取电量'}</p></section><h3 class="group-label">声音体验</h3><section class="card"><label class="setting-line"><span class="line-copy">音效<small>${r?.eq!=null?`当前 EQ ${r.eq}`:'状态未知'}</small></span><select id="eq-select" aria-label="音效" ${busy||!d.connected||!c.eq?'disabled':''}>${(d.kind==='studio'?[]:r?.presets.length?r.presets:[1,9]).map(p=>`<option value="${p}" ${p===r?.eq?'selected':''}>${eqLabel(p)}</option>`).join('')}</select></label></section>${d.kind==='freeclip'?featureCards(d):studioCards(studios.get(d.id),busy,d.connected,observed,deviceCards())}<h3 class="group-label">设备信息</h3><section class="card info-rows"><div class="setting-line"><span>配色</span><span class="muted">${colorSwatch(cachedColor(r))}</span></div><div class="setting-line"><span>型号</span><span class="muted">${esc(r?.model||'未读取')}</span></div><div class="setting-line"><span>固件版本</span><span class="muted">${esc(r?.firmware||'未读取')}</span></div></section>`;
 const aside=root.querySelector('aside');if(aside&&!aside.querySelector('#setting-search')){aside.querySelector('p')?.remove();aside.querySelector('.brand')?.insertAdjacentHTML('afterend','<input id="setting-search" type="search" aria-label="搜索耳机设置" placeholder="搜索耳机设置">')}
 const connections=host.querySelector('#studio-connections,#device-connections');if(connections)host.querySelector('.summary-card')?.after(connections);
}
function quickLayout(d:Device|undefined,r:Reading|undefined){if(!panel||!d)return;const host=root.querySelector('.device-content');if(!host)return;const c=capability(d,r);host.innerHTML=`<div class="quick-grid"><div class="quick-tile device-tile">${icon(d.kind==='studio')}<span>${esc(d.name.replace('HUAWEI ',''))}<small>${demo?'模拟 · ':''}${d.connected?'已连接':'未连接'}</small></span></div><button class="quick-tile" id="read" aria-label="读取电量与音效" ${busy||!d.connected||!c.read?'disabled':''}><span class="quick-disc" data-glyph="refresh"></span><span>${busy?'读取中…':'刷新状态'}<small>电量与音效</small></span></button><button class="quick-tile" id="quick-notify" aria-pressed="${prefs.connected}"><span class="quick-disc" data-glyph="bell"></span><span>连接提醒<small>${prefs.connected?'已开启':'已关闭'}</small></span></button><button class="quick-tile" id="quick-theme" aria-pressed="${prefs.theme==='dark'}"><span class="quick-disc" data-glyph="theme"></span><span>深色模式<small>${prefs.theme==='dark'?'已开启':prefs.theme==='system'?'跟随系统':'已关闭'}</small></span></button></div><section class="card quick-battery"><div class="section-heading"><h2>耳机电量</h2><span class="muted">${r?new Date(r.sampled).toLocaleTimeString():'尚未读取'}</span></div>${battery(r)}<p class="muted">${demo?'模拟数据':'设备报告值，盒电量可能滞后'}</p></section><section class="card quick-sound"><div class="section-heading"><h2>声音体验</h2><span class="muted">${r?.eq!=null?`当前 EQ ${r.eq}`:'状态未知'}</span></div><div class="eq-options">${(d.kind==='studio'?[]:r?.presets.length?r.presets:[1,9]).map(p=>`<button id="eq-${p}" data-eq="${p}" ${busy||!d.connected||!c.eq?'disabled':''} aria-pressed="${r?.eq===p}">${eqLabel(p)}</button>`).join('')}</div>${d.kind==='studio'?studioCards(studios.get(d.id),busy,d.connected,observed,deviceCards()):''}</section>`}

function latestStudio(id:string){const s=studios.get(id),r=readings.get(id);return s&&r?{...s,reading:{...r,eq:s.reading.eq,presets:s.reading.presets}}:s}
async function studioAction(key?:string,value?:number){const d=current();if(!d||d.kind!=='studio'||busy)return;const focusKey=document.activeElement?.id;const before=latestStudio(d.id);const expected=key==='auto_pause'?before?.auto_pause:key==='eq'?before?.reading.eq:key==='dual_enabled'?before?.dual_enabled:key==='mode'?before?.anc?.mode:before?.anc?.level;const expectedMode=before?.anc?.mode??255;
 if(key&&value===expected)return;
 const g=generation;busy=true;error='';render();
 try{
  let result:StudioSnapshot;
  if(key){
   if(!before)throw Error('请先刷新设备状态');
   const update=demo?{key,value:value!,anc:key==='mode'?{mode:value!,level:value===2?2:0}:key==='level'?{mode:expectedMode,level:value!}:null}:await invoke<StudioSettingUpdate>('set_studio',{id:d.id,key,value,expected,expectedMode});
   if(update.key!==key)throw Error('设置回读不匹配');
   result=mergeStudioSetting(latestStudio(d.id)??before,update);
  }else result=demo?structuredClone(before??demoStudio()):await invoke<StudioSnapshot>('probe_studio',{id:d.id});
  if(g===generation){studios.set(d.id,result);readings.set(d.id,result.reading);if(!key&&!result.peers_error&&result.peers)rememberPeers(d.id,result.peers)}
 }catch(e){if(g===generation){if(key&&before){const result=invalidateStudioSetting(latestStudio(d.id)??before,key);studios.set(d.id,result);readings.set(d.id,result.reading)}else studios.delete(d.id);error=String(e)}}
 finally{busy=false;render();if(focusKey)document.getElementById(focusKey)?.focus({preventScroll:true})}}

async function studioPeerAction(address:string,action:string){
 const d=current();if(!d||d.kind!=='studio'||busy)return;const s=studios.get(d.id);if(!s)return;
 const g=generation;busy=true;error='';render();
 try{if(demo){const p=s.peers?.find(p=>p.address===address);if(p&&peerActionAllowed(p,action)){if(action==='connect')p.state=1;if(action==='disconnect')p.state=0;if(action==='preferred'){s.peers?.forEach(p=>p.preferred=0);p.preferred=1}if(action==='clear_preferred'){s.peers?.forEach(row=>{if(row.preferred!==null)row.preferred=0})}if(action==='auto_on')p.auto_connect=1;if(action==='auto_off')p.auto_connect=0;if(action==='unpair')s.peers=s.peers?.filter(x=>x.address!==address)}}
 else {const result=await invoke<{peers:Peer[];complete:boolean;notice:string|null}>('manage_studio_peer',{id:d.id,address,action});if(g===generation){s.peers=result.peers;s.peers_complete=result.complete;s.peers_notice=result.notice;s.peers_error=null}}if(g===generation&&!s.peers_error&&s.peers)rememberPeers(d.id,s.peers)}
 catch(e){if(g===generation){s.peers_error='操作结果未知，请刷新；'+String(e);error=String(e);setTimeout(()=>{if(g===generation&&current()?.id===d.id&&!busy)void refreshConnections(true)},1200)}}finally{busy=false;render()}
}
async function refreshConnections(quiet=false){
 const d=current();if(!d?.connected||d.kind!=='studio'||busy)return;
 const s=studios.get(d.id);if(!s){await studioAction();return}
 if(demo){render();return}
 const g=generation;busy=true;if(!quiet)error='';render();
 try{const result=await invoke<Pick<StudioSnapshot,'dual_enabled'|'dual_error'|'peers'|'peers_error'|'peers_complete'|'peers_notice'>>('refresh_studio_connections',{id:d.id});if(g===generation){Object.assign(s,result);if(!result.peers_error&&result.peers)rememberPeers(d.id,result.peers)}}
 catch(e){if(g===generation){s.peers_error=String(e);if(!quiet)error=String(e)}}finally{busy=false;render()}
}
function captureView(){
 const active=document.activeElement as HTMLElement|null;
 const search=document.querySelector<HTMLInputElement>('#setting-search');
 const menuSelect=document.querySelector<HTMLSelectElement>('select[aria-expanded="true"]');
 const menu=menuSelect?document.getElementById(menuSelect.getAttribute('aria-controls')??''):null;
 return {top:document.querySelector('main')?.scrollTop??0,left:document.querySelector('main')?.scrollLeft??0,x:scrollX,y:scrollY,focus:active?.id,search:search?.value??'',selection:active===search?[search?.selectionStart??0,search?.selectionEnd??0]:null,menu:menuSelect?.id,option:menu?[...menu.children].findIndex(x=>x.classList.contains('is-active')):-1};
}
function restoreView(v:ReturnType<typeof captureView>){
 const search=document.querySelector<HTMLInputElement>('#setting-search');
 if(search){search.value=v.search;const q=v.search.trim();document.querySelectorAll<HTMLElement>('.setting-line,.feature-row').forEach(row=>row.hidden=!!q&&!row.textContent?.includes(q));}
 if(v.focus)document.getElementById(v.focus)?.focus({preventScroll:true});
 if(search&&v.selection)search.setSelectionRange(v.selection[0],v.selection[1]);
 const select=v.menu?document.getElementById(v.menu) as HTMLSelectElement|null:null;
 if(select&&!select.disabled&&select.getAttribute('aria-expanded')!=='true'){select.focus({preventScroll:true});select.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));if(v.option>=0){select.dispatchEvent(new KeyboardEvent('keydown',{key:'Home',bubbles:true}));for(let i=0;i<v.option;i++)if(!select.options[i].disabled)select.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true}));}}
 const main=document.querySelector('main');if(main){main.scrollTop=v.top;main.scrollLeft=v.left;}window.scrollTo(v.x,v.y);
}
function render(){queueMicrotask(()=>{void ensureInitial();void ensureColor()});const view=captureView();const d=current(),r=d?readings.get(d.id):undefined,c=d?capability(d,r):null;const mounted=root;root=document.createElement('div');
 if(noticeWindow){const target=devices.find(x=>notice?.detail.includes(x.name));const nr=target?readings.get(target.id):undefined;root.innerHTML=`<main class="notification"><span class="eyebrow" data-tauri-drag-region>耳畔 · ${demo?'模拟通知':'设备通知'}</span>${icon(notice?.detail.includes('Studio'),nr)}<h2>${esc(notice?.title??'等待设备事件')}</h2><p>${esc(notice?.detail??'当前没有新通知')}</p>${notice?.kind!=='disconnected'?battery(nr):''}<button id="dismiss">关闭通知</button></main>`;reconcile(mounted,root);root=mounted;decorate();bind();return;}
 root.innerHTML=`<div ${closeDialog?'inert':''} data-busy="${busy}" class="shell ${panel?'compact':''}">${!panel?`<aside><div class="brand" data-tauri-drag-region><b>◉</b> 耳畔</div><p class="muted">让声音，自在相伴</p><button class="nav ${!settings?'active':''}" id="device-page">◉ &nbsp; 我的设备</button><button class="nav ${settings?'active':''}" id="settings">⚙ &nbsp; 偏好设置</button><div class="aside-bottom"><span class="dot"></span> ${demo?'演示环境':'Windows 蓝牙'}<p>FreeClip · FreeBuds Studio</p></div></aside>`:''}<main><header data-tauri-drag-region><div><span class="eyebrow">${panel?'QUICK CONTROLS':'PERSONAL AUDIO'}</span><h1>${settings?'偏好设置':panel?'控制中心':'我的设备'}</h1></div><div class="header-actions">${!panel?'<button id="center">控制中心 ↗</button>':'<button id="device-page">设备页 ↗</button>'}<button id="close" aria-label="关闭窗口">×</button></div></header>
 ${demo?'<div class="banner">演示模式 · 所有电量、连接和操作均为模拟数据</div>':!native?'<div class="banner">浏览器预览 · 无法访问真实蓝牙，请运行 Tauri 应用</div>':''}
 ${error?`<div class="error" role="alert">${esc(error)} <button id="clear-error">知道了</button></div>`:''}
 ${notificationError?`<div class="error" role="status">系统通知不可用：${esc(notificationError)} <button id="clear-notification-error">知道了</button></div>`:''}
 ${settings?`<section class="card system-card"><button id="quit" class="danger">退出系统</button></section>`:`<div class="device-tabs">${connectedFirst(devices,x=>x.connected).map(x=>`<button data-device="${esc(x.id)}" aria-pressed="${x.id===d?.id}" class="${x.id===d?.id?'selected':''}">${esc(x.name.replace('HUAWEI ',''))}<span class="status-dot ${x.connected?'on':''}"></span></button>`).join('')}<button id="scan" ${busy?'disabled':''}>↻ 刷新设备</button></div>
 <div class="device-content">${d?`<section class="card hero"><div class="device-heading"><span class="pill ${d.connected?'online':''}">${d.connected?(demo?'模拟连接':'已连接 · Windows'):'未连接'}</span><span class="muted">${demo?'模拟设备':'已配对设备'}</span></div>${icon(d.kind==='studio')}<h2>${esc(d.name)}</h2><p class="muted">${d.kind==='freeclip'?'开放聆听，自在随行':'沉浸于你的声音世界'}</p>${battery(r)}<p class="sample">${r?`采样于 ${new Date(r.sampled).toLocaleTimeString()} · ${Date.now()-r.sampled>60000?'数据已过期，请刷新':'设备报告值，盒电量可能滞后'}`:'等待读取电量'}</p><button class="primary" id="read" ${busy||!d.connected||!c?.read?'disabled':''}>${busy?'正在读取…':'读取电量与音效'}</button></section>
 <section class="card"><div class="section-heading"><h2>声音体验</h2><span class="muted">${r?.eq!=null?`当前 EQ ${r.eq}`:'状态未知'}</span></div><div class="eq-options">${(d.kind==='studio'?[]:r?.presets.length?r.presets:[1,9]).map(p=>`<button id="eq-${p}" data-eq="${p}" ${busy||!d.connected||!c?.eq?'disabled':' '} aria-pressed="${r?.eq===p}">${eqLabel(p)}<br><small>设备预设 ${p}</small></button>`).join('')}</div><p class="muted">${d.kind==='studio'?'Studio EQ 暂未开放；声音模式与级别可在下方直接调整。':'显示设备返回的全部预设；未知名称保留编号，操作后回读确认。'}</p>${d.kind==='studio'?studioCards(studios.get(d.id),busy,d.connected,observed,deviceCards()):''}</section>
 ${!panel&&d.kind==='freeclip'?featureCards(d):''}${!panel?`<section class="card metadata"><h2>设备信息</h2><dl><dt>型号</dt><dd>${esc(r?.model||'未读取')}</dd><dt>固件</dt><dd>${esc(r?.firmware||'未读取')}</dd><dt>连接来源</dt><dd>${demo?'模拟数据':'Windows Bluetooth API'}</dd></dl></section>`:''}`:`<section class="card empty">${icon()}<h2>等待你的耳机</h2><p>在 Windows 蓝牙设置中连接 FreeClip 或 FreeBuds Studio，<br>这里会自动更新连接状态。</p><button id="scan-empty">刷新已配对设备</button></section>`}
 </div>${demo?'<section class="demo-controls"><button id="simulate-connect">模拟连接 / 断开</button><button id="simulate-low">模拟低电量</button><button id="simulate-fail">模拟读取失败</button></section>':''}`}
 <footer>${panel?'点击托盘图标，随时回到这里':'耳畔 · 本地运行，无账号服务'}${!native&&!demo?' · 加 ?demo=1 可查看标记清晰的演示':''}</footer></main></div>
 ${notice?`<div class="toast" role="status"><strong>${esc(notice.title)}</strong><p>${esc(notice.detail)}</p><button id="dismiss">关闭通知</button></div>`:''}
`;
 desktopLayout(d,r);quickLayout(d,r);if(d?.kind==='studio'){root.querySelector('#eq-select')?.closest('.card')?.remove();}const v=peerView(),p=v.peers.find(p=>p.address===activePeer);if(p)root.insertAdjacentHTML('beforeend',peerSheet(p,d?.kind==='studio',busy,v.stale,deletePeer));else activePeer='';reconcile(mounted,root);root=mounted;decorate();if(!panel&&!noticeWindow)document.getElementById('close')?.remove();bind();const dialog=document.querySelector<HTMLDialogElement>('#peer-dialog');if(dialog){if(!dialog.open){dialog.showModal();enterSurface(dialog,'sheet');}if(view.focus?.startsWith('peer-')||view.focus?.startsWith('studio-peer-'))document.getElementById(view.focus)?.focus({preventScroll:true});else document.getElementById('peer-close')?.focus({preventScroll:true});}if(!closeDialog&&!dialog)restoreView(view);if(closeDialog)document.getElementById('cancel-close')?.focus({preventScroll:true});}
function on(id:string,fn:()=>void){const e=document.getElementById(id);if(e)e.onclick=fn;}
async function scan(){if(!native||demo)return;try{ingest(await invoke<Device[]>('list_devices'));error='';}catch(e){error=String(e);render()}}
async function read(preset?:number){const d=current();if(!d||busy)return;const started=generation;busy=true;error='';render();try{const r=demo?(d.kind==='studio'?demoStudio().reading:{model:'BTFT0017',firmware:'HarmonyOS 6.0.0.296(F001H003C00)',battery:[82,82,79,65],eq:preset??1,presets:[1,10,3,9],sampled:Date.now()} as Reading):await invoke<Reading>(preset===undefined?'read_device':'set_eq',{id:d.id,preset});if(started===generation&&current()?.id===d.id&&devices.find(x=>x.id===d.id)?.connected){readings.set(d.id,r);updateNotice(d.id,r);if(!panel&&!noticeWindow)tracker.battery(d,r,prefs).forEach(announce);}}catch(e){readings.delete(d.id);studios.delete(d.id);error=String(e);}finally{busy=false;render()}}
function bind(){
 const closePeer=()=>{const id=activePeer;const finish=()=>{activePeer='';deletePeer=false;render();document.getElementById('peer-card-'+id)?.focus({preventScroll:true})};const dialog=document.querySelector<HTMLDialogElement>('#peer-dialog');if(dialog)exitSurface(dialog,finish);else finish()};
 document.querySelectorAll<HTMLButtonElement>('[data-open-peer]').forEach(b=>b.onclick=()=>{activePeer=b.dataset.openPeer!;deletePeer=false;render()});
 on('peer-close',closePeer);on('peer-delete',()=>{deletePeer=true;render()});on('peer-delete-cancel',()=>{deletePeer=false;render()});
 const peerDialog=document.getElementById('peer-dialog');if(peerDialog)peerDialog.oncancel=e=>{e.preventDefault();closePeer()};

 document.querySelectorAll<HTMLButtonElement>('[data-studio-peer]').forEach(b=>b.onclick=()=>{if(b.dataset.action==='unpair'){activePeer='';deletePeer=false}void studioPeerAction(b.dataset.studioPeer!,b.dataset.action!)});
 for(const [id,target] of [['nav-sound','#eq-select'],['nav-gesture','#probe'],['nav-connect','#device-connections']])on(id,()=>{settings=false;render();const studioTarget=current()?.kind==='studio'?(id==='nav-connect'?'#studio-connections':id==='nav-gesture'?'#studio-auto_pause':'#studio-mode'):target;document.querySelector(studioTarget)?.scrollIntoView({block:'center'});document.querySelectorAll('.nav').forEach(n=>n.classList.toggle('active',n.id===id));document.getElementById(id)?.focus({preventScroll:true})});
 on('quick-notify',()=>{prefs.connected=!prefs.connected;save();render()});on('quick-theme',()=>{prefs.theme=prefs.theme==='dark'?'light':'dark';save();render()});
 const eq=document.querySelector<HTMLSelectElement>('#eq-select');if(eq)eq.onchange=()=>void read(Number(eq.value));
 const search=document.querySelector<HTMLInputElement>('#setting-search');if(search)search.oninput=e=>{const q=(e.target as HTMLInputElement).value.trim();document.querySelectorAll<HTMLElement>('.setting-line,.feature-row').forEach(row=>row.hidden=!!q&&!row.textContent?.includes(q))};
 on('refresh-connections',()=>void refreshConnections());on('studio-probe',()=>void studioAction());document.querySelectorAll<HTMLButtonElement>('[data-studio-mode]').forEach(b=>b.onclick=()=>void studioAction('mode',Number(b.dataset.studioMode)));document.querySelectorAll<HTMLSelectElement>('[data-studio]').forEach(e=>e.onchange=()=>void studioAction(e.dataset.studio,Number(e.value)));on('probe',()=>void featureAction());on('observe',()=>void observeEvents());
 document.querySelectorAll<HTMLButtonElement>('[data-eq]').forEach(b=>b.onclick=()=>void read(Number(b.dataset.eq)));
 document.querySelectorAll<HTMLSelectElement>('[data-feature]').forEach(s=>s.onchange=()=>void featureAction(s.dataset.feature,Number(s.value)));
 document.querySelectorAll<HTMLButtonElement>('[data-peer]').forEach(b=>b.onclick=()=>{if(b.dataset.action==='unpair'){activePeer='';deletePeer=false}void featureAction(undefined,undefined,b.dataset.peer,b.dataset.action)});
 on('clear-notification-error',()=>{notificationError='';render()});on('scan',()=>void scan().then(refreshCurrent));on('scan-empty',()=>void scan());on('read',refreshCurrent);on('clear-error',()=>{error='';render()});
 document.querySelectorAll<HTMLButtonElement>('[data-device]').forEach(b=>b.onclick=()=>{selected=b.dataset.device!;activePeer='';deletePeer=false;render()});
 on('settings',()=>{settings=true;render()});on('device-page',()=>{if(panel&&native)void invoke('show_window',{label:'main'});else {settings=false;render()}});on('center',()=>{if(native)void invoke('show_window',{label:'center'});else location.search='?demo=1&panel=1'});
 on('exit-options',openClose);on('close',()=>{if(native)void invoke('hide_window')});on('cancel-close',cancelClose);on('hide',()=>{closeDialog=false;render();if(native)void invoke('hide_window')});on('quit',()=>{if(native)void invoke('quit');else {closeDialog=false;error='浏览器预览不会退出桌面应用';render()}});
 on('dismiss',()=>{notice=null;render();if(native&&noticeWindow)void invoke('hide_window')});
 document.getElementById('theme')?.addEventListener('change',e=>{prefs.theme=(e.target as HTMLSelectElement).value as typeof prefs.theme;save()});
 (['connected','disconnected','low'] as const).forEach(k=>document.getElementById('pref-'+k)?.addEventListener('change',e=>{prefs[k]=(e.target as HTMLInputElement).checked;save()}));
 on('simulate-connect',()=>ingest(devices.map(x=>x.id===current()?.id?{...x,connected:!x.connected}:x)));on('simulate-low',()=>{const d=current();if(d){const r={model:'BTFT0017',firmware:'演示',battery:[15,15,18,null],eq:null,presets:[],sampled:Date.now()} as Reading;readings.set(d.id,r);tracker.battery(d,r,prefs).forEach(announce);render()}});on('simulate-fail',()=>{const d=current();if(d)readings.delete(d.id);error='模拟：蓝牙读取超时。连接状态未被改写，请重试。';render()});
}
window.addEventListener('storage',()=>{peerRecords=loadRecords(localStorage.getItem(peerStorageKey));prefs=preferences(localStorage.getItem('preferences'));applyTheme();render()});
document.addEventListener('keydown',e=>{if(closeDialog&&e.key==='Escape'){e.preventDefault();cancelClose()}if(closeDialog&&e.key==='Tab'){const buttons=[...document.querySelectorAll<HTMLButtonElement>('#exit-dialog button')];const first=buttons[0],last=buttons.at(-1);if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus({preventScroll:true})}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus({preventScroll:true})}}});
applyTheme();render();
if(demo)ingest([{id:'demo-freeclip',name:'HUAWEI FreeClip',kind:'freeclip',connected:true},{id:'demo-studio',name:'HUAWEI FreeBuds Studio',kind:'studio',connected:false}]);
if(native){void listen<{Ok?:Device[];Err?:string}>('devices',e=>{if(e.payload.Ok&&!demo)ingest(e.payload.Ok);else if(e.payload.Err){error=e.payload.Err;render()}});if(noticeWindow)void listen<Notice>('notice',e=>{notice=e.payload;render()});else void scan().then(()=>void ensureInitial());}

if(native){void listen<{id:string;result:{Ok?:Reading;Err?:string}}>('reading',e=>{const d=devices.find(d=>d.id===e.payload.id);if((!d||d.connected)&&e.payload.result.Ok){readings.set(e.payload.id,e.payload.result.Ok);updateNotice(e.payload.id,e.payload.result.Ok);if(d&&!panel&&!noticeWindow)tracker.battery(d,e.payload.result.Ok,prefs).forEach(announce)}else if(e.payload.result.Err){readings.delete(e.payload.id);studios.delete(e.payload.id)}render()});}
if(native&&!demo&&!panel&&!noticeWindow)setInterval(()=>{if(document.visibilityState==='visible'&&current()?.kind==='studio'&&studios.has(current()!.id)&&!settings&&!document.querySelector('.select-menu,dialog[open]'))void refreshConnections(true)},30000);
if(native&&!demo&&!panel&&!noticeWindow)setInterval(()=>{if(current()?.connected&&!busy&&!closeDialog)void read()},60000);







window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change',()=>{if(prefs.theme==='system')applyTheme()});


if(demo&&noticeWindow){notice={kind:'connected',title:'耳机已连接',detail:'HUAWEI FreeClip · 模拟通知'};readings.set('demo-freeclip',{model:'BTFT0017',firmware:'演示',battery:[82,82,79,65],eq:1,presets:[1,9],sampled:Date.now()});render()}

window.addEventListener('focus',()=>void ensureInitial());
