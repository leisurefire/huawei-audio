import './ui/styles.css';
import './ui/text-interaction.ts';
import {version as appVersion} from '../src-tauri/tauri.conf.json';
import {renderStartupSettings,type StartupState} from './startup-settings.ts';
import {renderDiagnostics,type DiagnosticStatus,type DiagnosticView} from './diagnostics.ts';
import {starRing,loadingStatus,markSettingPending} from './ui/loading.ts';
import {settingRow} from './ui/setting-row.ts';
import {settingIcon} from './ui/setting-icons.ts';
import {selectControl} from './ui/controls.ts';
import {deviceSummary,deviceInformation} from './ui/device-sections.ts';
import {groupDeviceModules} from './ui/device-layout.ts';
import {filterSettings} from './ui/settings-search.ts';
import {renderSidebar} from './ui/sidebar.ts';
import {deviceOrderStorageKey,loadDeviceOrder,orderedDevices,moveDevice,type DeviceOrderMove} from './ui/device-order.ts';
import {bindDeviceReorder} from './ui/device-reorder.ts';
import {escapeHtml as esc} from './ui/html.ts';
import {confirmConnection,connectionConfirmed,isConnectionAction,type ConnectionAction} from './peer-connection';
import {batteryMarkup} from './battery';
import {settingControl,settingValue,numericSelectControl} from './setting-control';
import {loadHistory,rememberConnected,panelDevices} from './history';
import {createCenterMotion,type Edge} from './center-motion';
import {renderProductCatalog} from './product-catalog';
import {enterSurface,exitSurface} from './motion';
import {productImage,installArtworkFallbacks} from './appearance';
import {reconcile} from './reconcile';
import {peerCards,peerSheet,peerActionPendingText,loadRecords,connectedFirst} from './devices';
import {studioCards,demoStudio,mergeStudioSetting,invalidateStudioSetting,type StudioSnapshot,type StudioSettingUpdate} from './studio';
import {decorate} from './decorate';
import {settingDescription,freeclipEqDescription} from './ui/setting-copy.ts';
import {labels,optionLabel,eqLabel,peerActionAllowed,demoFeatures,type Features,type Setting,type Peer} from './features';
import {invoke} from '@tauri-apps/api/core';
import {listen} from '@tauri-apps/api/event';
import {capability,EventTracker,preferences,type Device,type Reading,type Notice} from './model';
import {acceptsEvent,mergeBatteryEvent,validAnc,type EventBatch} from './events';
import {renderNotificationSettings,parseNotificationStatus,notificationActionAllowed,notificationTestFeedback,type NotificationAction,type NotificationSettingsState,type NotificationPreference} from './notification-settings';
import {deviceProfiles,profileFor,isExtended,isDeviceKind,batterySlots} from './catalog';
import {supportedCards,supportedPeerSheet,demoSupported,demoSupportedReading,mergeSupportedUpdate,invalidateSupportedControl,latestSupportedReading,sourceKey,type SupportedSnapshot,type SupportedUpdate} from './supported';
let root=document.querySelector<HTMLDivElement>('#app')!;
installArtworkFallbacks(document);
const params=new URLSearchParams(location.search),panel=params.has('panel'),noticeWindow=params.has('notice');
const native='__TAURI_INTERNALS__' in window,demo=native?await invoke<boolean>('preview_mode'):params.has('demo');
document.documentElement.dataset.panel=String(panel);
if(panel&&native)root.style.visibility='hidden';
const compositionCenter=panel&&native?(await invoke<boolean>('center_composition'))===true:false;
document.documentElement.dataset.compositionCenter=String(compositionCenter);
let dragRegionFrame=0;
function syncCenterDrag(){
 if(!compositionCenter||dragRegionFrame)return;
 dragRegionFrame=requestAnimationFrame(()=>{dragRegionFrame=0;const header=root.querySelector('main>header'),actions=header?.querySelector('.header-actions');const r=header?.getBoundingClientRect(),a=actions?.getBoundingClientRect();const y=Math.max(0,r?.top??0),bottom=Math.min(innerHeight,r?.bottom??0);const regions=r&&bottom>y?[[Math.max(0,r.left),y,Math.max(0,(a?.left??r.right)-8-Math.max(0,r.left)),bottom-y]]:[];void invoke('center_drag_regions',{regions})});
}
if(compositionCenter){window.addEventListener('resize',syncCenterDrag);document.addEventListener('scroll',syncCenterDrag,true);new ResizeObserver(syncCenterDrag).observe(root)}
const centerMotion=panel?createCenterMotion(root,generation=>{if(native)void invoke('finish_center_close',{generation})}):null;
if(panel&&native){
 await listen<{edge:Edge;generation:number}>('center-open',({payload:s})=>{if(compositionCenter){root.style.visibility='visible';root.inert=false;syncCenterDrag()}else centerMotion!.open(s.edge,s.generation)});
 await listen<{edge:Edge;generation:number}>('center-close',({payload:s})=>{if(compositionCenter)root.inert=true;else centerMotion!.close(s.edge,s.generation)});
}
document.documentElement.dataset.nativeFrame=String(native&&!panel&&!noticeWindow);
let generation=0;
let pendingControl:{id:string;value:number}|null=null;
async function changeSetting(control:HTMLSelectElement|HTMLInputElement,action:(value:number)=>Promise<void>){if(busy)return;const value=settingValue(control);pendingControl={id:control.id,value};try{await action(value)}finally{pendingControl=null}}
let prefs=preferences(localStorage.getItem('preferences')),devices:Device[]=[],selected='',readings=new Map<string,Reading>(),error='',scanError='',scanning=false,notificationError='',busy=false,settings=false,about=false,notice:Notice|null=null;
const sidebarCollapsedKey='sidebar-collapsed-v1';
let sidebarCollapsed=localStorage.getItem(sidebarCollapsedKey)==='true',settingSearch='';
let refreshBusy=false;
let diagnosticView:DiagnosticView={status:null,busy:false,error:''};
async function diagnosticAction(action:'refresh'|'set'|'open',enabled?:boolean){
 if(!native||demo||diagnosticView.busy)return;
 diagnosticView.busy=true;diagnosticView.error='';render();
 try{
  if(action==='open')await invoke('open_diagnostic_directory');
  diagnosticView.status=await invoke<DiagnosticStatus>(action==='set'?'set_diagnostic_logging':'diagnostic_status',action==='set'?{enabled}:{});
 }catch(e){diagnosticView.error=String(e)}finally{diagnosticView.busy=false;render()}
}
let pendingEq:number|null=null;
const isIoDeferred=(e:unknown)=>/EARPAN_IO_DEFERRED|设备操作正在进行|另一个耳畔读取、观察或控制操作正在进行/.test(String(e));
const deferredReads=new Map<string,ReturnType<typeof setTimeout>>();
function deferInitial(id:string){if(deferredReads.has(id))return;const g=generation;deferredReads.set(id,setTimeout(()=>{deferredReads.delete(id);if(g===generation&&devices.some(d=>d.id===id&&d.connected)){initializedDevices.delete(id);void ensureInitial();}},2500));}
const selectedProductKey='selected-audio-product';
if(native&&!demo)selected=localStorage.getItem(selectedProductKey)??'';
function selectProduct(id:string){selected=id;if(native&&!demo)try{localStorage.setItem(selectedProductKey,id)}catch{}activePeer='';deletePeer=false;render();}
const historyKey='connected-products-v1';
let history=loadHistory(localStorage.getItem(historyKey)),connecting='',connectionTimer:ReturnType<typeof setTimeout>|undefined;
const orderStorageKey=demo?deviceOrderStorageKey+'-preview':deviceOrderStorageKey;
let deviceOrder=loadDeviceOrder(localStorage.getItem(orderStorageKey));
function knownDeviceIds(){return [...connectedFirst(devices,d=>d.connected).map(d=>d.id),...history.map(d=>d.id)];}
function syncDeviceOrder(){
 const saved=localStorage.getItem(orderStorageKey);
 deviceOrder=loadDeviceOrder(JSON.stringify([...loadDeviceOrder(saved),...knownDeviceIds()]));
 const next=JSON.stringify(deviceOrder);
 if(next!==saved)try{localStorage.setItem(orderStorageKey,next)}catch{/* Keep this window's order; a manual save reports failure. */}
}
function reorderDevice(move:DeviceOrderMove){
 const next=moveDevice(loadDeviceOrder(localStorage.getItem(orderStorageKey)),knownDeviceIds(),move.movedId,move.targetId,move.placement);
 if(JSON.stringify(next)===JSON.stringify(deviceOrder))return;
 deviceOrder=next;
 try{localStorage.setItem(orderStorageKey,JSON.stringify(next))}catch{error='设备顺序未能保存，另一窗口可能未同步';}
 render();
 const item=[...document.querySelectorAll<HTMLElement>('[data-sort-device]')].find(item=>item.dataset.sortDevice===move.movedId);
 item?.focus({preventScroll:true});
 const status=document.getElementById('device-order-status');if(status)status.textContent='已调整设备顺序';
}
function visibleDevices(){return panel?(scanError?[]:panelDevices(devices)):devices}
async function reconnectDevice(id:string){
 if(connecting||!history.some(d=>d.id===id))return;connecting=id;error='';render();
 try{if(!native||demo)throw Error('预览环境不会连接真实设备');await invoke('connect_device',{id});await scan();if(devices.some(d=>d.id===id&&d.connected)){connecting='';render();return}
 connectionTimer=setTimeout(()=>{if(connecting===id){connecting='';error='暂时未能连接，请确认设备已开机并在附近';render()}},20000);
 }catch(e){connecting='';error=String(e);render()}
}
function historyCards(){return history.length?`<section class="known-products" id="recent-devices"><h2>最近连接</h2>${orderedDevices(history,deviceOrder).map(d=>`<button class="known-product" data-reconcile-key="recent-${esc(d.id)}" data-sort-device="${esc(d.id)}" data-reconnect="${esc(d.id)}" title="${esc(d.name)}" ${connecting?'disabled':''}>${productImage(d.kind,undefined,d.name)}<span><strong>${esc(d.name.replace('HUAWEI ',''))}</strong><small>${connecting===d.id?starRing()+'正在连接…':'连接'}</small></span></button>`).join('')}</section>`:'<section class="card empty"><h2>连接你的设备</h2><p class="muted">请在 Windows 蓝牙设置中连接耳机。</p></section>'}
const tracker=new EventTracker(!demo);
const notificationEnvironment=demo?'preview':native?'native':'browser';
const startupState:StartupState={enabled:null,busy:false,error:''};
async function syncStartup(enabled?:boolean){
 if(!native||demo||startupState.busy)return;
 startupState.busy=true;startupState.error='';render();
 try{
  const result=enabled===undefined?await invoke<unknown>('autostart_status'):await invoke<unknown>('set_autostart',{enabled});
  if(typeof result!=='boolean')throw Error('启动设置返回了无效状态');
  startupState.enabled=result;
 }catch(e){
  startupState.enabled=null;startupState.error='无法同步开机自启设置：'+String(e);
 }finally{startupState.busy=false;render();}
}
const notificationSettings:NotificationSettingsState={status:null,busy:null,error:'',feedback:''};
async function notificationAction(action:NotificationAction){
 if(!notificationActionAllowed(action,notificationEnvironment,notificationSettings))return;
 const focused=document.activeElement?.id;notificationSettings.busy=action;notificationSettings.error='';notificationSettings.feedback='';render();
 try{
  if(action==='refresh')notificationSettings.status=parseNotificationStatus(await invoke('notification_status'));
  else if(action==='test'){
   notificationSettings.feedback=notificationTestFeedback(await invoke('test_notification'));
   notificationSettings.status=parseNotificationStatus(await invoke('notification_status'));
  }else {await invoke('open_notification_settings');notificationSettings.feedback='已打开 Windows 通知设置。调整后会自动更新状态。'}
 }catch(e){notificationSettings.error=String(e);if(action==='refresh')notificationSettings.status=null;}
 finally{notificationSettings.busy=null;render();if(focused)document.getElementById(focused)?.focus({preventScroll:true})}
}
const features=new Map<string,Features>();
const studios=new Map<string,StudioSnapshot>();
const supported=new Map<string,SupportedSnapshot>();
let catalogOpen=false;
const connectedSince=new Map<string,number>(),ancUpdated=new Map<string,number>(),batteryEventUpdated=new Map<string,number>();
const wearStates=new Map<string,string>(),pendingPeers=new Set<string>(),peersRefreshed=new Map<string,number>();
let eventCursor:number|null=null,eventPolling=false;
async function syncDeviceEvents(){
 if(eventPolling||busy)return;eventPolling=true;
 try{
  const batch=await invoke<EventBatch>('device_events',{after:eventCursor});
  if(!Array.isArray(batch?.events)||!Number.isSafeInteger(batch.cursor)||busy)return;
  const previous=eventCursor;eventCursor=batch.cursor;
  for(const e of batch.events){
   const d=devices.find(d=>d.id===e.id);
   if(previous===null||e.sequence<=previous||!acceptsEvent(e,d,connectedSince.get(e.id)??Infinity))continue;
   const r=readings.get(e.id);
   if(r&&(e.battery||e.charging!==null)&&e.sampled>=(batteryEventUpdated.get(e.id)??0)){
    const next=mergeBatteryEvent(r,e);readings.set(e.id,next);batteryEventUpdated.set(e.id,e.sampled);
    const s=studios.get(e.id);if(s)s.reading={...s.reading,battery:next.battery,charging:next.charging,sampled:next.sampled};
    updateNotice(e.id,next);if(!panel&&!noticeWindow)tracker.battery(d!,next,prefs).forEach(announce);
   }
   const s=studios.get(e.id);
   if(s&&validAnc(e.anc)&&e.sampled>=(ancUpdated.get(e.id)??0)){s.anc=e.anc;ancUpdated.set(e.id,e.sampled)}
   if(d?.kind==='freeclip'&&(e.in_ear===0||e.in_ear===1))wearStates.set(e.id,`最近事件：${e.in_ear===1?'已佩戴':'未佩戴'} · ${new Date(e.sampled).toLocaleTimeString()}`);
   if(e.peers_changed&&e.sampled>(peersRefreshed.get(e.id)??0)){
    pendingPeers.add(e.id);const snapshot=s??features.get(e.id);if(snapshot)snapshot.peers_error='设备连接发生变化，等待更新';
   }
  }
  if(batch.events.length)render();
 }catch{/* Local mailbox failure does not change device state or send Bluetooth commands. */}
 finally{eventPolling=false}
 if(!noticeWindow&&!busy&&(!native||document.hasFocus()))await refreshEventPeers();
}
async function refreshEventPeers(){
 const id=[...pendingPeers].find(id=>devices.some(d=>d.id===id&&d.connected)&&Date.now()-(peersRefreshed.get(id)??0)>=3000);if(!id||busy||refreshBusy)return;
 const d=devices.find(d=>d.id===id)!,epoch=connectedSince.get(id),revision=peerRevision;
 pendingPeers.delete(id);refreshBusy=true;const started=Date.now();render();
 try{
  if(d.kind==='studio'){
   const result=await invoke<Pick<StudioSnapshot,'dual_enabled'|'dual_error'|'peers'|'peers_error'|'peers_complete'|'peers_notice'>>('refresh_studio_connections',{id});
   const s=studios.get(id);if(s&&revision===peerRevision&&connectedSince.get(id)===epoch&&devices.find(d=>d.id===id)?.connected){Object.assign(s,result);if(!result.peers_error&&result.peers)rememberPeers(id,result.peers)}
  }else if(d.kind==='freeclip'){
   const peers=await invoke<Peer[]>('refresh_freeclip_connections',{id});const f=features.get(id);
   if(f&&revision===peerRevision&&connectedSince.get(id)===epoch&&devices.find(d=>d.id===id)?.connected){f.peers=peers;f.peers_error=null;rememberPeers(id,peers)}
  }
 }catch(e){if(isIoDeferred(e)){pendingPeers.add(id);return}const s=d.kind==='studio'?studios.get(id):features.get(id);if(s&&revision===peerRevision&&connectedSince.get(id)===epoch)s.peers_error=`事件刷新失败，稍后自动重试；${String(e)}`}
 finally{if(connectedSince.get(id)===epoch)peersRefreshed.set(id,Math.max(peersRefreshed.get(id)??0,started));refreshBusy=false;render()}
}
const peerStorageKey=demo?'demo-peer-records':'peer-records';
let peerRecords=loadRecords(localStorage.getItem(peerStorageKey));
let activePeer='',deletePeer=false;
let peerRevision=0;
let peerPending:{id:string;address:string;action:string;text:string}|null=null;
let peerFailure:{id:string;address:string;action:ConnectionAction;text:string}|null=null;
async function recoverPeerConnection(d:Device,address:string,action:ConnectionAction,g:number){
 const epoch=connectedSince.get(d.id),revision=peerRevision;
 const currentOperation=()=>g===generation&&revision===peerRevision&&connectedSince.get(d.id)===epoch&&!!devices.find(x=>x.id===d.id)?.connected;
 if(!currentOperation())return;
 error='';peerPending={id:d.id,address,action,text:action==='connect'?'正在确认连接…':'正在确认断开…'};render();
 const outcome=await confirmConnection({address,action,current:currentOperation,read:async()=>{
  if(d.kind==='studio'){
   const result=await invoke<Pick<StudioSnapshot,'dual_enabled'|'dual_error'|'peers'|'peers_error'|'peers_complete'|'peers_notice'>>('refresh_studio_connections',{id:d.id,fresh:true});
   if(!currentOperation())return [];
   if(result.peers_error||!result.peers)throw Error(result.peers_error??'列表未返回');
   const s=studios.get(d.id);if(s)Object.assign(s,result);
   rememberPeers(d.id,result.peers);render();return result.peers;
  }
  const peers=await invoke<Peer[]>('refresh_freeclip_connections',{id:d.id,fresh:true});
  if(!currentOperation())return [];
  const f=features.get(d.id);if(f){f.peers=peers;f.peers_error=null}
  rememberPeers(d.id,peers);render();return peers;
 }});
 if(outcome==='unconfirmed'){
  const text=action==='connect'?'暂未确认手机或设备已连接，请检查目标设备蓝牙；列表会继续自动更新':'暂未确认设备已断开，列表会继续自动更新';
  peerFailure={id:d.id,address,action,text};error=text;
 }
}
function settlePeerFailure(id:string,peers:Peer[]){
 if(peerFailure?.id===id&&connectionConfirmed(peers,peerFailure.address,peerFailure.action)){
  if(error===peerFailure.text)error='';peerFailure=null;
 }
}
function rememberPeers(id:string,peers:Peer[]){settlePeerFailure(id,peers);peerRecords={...peerRecords,...loadRecords(localStorage.getItem(peerStorageKey)),[id]:{sampled:Date.now(),peers:structuredClone(peers)}};try{localStorage.setItem(peerStorageKey,JSON.stringify(peerRecords))}catch{error='设备记录未能保存'}}
function peerView(){const d=current();const snapshot=d?.kind==='studio'?studios.get(d.id):d?.kind==='freeclip'?features.get(d.id):d?supported.get(d.id):undefined;const live=!!d?.connected&&!!snapshot&&Array.isArray(snapshot.peers)&&!snapshot.peers_error;const cached=d?peerRecords[d.id]:undefined;return {peers:live?snapshot!.peers!:cached?.peers??[],stale:!live,sampled:cached?.sampled}}
function deviceCards(){const v=peerView();return peerCards(v.peers,v.stale,v.sampled)}
const initializedDevices=new Set<string>();
async function ensureInitial(){
 const d=current();if((!native&&!demo)||noticeWindow||settings||about||(native&&!demo&&!document.hasFocus())||busy||refreshBusy||scanning||!!scanError||!d?.connected||initializedDevices.has(d.id))return;
 initializedDevices.add(d.id);
 if(d.kind==='studio'){await studioAction();return}
 if(isExtended(d.kind)){await supportedAction();return}
 await read();if(d.kind==='freeclip'&&current()?.id===d.id&&current()?.connected&&readings.has(d.id))await featureAction();
}
function featureCards(d:Device){
 const f=features.get(d.id);
 const rows=f?.settings.map(s=>{
  const label=labels[s.key]??s.key;
  const description=!s.options.length?'当前仅支持查看，暂不可调整':settingDescription(s.key);
  return settingRow({label,description,icon:settingIcon(s.key),controlId:`feature-${s.key}`,content:settingControl('feature',s.key,label,s.value,Object.fromEntries(s.options.map(v=>[v,optionLabel(s.key,v)])),busy||!d.connected||s.value===null||!s.options.includes(s.value),description)});
 }).join('');
 return `<section class="card feature-card" id="freeclip-interaction"><div class="section-heading"><h2>耳机设置</h2></div>${rows??`<p class="muted">${refreshBusy&&d.connected?loadingStatus('正在读取耳机设置…'):'尚未读取耳机设置'}</p>`}<p class="muted wear-status">${esc(wearStates.get(d.id)??'尚未取得佩戴事件，状态未知')}</p></section><section class="card feature-card" id="device-connections"><h2>设备管理</h2>${f?.peers_error?'<p class="muted">设备状态未更新，等待自动更新</p>':''}${deviceCards()}</section>`;
}
async function featureAction(key?:string,value?:number,address?:string,action?:string){const focusKey=document.activeElement?.id;const d=current();if(!d||d.kind!=='freeclip'||busy||(!key&&!address&&refreshBusy))return;const foreground=!!key||!!address;if(address){peerRevision++;peerFailure=null;peerPending={id:d.id,address,action:action!,text:peerActionPendingText(action!)}}const revision=peerRevision;if(foreground)busy=true;else refreshBusy=true;error='';const g=generation;render();try{let f=features.get(d.id);if(demo){if(!f)f=demoFeatures();if(key){const s=f.settings.find(s=>s.key===key);if(s&&s.options.includes(value!))s.value=value!}else if(address){const p=f.peers.find(p=>p.address===address);if(p&&peerActionAllowed(p,action!)){if(action==='connect')p.state=1;if(action==='disconnect')p.state=0;if(action==='preferred'){for(const row of f.peers)row.preferred=0;p.preferred=1}if(action==='clear_preferred'){for(const row of f.peers)if(row.preferred!==null)row.preferred=0}if(action==='auto_on')p.auto_connect=1;if(action==='auto_off')p.auto_connect=0;if(action==='unpair')f.peers=f.peers.filter(x=>x.address!==address)}}}else if(address){const peers=await invoke<Peer[]>('manage_peer',{id:d.id,address,action});if(f){f.peers=peers;f.peers_error=null}}else if(key){const s=await invoke<Setting>('set_feature',{id:d.id,key,value});if(f)f.settings=f.settings.map(x=>x.key===key?s:x)}else{f=await invoke<Features>('probe_features',{id:d.id})}if(g===generation&&(foreground||revision===peerRevision)&&f){features.set(d.id,f);if(!f.peers_error)rememberPeers(d.id,f.peers)}}catch(e){if(isIoDeferred(e)){if(foreground)error='设备暂忙，本次未修改，请稍后再试';else deferInitial(d.id);return}if(address&&isConnectionAction(action!)){const f=features.get(d.id);if(f)f.peers_error='正在确认设备连接状态';await recoverPeerConnection(d,address,action!,g);return}error=String(e);if(key){const f=features.get(d.id);if(f)f.settings=f.settings.map(s=>s.key===key?{...s,value:null,options:[],error:String(e)}:s)}else if(address){const f=features.get(d.id);if(f){f.peers=[];f.peers_error='操作结果未知，等待自动更新；'+String(e)}}else if(!features.has(d.id)){features.delete(d.id)}}finally{if(address)peerPending=null;if(foreground)busy=false;else refreshBusy=false;render();if(foreground&&focusKey)document.getElementById(focusKey)?.focus({preventScroll:true})}}

const icon=(studio=false,r?:Reading,d=current())=>productImage(d?.kind??studio,(r??readings.get(d?.id??''))?.appearance,d?.name);

function applyTheme(){const previewTheme=demo?params.get('previewTheme'):null;document.documentElement.dataset.theme=previewTheme==='light'||previewTheme==='dark'?previewTheme:'system';if(native){void invoke<boolean>('set_native_theme',{theme:prefs.theme}).then(ok=>{document.documentElement.dataset.mica=String(ok);return invoke('center_appearance',{solid:localStorage.getItem('center-material')==='solid'})}).catch(()=>{document.documentElement.dataset.mica='false'})}}
function save(){localStorage.setItem('preferences',JSON.stringify(prefs));applyTheme();}
function current(){const rows=visibleDevices();return rows.find(d=>d.id===selected)??rows.find(d=>d.connected)??rows[0];}
const pendingConnectionNotices=new Map<string,string>();
async function announce(n:Notice){
 if(demo){notice=n;render();return}if(!native||panel||noticeWindow)return;
 const id=n.device_id??'',d=devices.find(d=>d.id===id),token=n.event_id??'';
 let r=readings.get(id),timer:ReturnType<typeof setTimeout>|undefined;
 if(n.kind==='connected'){
  pendingConnectionNotices.set(id,token);
  try{const result=await Promise.race([invoke<Reading>('connection_battery',{id}),new Promise<null>(resolve=>{timer=setTimeout(()=>resolve(null),12000)})]);if(result&&Array.isArray(result.battery)&&Number.isFinite(result.sampled))r=result;}catch{r=undefined}finally{clearTimeout(timer)}
  if(pendingConnectionNotices.get(id)!==token||!devices.some(d=>d.id===id&&d.connected)||!prefs.connected)return;
  pendingConnectionNotices.delete(id);
 }
 try{await invoke('notify',{notice:{...n,device_name:d?.name??n.detail,appearance:r?.appearance??null,battery:n.kind!=='disconnected'&&r&&Date.now()-r.sampled<=15000?r.battery:[]}})}catch(e){notificationError=String(e);render()}
}
function updateNotice(id:string,r:Reading){if(native&&!demo&&!panel&&!noticeWindow&&Date.now()-r.sampled<=60000)void invoke<{group:string;status:string}[]>('update_notification',{id,kind:devices.find(d=>d.id===id)?.kind,battery:r.battery}).then(results=>{if(results.some(r=>r.status==='failed'))throw new Error('Windows 未能更新已有通知；没有重新弹出通知')}).catch(e=>{notificationError=String(e);render()});}
function ingest(next:Device[]){if(!demo){history=rememberConnected(loadHistory(localStorage.getItem(historyKey)),next);try{localStorage.setItem(historyKey,JSON.stringify(history))}catch{}}if(connecting&&next.some(d=>d.id===connecting&&d.connected)){connecting='';clearTimeout(connectionTimer)}if(JSON.stringify(next)===JSON.stringify(devices)){syncDeviceOrder();return;}const notices=tracker.connections(next,prefs);for(const d of devices){if(d.connected&&!next.find(n=>n.id===d.id)?.connected){pendingConnectionNotices.delete(d.id);connectedSince.delete(d.id);ancUpdated.delete(d.id);batteryEventUpdated.delete(d.id);wearStates.delete(d.id);pendingPeers.delete(d.id);peersRefreshed.delete(d.id);initializedDevices.delete(d.id);readings.delete(d.id);features.delete(d.id);studios.delete(d.id);supported.delete(d.id);generation++}}for(const d of next){if(d.connected&&!devices.find(old=>old.id===d.id)?.connected)connectedSince.set(d.id,Date.now())}devices=next;syncDeviceOrder();if(!devices.some(d=>d.id===selected))selected=(devices.find(d=>d.connected)??devices[0])?.id??'';render();if(!panel&&!noticeWindow)notices.forEach(announce);}
function battery(r?:Reading,kind=current()?.kind as string|undefined){return batteryMarkup(r,kind)}
function desktopLayout(d:Device|undefined,r:Reading|undefined){
 if(panel)return;
  if(!about&&(settings||d))root.querySelector('main>header')?.insertAdjacentHTML('beforeend',`<div class="device-tools"><input id="setting-search" type="search" aria-label="${settings?'搜索偏好设置':'搜索当前设备设置'}" placeholder="搜索设置"></div>`);
 if(settings||about||!d||isExtended(d.kind))return;
 const host=root.querySelector('.device-content');if(!host)return;const c=capability(d,r);
 host.innerHTML=`${deviceSummary(d,r,demo)}<h3 class="group-label">声音体验</h3><section class="card">${settingRow({label:'音效',description:r?.eq!=null?freeclipEqDescription:'尚未读取音效，连接后自动更新',layout:'setting',icon:'sliders',controlId:'eq-select',content:numericSelectControl({id:'eq-select',label:'音效',describedBy:'eq-select-description',disabled:busy||!d.connected||!c.eq||r?.eq==null,value:r?.eq,options:Object.fromEntries((d.kind!=='freeclip'?[]:r?.presets.length?r.presets:[1,9]).map(value=>[value,eqLabel(value)]))})})}</section>${d.kind==='freeclip'?featureCards(d):d.kind==='studio'?studioCards(studios.get(d.id),busy,d.connected,deviceCards()):''}${deviceInformation(d,r)}`;
 const connections=host.querySelector('#studio-connections,#device-connections');if(connections)host.querySelector('.summary-card')?.after(connections);
}
function quickLayout(d:Device|undefined,r:Reading|undefined){if(!panel||!d||about)return;const host=root.querySelector('.device-content');if(!host)return;const c=capability(d,r);host.innerHTML=`<div class="quick-grid"><div class="quick-tile device-tile">${icon(d.kind==='studio')}<span>${esc(d.name.replace('HUAWEI ',''))}<small>${demo?'模拟 · ':''}${d.connected?'已连接':'未连接'}</small></span></div></div><section class="card quick-battery"><div class="section-heading"><h2>${profileFor(d.kind)?.form==='glasses'?'设备电量':'耳机电量'}</h2><span class="muted">${r?new Date(r.sampled).toLocaleTimeString():'尚未读取'}</span></div>${battery(r)}<p class="muted">${demo?'模拟数据':'设备报告值，盒电量可能滞后'}</p></section><section class="card quick-sound"><div class="section-heading"><h2>声音体验</h2><span class="muted">${r?.eq!=null?'当前：'+esc(eqLabel(r.eq)):'状态未知'}</span></div><div class="eq-options">${(d.kind!=='freeclip'?[]:r?.presets.length?r.presets:[1,9]).map(p=>`<button id="eq-${p}" data-eq="${p}" ${busy||!d.connected||!c.eq?'disabled':''} aria-pressed="${r?.eq===p}">${eqLabel(p)}</button>`).join('')}</div>${d.kind==='studio'?studioCards(studios.get(d.id),busy,d.connected,deviceCards()):''}</section>`}

function catalogPanel(){return panel?'':renderProductCatalog(catalogOpen,devices)}
function extendedLayout(d:Device|undefined,r:Reading|undefined){
 if(!d||!isExtended(d.kind)||settings||about)return;
 const host=root.querySelector('.device-content');if(!host)return;
 const cards=supportedCards(d.kind,supported.get(d.id),busy,d.connected,deviceCards(),refreshBusy);
 if(panel){
  host.querySelector('.quick-sound')?.remove();host.insertAdjacentHTML('beforeend',cards);
  const readButton=host.querySelector('#read');if(readButton){readButton.setAttribute('aria-label','读取电量');const caption=readButton.querySelector('small');if(caption)caption.textContent='电量与连接'}
  const note=host.querySelector('.quick-battery>.muted');if(note)note.textContent=demo?'模拟数据':'设备报告值';
  return;
 }
 host.innerHTML=`${deviceSummary(d,r,demo)}${cards}${deviceInformation(d,r)}`;
}
async function probeClip2Extra(key:string){
 const d=current(),before=d?supported.get(d.id):undefined;
 if(d?.kind!=='freeclip2'||!d.connected||!before?.identity_verified||busy||refreshBusy||!['spatial','head_motion','noisy_volume'].includes(key))return;
 const g=generation;refreshBusy=true;error='';render();
 try{
  const update=demo?demoClip2Extra(key):await invoke<SupportedUpdate>('probe_clip2_extra',{id:d.id,key});
  if(update.state.key!==key)throw Error('测试功能回读不匹配');
  if(g===generation&&devices.find(x=>x.id===d.id)?.connected){supported.set(d.id,mergeSupportedUpdate(supported.get(d.id)??before,update));}
 }catch(e){if(g===generation){error=String(e);const snapshot=supported.get(d.id)??before;supported.set(d.id,mergeSupportedUpdate(snapshot,{state:{key,fields:{},error:String(e)},controls:[],sampled:Date.now()}));}}
 finally{refreshBusy=false;render()}
}
function demoClip2Extra(key:string):SupportedUpdate{
 const entries:[string,number,number[]][]=key==='spatial'?[['spatial_mode',0,[0,1,2]],['spatial_scene',0,[0,1,2,3]]]:key==='head_motion'?[['head_motion_enabled',0,[0,1]],['head_motion_nod',1,[0,1,2]],['head_motion_shake',2,[0,1,2]]]:[['noisy_volume',0,[0,1]]];
 return {state:{key,fields:key==='spatial'?{1:[24],2:[0],3:[0]}:key==='head_motion'?{1:[11],2:[0],3:[1],4:[2]}:{1:[0]},error:null},controls:entries.map(([key,value,options])=>({key,value,options})),sampled:Date.now()};
}
async function supportedAction(key?:string,value?:number){
 const d=current();if(!d?.connected||!isExtended(d.kind)||busy||(!key&&refreshBusy))return;
 const before=supported.get(d.id),control=key?before?.controls.find(c=>c.key===key):undefined;
 if(key&&(!before?.identity_verified||control?.value==null||value===undefined||!control.options.includes(value)||control.value===value))return;
 const focusKey=document.activeElement?.id,g=generation;if(key)busy=true;else refreshBusy=true;error='';render();
 try{
  let result:SupportedSnapshot;
  if(key){
   let update:SupportedUpdate;
   if(demo){
    const state=structuredClone(before!.states.find(s=>s.key===sourceKey(key))!);
    if(key==='anc_mode')state.fields[1]=[0,value!];
    else if(key==='anc_level')state.fields[1]=[value!,before!.controls.find(c=>c.key==='anc_mode')?.value??0];
    else if(key.startsWith('double_')||key.startsWith('triple_'))state.fields[key.endsWith('_left')?1:2]=[value!];
    else if(key==='swipe')state.fields={1:[value!],2:[value!]};
    else if(key.startsWith('spatial_'))state.fields[key==='spatial_mode'?2:3]=[value!];
    else if(key.startsWith('head_motion_'))state.fields[key==='head_motion_enabled'?2:key==='head_motion_nod'?3:4]=[value!];
    else state.fields[['eq','latency','quality'].includes(key)?2:1]=[value!];
    const controls=before!.controls.filter(c=>sourceKey(c.key)===state.key&&!(key==='anc_mode'&&c.key==='anc_level')).map(c=>c.key===key?{...c,value:value!}:c);
    if(key==='anc_mode'&&value!==0){const p=profileFor(d.kind)!,options=Object.keys(value===2?p.awareness_levels??{}:p.anc_levels??{}).map(Number);if(options.length){state.fields[1][0]=options[0];controls.push({key:'anc_level',value:options[0],options})}}
    update={state,controls,sampled:Date.now()};
   }else update=await invoke<SupportedUpdate>('set_supported',{id:d.id,key,value,expected:control!.value,expectedMode:before!.controls.find(c=>c.key==='anc_mode')?.value??null});
   if(update.state.key!==sourceKey(key))throw Error('设置回读不匹配，等待自动更新');
   result=mergeSupportedUpdate(latestSupportedReading(supported.get(d.id)??before!,readings.get(d.id)),update);
  }else result=demo?demoSupported(d.kind):await invoke<SupportedSnapshot>('probe_supported',{id:d.id});
  if(g===generation&&devices.find(x=>x.id===d.id)?.connected){supported.set(d.id,result);readings.set(d.id,result.reading);if(!key&&!result.peers_error)rememberPeers(d.id,result.peers)}
 }catch(e){if(g===generation){if(isIoDeferred(e)){if(key)error='设备暂忙，本次未修改，请稍后再试';else deferInitial(d.id);return}if(key&&before){const result=invalidateSupportedControl(latestSupportedReading(supported.get(d.id)??before,readings.get(d.id)),key,String(e));supported.set(d.id,result);readings.set(d.id,result.reading)}else if(!before)supported.delete(d.id);error=String(e)}}
 finally{if(key)busy=false;else refreshBusy=false;render();if(key&&focusKey)document.getElementById(focusKey)?.focus({preventScroll:true})}
}

function latestStudio(id:string){const s=studios.get(id),r=readings.get(id);return s&&r?{...s,reading:{...r,eq:s.reading.eq,presets:s.reading.presets}}:s}
let studioPending:{id:string;key:string;value:number}|null=null;
let studioFeedback:{id:string;key:string;text:string}|null=null;
let studioRevision=0;
async function retryStudioSync(id:string,key:string,g:number,revision:number){
 if(g!==generation||revision!==studioRevision||current()?.id!==id||!current()?.connected||busy)return;
 const before=latestStudio(id);if(!before)return;busy=true;render();
 try{const update=await invoke<StudioSettingUpdate>('read_studio_setting',{id,key});if(update.key!==key)throw Error('设置同步不匹配');
  if(g===generation&&revision===studioRevision){const result=mergeStudioSetting(latestStudio(id)??before,update);studios.set(id,result);readings.set(id,result.reading);if(key==='mode'||key==='level')ancUpdated.set(id,update.sampled??Date.now());studioFeedback=null;}
 }catch{/* One bounded read-only retry; normal automatic refresh remains available. */}
 finally{busy=false;render()}
}
async function studioAction(key?:string,value?:number){const d=current();if(!d||d.kind!=='studio'||busy||(!key&&refreshBusy))return;const focusKey=document.activeElement?.id;const before=latestStudio(d.id);const expected=key==='auto_pause'?before?.auto_pause:key==='eq'?before?.reading.eq:key==='dual_enabled'?before?.dual_enabled:key==='mode'?before?.anc?.mode:before?.anc?.level;const expectedMode=before?.anc?.mode??255;
 if(key&&value===expected)return;
 const g=generation,revision=++studioRevision;if(key)busy=true;else refreshBusy=true;error='';studioFeedback=null;if(key)studioPending={id:d.id,key,value:value!};render();
 try{
  let result:StudioSnapshot;
  if(key){
   if(!before)throw Error('设备状态尚未就绪');
   const update=demo?{key,value:value!,anc:key==='mode'?{mode:value!,level:value===2?2:0}:key==='level'?{mode:expectedMode,level:value!}:null}:await invoke<StudioSettingUpdate>('set_studio',{id:d.id,key,value,expected,expectedMode});
   if(update.key!==key)throw Error('设置回读不匹配');
   result=mergeStudioSetting(latestStudio(d.id)??before,update);
  }else result=demo?structuredClone(before??demoStudio()):await invoke<StudioSnapshot>('probe_studio',{id:d.id});
  if(g===generation&&(key||revision===studioRevision)){
   const latest=latestStudio(d.id);
   if(!key&&latest){if(result.anc_sampled!==undefined&&result.anc_sampled<(ancUpdated.get(d.id)??0)){result.anc=latest.anc;result.anc_sampled=ancUpdated.get(d.id);}if(result.reading.sampled<latest.reading.sampled)result.reading={...result.reading,battery:latest.reading.battery,charging:latest.reading.charging,sampled:latest.reading.sampled};}
   if(!key||key==='mode'||key==='level')ancUpdated.set(d.id,result.anc_sampled??Date.now());studios.set(d.id,result);readings.set(d.id,result.reading);if(!key&&!result.peers_error&&result.peers)rememberPeers(d.id,result.peers)
  }
 }catch(e){if(g===generation){
  if(isIoDeferred(e)){if(key)studioFeedback={id:d.id,key,text:'设备暂忙，本次未修改，请稍后再试'};else if(!before)deferInitial(d.id);return}
  if(key&&before){
   // Stale state and uncertain readback are recovered by reading only. Never
   // retry the write: a command may already have reached the headphones.
   try{
    const update=await invoke<StudioSettingUpdate>('read_studio_setting',{id:d.id,key});
    if(update.key!==key)throw Error('设置同步不匹配');
    if(g===generation){const result=mergeStudioSetting(latestStudio(d.id)??before,update);studios.set(d.id,result);readings.set(d.id,result.reading);if(key==='mode'||key==='level')ancUpdated.set(d.id,update.sampled??Date.now());
     if(update.value!==value||(key==='level'&&update.anc?.mode!==expectedMode))studioFeedback={id:d.id,key,text:'已同步设备状态，请重新选择'};
    }
   }catch{if(g===generation){const result=invalidateStudioSetting(latestStudio(d.id)??before,key);studios.set(d.id,result);readings.set(d.id,result.reading);studioFeedback={id:d.id,key,text:'暂时无法确认设置，稍后自动更新'};setTimeout(()=>void retryStudioSync(d.id,key,g,revision),2500);}}
  }else{const s=studios.get(d.id);if(s)s.peers_error='设备列表未更新，等待自动更新';error=String(e)}
 }}
 finally{if(key){busy=false;studioPending=null;}else refreshBusy=false;render();if(key&&focusKey)document.getElementById(focusKey)?.focus({preventScroll:true})}}

async function studioPeerAction(address:string,action:string){
 const d=current();if(!d||d.kind!=='studio'||busy)return;const s=studios.get(d.id);if(!s)return;
 const g=generation;peerRevision++;studioRevision++;peerFailure=null;peerPending={id:d.id,address,action,text:peerActionPendingText(action)};busy=true;error='';render();
 try{if(demo){const p=s.peers?.find(p=>p.address===address);if(p&&peerActionAllowed(p,action)){if(action==='connect')p.state=1;if(action==='disconnect')p.state=0;if(action==='preferred'){s.peers?.forEach(p=>p.preferred=0);p.preferred=1}if(action==='clear_preferred'){s.peers?.forEach(row=>{if(row.preferred!==null)row.preferred=0})}if(action==='auto_on')p.auto_connect=1;if(action==='auto_off')p.auto_connect=0;if(action==='unpair')s.peers=s.peers?.filter(x=>x.address!==address)}}
 else {const result=await invoke<{peers:Peer[];complete:boolean;notice:string|null}>('manage_studio_peer',{id:d.id,address,action});if(g===generation){s.peers=result.peers;s.peers_complete=result.complete;s.peers_notice=result.notice;s.peers_error=null}}if(g===generation&&!s.peers_error&&s.peers)rememberPeers(d.id,s.peers)}
 catch(e){if(g===generation){if(isIoDeferred(e)){error='设备暂忙，本次未修改，请稍后再试';return}if(isConnectionAction(action)){s.peers_error='正在确认设备连接状态';await recoverPeerConnection(d,address,action,g);return}s.peers_error='操作结果未知，等待自动更新；'+String(e);error=String(e);setTimeout(()=>{if(g===generation&&current()?.id===d.id&&!busy)void refreshConnections(true)},1200)}}finally{peerPending=null;busy=false;render()}
}
async function refreshConnections(quiet=false){
 const d=current();if(!d?.connected||d.kind!=='studio'||busy||refreshBusy)return;
 const s=studios.get(d.id);if(!s){await studioAction();return}
 if(demo){render();return}
 const g=generation,revision=peerRevision;refreshBusy=true;if(!quiet)error='';render();
 try{const result=await invoke<Pick<StudioSnapshot,'dual_enabled'|'dual_error'|'peers'|'peers_error'|'peers_complete'|'peers_notice'>>('refresh_studio_connections',{id:d.id});if(g===generation&&revision===peerRevision){Object.assign(s,result);if(!result.peers_error&&result.peers)rememberPeers(d.id,result.peers)}}
 catch(e){if(g===generation&&revision===peerRevision&&!isIoDeferred(e)){s.peers_error=String(e);if(!quiet)error=String(e)}}finally{refreshBusy=false;render()}
}
function pageScroller(){return document.querySelector<HTMLElement>('#desktop-scroll')??document.querySelector('main');}
function separateDesktopScroll(){
 if(panel)return;
 const main=root.querySelector('main'),header=main?.querySelector(':scope>header');
 if(!main||!header)return;
 const scroll=document.createElement('div');scroll.id='desktop-scroll';scroll.className='desktop-scroll';
 for(const child of [...main.childNodes])if(child!==header)scroll.append(child);
 main.append(scroll);
}
function captureView(){
 const active=document.activeElement as HTMLElement|null;
 const search=document.querySelector<HTMLInputElement>('#setting-search');
 const menuSelect=document.querySelector<HTMLSelectElement>('select[aria-expanded="true"]');
 const menu=menuSelect?document.getElementById(menuSelect.getAttribute('aria-controls')??''):null;
 return {top:pageScroller()?.scrollTop??0,left:pageScroller()?.scrollLeft??0,sidebarTop:document.getElementById('sidebar-devices')?.scrollTop??0,x:scrollX,y:scrollY,focus:active?.id,sortDevice:active?.closest<HTMLElement>('[data-sort-device]')?.dataset.sortDevice,selection:active===search?[search?.selectionStart??0,search?.selectionEnd??0]:null,menu:menuSelect?.id,option:menu?[...menu.children].findIndex(x=>x.classList.contains('is-active')):-1};
}
function syncSettingsSearch(){
 const search=document.querySelector<HTMLInputElement>('#setting-search');
 if(search){search.value=settingSearch;filterSettings(document,settingSearch);}
}
function restoreView(v:ReturnType<typeof captureView>){
 const search=document.querySelector<HTMLInputElement>('#setting-search');
 if(v.focus)document.getElementById(v.focus)?.focus({preventScroll:true});
 else if(v.sortDevice)[...document.querySelectorAll<HTMLElement>('[data-sort-device]')].find(item=>item.dataset.sortDevice===v.sortDevice)?.focus({preventScroll:true});
 if(search&&v.selection)search.setSelectionRange(v.selection[0],v.selection[1]);
 const select=v.menu?document.getElementById(v.menu) as HTMLSelectElement|null:null;
 if(select&&!select.disabled&&select.getAttribute('aria-expanded')!=='true'){select.focus({preventScroll:true});select.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));if(v.option>=0){select.dispatchEvent(new KeyboardEvent('keydown',{key:'Home',bubbles:true}));for(let i=0;i<v.option;i++)if(!select.options[i].disabled)select.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true}));}}
 const main=pageScroller();if(main){main.scrollTop=v.top;main.scrollLeft=v.left;}window.scrollTo(v.x,v.y);
 const sidebar=document.getElementById('sidebar-devices');if(sidebar)sidebar.scrollTop=v.sidebarTop;
}
function render(){queueMicrotask(()=>{void ensureInitial()});const view=captureView();const d=current(),r=d?readings.get(d.id):undefined;const mounted=root;root=document.createElement('div');
 if(noticeWindow){const target=devices.find(x=>x.id===notice?.device_id)??devices.find(x=>notice?.detail.includes(x.name));const nr=target?readings.get(target.id):undefined;root.innerHTML=`<main class="notification"><span class="eyebrow" data-tauri-drag-region>耳畔 · ${demo?'模拟通知':'设备通知'}</span>${productImage(target?.kind??notice?.device_kind??'unknown',nr?.appearance,target?.name??notice?.detail)}<h2>${esc(notice?.title??'等待设备事件')}</h2><p>${esc(notice?.detail??'当前没有新通知')}</p>${notice?.kind!=='disconnected'?battery(nr,target?.kind??notice?.device_kind):''}<button id="dismiss">关闭通知</button></main>`;reconcile(mounted,root);root=mounted;decorate();syncSettingsSearch();bind();return;}
 root.innerHTML=`<div data-busy="${busy}" class="shell ${panel?'compact':''}">${!panel?renderSidebar(orderedDevices(visibleDevices(),deviceOrder),d?.id,about?'about':settings?'settings':'devices',sidebarCollapsed):''}<main class="${about?'about-page':settings?'preferences-page':'devices-page'}"><header data-tauri-drag-region="deep"><div><h1>${about?'关于耳畔':settings?'偏好设置':panel?'控制中心':'我的设备'}</h1></div></header>
 ${demo?'<div class="banner" data-tone="neutral">演示模式 · 所有电量、连接和操作均为模拟数据</div>':!native?'<div class="banner" data-tone="neutral">浏览器预览 · 无法访问真实蓝牙，请运行 Tauri 应用</div>':''}
 ${scanError?`<div class="error" id="scan-error" role="alert">${esc(scanError)} <button id="clear-scan-error">知道了</button></div>`:''}
 ${error?`<div class="error" id="device-error" role="alert">${esc(error)} <button id="clear-error">知道了</button></div>`:''}
 ${notificationError?`<div class="error" id="notification-error" role="status">系统通知不可用：${esc(notificationError)} <button id="clear-notification-error">知道了</button></div>`:''}
 ${about?`<section class="card about-card"><img src="/app-icon.png" alt="" width="64" height="64"><div><h2>耳畔</h2><p class="muted">版本 <span id="app-version">${esc(appVersion)}</span></p></div></section><section class="card system-card" aria-labelledby="app-updates-title"><h2 id="app-updates-title">软件更新</h2><p class="muted" id="app-updates-status">更新功能准备中</p><button id="check-app-updates" disabled aria-describedby="app-updates-status">检查更新</button></section>${renderDiagnostics(diagnosticView,native&&!demo)}${catalogPanel()}`:settings?`${renderStartupSettings(startupState,native&&!demo)}${renderNotificationSettings(prefs,notificationEnvironment,notificationSettings)}`:`<div class="device-content">${d?'':'<section class="card empty"><div class="empty-device-icon" data-glyph="bluetooth"></div><h2>等待你的音频设备</h2><p>请在 Windows 蓝牙设置中连接受支持的耳机或眼镜。</p></section>'}
 </div>${demo?'<section class="demo-controls"><button id="simulate-connect">模拟连接 / 断开</button><button id="simulate-low">模拟低电量</button><button id="simulate-fail">模拟读取失败</button></section>':''}`}
 <div id="device-order-status" class="visually-hidden" role="status" aria-live="polite"></div></main></div>
 ${notice?`<div class="toast" role="status"><strong>${esc(notice.title)}</strong><p>${esc(notice.detail)}</p><button id="dismiss">关闭通知</button></div>`:''}
`;
 desktopLayout(d,r);quickLayout(d,r);extendedLayout(d,r);
 if(settings&&!panel)root.querySelector('main>header')?.insertAdjacentHTML('afterend',`<section class="card feature-card" aria-labelledby="appearance-title"><h2 id="appearance-title">控制中心外观</h2>${settingRow({label:'背景材质',description:'显示异常时可切换为纯色',icon:'theme',controlId:'center-material',content:selectControl({id:'center-material',label:'背景材质',describedBy:'center-material-description',value:localStorage.getItem('center-material')==='solid'?'solid':'native',options:[{value:'native',label:'原生磨砂'},{value:'solid',label:'纯色背景'}]})})}</section>`);
 if(settings&&!panel)root.querySelector('main')?.insertAdjacentHTML('beforeend','<p id="preferences-search-empty" class="preferences-search-empty" role="status" hidden>没有找到相关设置，请尝试其他关键词</p>');
 if(d?.connected&&busy&&pendingControl)markSettingPending(root.querySelector('#'+pendingControl.id)?.closest('.feature-row,.setting-line')??null);
 if(d&&batterySlots(d.kind).length===1){const ring=root.querySelector('.device-content .battery-ring'),tile=root.querySelector(panel?'.device-tile':'.device-summary');if(ring&&tile){tile.append(ring);tile.classList.add('has-battery-ring');root.querySelector(panel?'.quick-battery':'.battery-line')?.remove();}}
 root.querySelectorAll('.quick-battery>.muted').forEach(n=>n.remove());
 if(!settings&&!about&&(scanning||d?.connected&&(refreshBusy||busy)||connecting)){
  const label=scanning?'正在扫描设备':connecting?'正在连接设备':busy?'正在同步设备设置':'正在读取设备状态';
  root.querySelector('main>header h1')?.insertAdjacentHTML('beforeend',`<span class="heading-loading" role="status" aria-label="${label}">${starRing()}</span>`);
 }
 if(d?.connected&&busy&&pendingEq!==null){
  const button=root.querySelector<HTMLButtonElement>('[data-eq="'+pendingEq+'"]');
  if(button){button.setAttribute('aria-busy','true');button.insertAdjacentHTML('afterbegin',`<span class="eq-loading-disc">${starRing()}</span>`);}
 }
 if(refreshBusy&&d?.connected)root.querySelector('#device-connections h2,#studio-connections h2')?.insertAdjacentHTML('beforeend',`<span class="heading-loading" role="status" aria-label="正在更新设备记录">${starRing()}</span>`);
 // Automatic refresh is shared by every product layout.
 root.querySelectorAll('#read,#scan,#scan-empty,#retry-scan,#probe,#studio-probe,#supported-probe,#refresh-connections,#quick-theme,#quick-notify,#notification-refresh,.sample,.quick-battery>.section-heading>.muted').forEach(e=>e.remove());
 if(panel&&!d){const host=root.querySelector('.device-content');if(host)host.innerHTML=historyCards();}
 if(!d&&scanning){const host=root.querySelector('.device-content');if(host)host.innerHTML=`<section class="card empty">${loadingStatus('正在查找已配对设备…','medium')}</section>`;}
 if(panel&&d){const tile=root.querySelector('.device-tile');tile?.classList.add('connected-product');}
 if(d?.kind==='studio'){
  const pending=d.connected&&studioPending?.id===d.id?studioPending:null,feedback=studioFeedback?.id===d.id?studioFeedback:null;
  const target=(key:string)=>root.querySelector(key==='mode'||key==='level'?'.noise-control':`#studio-${key}`)?.closest(key==='mode'||key==='level'?'.noise-control':'.feature-row');
  if(pending){const row=target(pending.key);markSettingPending(row??null);if(pending.key==='mode')root.querySelector(`#studio-mode-${pending.value}`)?.setAttribute('data-pending','true');}
  if(feedback)target(feedback.key)?.insertAdjacentHTML('afterend',`<p class="setting-feedback" role="status">${esc(feedback.text)}</p>`);
 }
 if(d?.kind==='studio'){root.querySelector('#eq-select')?.closest('.card')?.remove();root.querySelectorAll('.group-label').forEach(e=>{if(e.textContent==='声音体验')e.remove()});const sound=root.querySelector('.quick-sound');if(sound)sound.replaceWith(...sound.querySelectorAll(':scope>.feature-card'));}if(!panel&&!settings&&!about)groupDeviceModules(root);separateDesktopScroll();const v=peerView(),p=v.peers.find(p=>p.address===activePeer);if(p)root.insertAdjacentHTML('beforeend',isExtended(d?.kind)?supportedPeerSheet(p,v.stale):peerSheet(p,d?.kind==='studio',busy,v.stale,deletePeer,d?.connected&&peerPending?.id===d.id&&peerPending.address===p.address?peerPending:undefined));else activePeer='';if(refreshBusy&&d?.connected)root.querySelector('#peer-dialog .peer-sheet-status')?.insertAdjacentHTML('beforeend',`<span role="status" aria-label="正在更新设备记录">${starRing()}</span>`);reconcile(mounted,root);root=mounted;decorate();syncSettingsSearch();if(d?.connected&&busy&&pendingControl){const input=document.getElementById(pendingControl.id);if(input instanceof HTMLInputElement){input.checked=pendingControl.value===Number(input.dataset.on);input.setAttribute('aria-busy','true')}}bind();const dialog=document.querySelector<HTMLDialogElement>('#peer-dialog');if(dialog){if(!dialog.open){dialog.showModal();enterSurface(dialog,'sheet');}const previous=view.focus?document.getElementById(view.focus):null;const focus=previous&&dialog.contains(previous)?previous:document.getElementById(deletePeer?'peer-delete-cancel':'peer-close');focus?.focus({preventScroll:true});}if(!dialog)restoreView(view);}
function on(id:string,fn:()=>void){const e=document.getElementById(id);if(e)e.onclick=fn;}
function acceptDevices(next:Device[]){scanError='';ingest(next);render()}
async function scan():Promise<boolean>{
 if(!native||demo||scanning)return false;
 scanning=true;render();
 try{acceptDevices(await invoke<Device[]>('list_devices'));return true}
 catch(e){scanError=String(e);return false}
 finally{scanning=false;render()}
}
async function read(preset?:number){const d=current();if(!d||busy||(preset===undefined&&refreshBusy)||(preset!==undefined&&d.kind!=='freeclip'))return;const started=generation,foreground=preset!==undefined;if(foreground){busy=true;pendingEq=preset!;}else refreshBusy=true;error='';render();try{const r=demo?(d.kind==='studio'?demoStudio().reading:isExtended(d.kind)?demoSupportedReading(d.kind):{model:'BTFT0017',firmware:'HarmonyOS 6.0.0.296(F001H003C00)',battery:[82,82,79,65],eq:preset??1,presets:[1,10,3,9],sampled:Date.now()} as Reading):await invoke<Reading>(preset===undefined?'read_device':'set_eq',{id:d.id,preset});if(started===generation&&current()?.id===d.id&&devices.find(x=>x.id===d.id)?.connected){readings.set(d.id,r);updateNotice(d.id,r);if(!panel&&!noticeWindow)tracker.battery(d,r,prefs).forEach(announce);}}catch(e){if(isIoDeferred(e)){if(foreground)error='设备暂忙，本次未修改，请稍后再试';else deferInitial(d.id);return}if(foreground){const previous=readings.get(d.id);if(previous)readings.set(d.id,{...previous,eq:null,presets:[]});}error=String(e);}finally{if(foreground){busy=false;pendingEq=null;}else refreshBusy=false;render()}}
function bind(){
 document.querySelectorAll<HTMLButtonElement>('[data-clip2-probe]').forEach(button=>button.onclick=()=>void probeClip2Extra(button.dataset.clip2Probe!));
 on('diagnostics-refresh',()=>void diagnosticAction('refresh'));
 on('diagnostics-open',()=>void diagnosticAction('open'));
 const diagnosticSwitch=document.getElementById('diagnostics-enabled') as HTMLInputElement|null;if(diagnosticSwitch)diagnosticSwitch.onchange=()=>void diagnosticAction('set',diagnosticSwitch.checked);
 syncCenterDrag();
 for(const id of ['sidebar-devices','recent-devices']){const list=document.getElementById(id);if(list)bindDeviceReorder(list,reorderDevice);}
 document.querySelectorAll('[data-sort-device]').forEach(item=>item.setAttribute('aria-keyshortcuts','Alt+ArrowUp Alt+ArrowDown'));
 on('sidebar-toggle',()=>{sidebarCollapsed=!sidebarCollapsed;try{localStorage.setItem(sidebarCollapsedKey,String(sidebarCollapsed))}catch{error='侧栏状态未能保存';}render();document.getElementById('sidebar-toggle')?.focus({preventScroll:true});});
 document.querySelectorAll<HTMLButtonElement>('[data-reconnect]').forEach(b=>b.onclick=()=>void reconnectDevice(b.dataset.reconnect!));
 const closePeer=()=>{const id=activePeer;const finish=()=>{activePeer='';deletePeer=false;render();document.getElementById('peer-card-'+id)?.focus({preventScroll:true})};const dialog=document.querySelector<HTMLDialogElement>('#peer-dialog');if(dialog)exitSurface(dialog,finish);else finish()};
 document.querySelectorAll<HTMLButtonElement>('[data-open-peer]').forEach(b=>b.onclick=()=>{activePeer=b.dataset.openPeer!;deletePeer=false;render()});
 on('peer-close',closePeer);on('peer-delete',()=>{deletePeer=true;render();document.getElementById('peer-delete-cancel')?.focus()});on('peer-delete-cancel',()=>{deletePeer=false;render();document.getElementById('peer-delete')?.focus()});
 const peerDialog=document.getElementById('peer-dialog');if(peerDialog)peerDialog.oncancel=e=>{e.preventDefault();closePeer()};

 document.querySelectorAll<HTMLButtonElement>('[data-studio-peer]').forEach(b=>b.onclick=()=>{void studioPeerAction(b.dataset.studioPeer!,b.dataset.action!)});

 const eq=document.querySelector<HTMLSelectElement>('#eq-select');if(eq)eq.onchange=()=>void changeSetting(eq,value=>read(value));
 const search=document.querySelector<HTMLInputElement>('#setting-search');if(search)search.oninput=e=>{settingSearch=(e.target as HTMLInputElement).value;filterSettings(document,settingSearch)};
 document.querySelectorAll<HTMLButtonElement>('[data-studio-mode]').forEach(b=>b.onclick=()=>void studioAction('mode',Number(b.dataset.studioMode)));document.querySelectorAll<HTMLSelectElement|HTMLInputElement>('[data-studio]').forEach(e=>e.onchange=()=>void changeSetting(e,value=>studioAction(e.dataset.studio,value)));on('catalog-toggle',()=>{catalogOpen=!catalogOpen;render()});document.querySelectorAll<HTMLSelectElement|HTMLInputElement>('[data-supported]').forEach(select=>select.onchange=()=>void changeSetting(select,value=>supportedAction(select.dataset.supported,value)));
 document.querySelectorAll<HTMLButtonElement>('[data-eq]').forEach(b=>b.onclick=()=>void read(Number(b.dataset.eq)));
 document.querySelectorAll<HTMLSelectElement|HTMLInputElement>('[data-feature]').forEach(s=>s.onchange=()=>void changeSetting(s,value=>featureAction(s.dataset.feature,value)));
 document.querySelectorAll<HTMLButtonElement>('[data-peer]').forEach(b=>b.onclick=()=>{void featureAction(undefined,undefined,b.dataset.peer,b.dataset.action)});
 on('clear-notification-error',()=>{notificationError='';render()});on('clear-scan-error',()=>{scanError='';render()});on('clear-error',()=>{error='';render()});
 document.querySelectorAll<HTMLButtonElement>('[data-catalog-device]').forEach(b=>b.onclick=()=>{settingSearch='';about=false;settings=false;selectProduct(b.dataset.catalogDevice!);pageScroller()?.scrollTo({top:0});document.getElementById('read')?.focus({preventScroll:true})});
 document.querySelectorAll<HTMLButtonElement>('[data-device]').forEach(b=>b.onclick=()=>{if(!about&&!settings&&selected===b.dataset.device)return;settingSearch='';about=false;settings=false;selectProduct(b.dataset.device!);pageScroller()?.scrollTo({top:0,behavior:'instant'});[...document.querySelectorAll<HTMLButtonElement>('[data-device]')].find(item=>item.dataset.device===b.dataset.device)?.focus({preventScroll:true})});
 on('about',()=>{if(about)return;settingSearch='';about=true;settings=false;catalogOpen=true;render();void diagnosticAction('refresh');pageScroller()?.scrollTo({top:0,behavior:'instant'})});on('settings',()=>{if(settings)return;settingSearch='';about=false;settings=true;render();pageScroller()?.scrollTo({top:0,behavior:'instant'});void notificationAction('refresh');void syncStartup()});on('device-page',()=>{if(!about&&!settings)return;settingSearch='';about=false;settings=false;render();pageScroller()?.scrollTo({top:0,behavior:'instant'})});
 for(const action of ['refresh','test','open-settings'] as const)on('notification-'+action,()=>{void notificationAction(action)});
 document.querySelectorAll<HTMLInputElement>('[data-notification-preference]').forEach(input=>input.onchange=()=>{const key=input.dataset.notificationPreference as NotificationPreference;prefs[key]=input.checked;save();render()});
 on('startup-retry',()=>{void syncStartup()});
 const startupInput=document.getElementById('startup-enabled') as HTMLInputElement|null;
 if(startupInput)startupInput.onchange=()=>{void syncStartup(startupInput.checked)};
 on('dismiss',()=>{notice=null;render();if(native&&noticeWindow)void invoke('hide_window')});
 const material=document.querySelector<HTMLSelectElement>('#center-material');
 if(material)material.onchange=()=>{localStorage.setItem('center-material',material.value);applyTheme()};
 on('simulate-connect',()=>ingest(devices.map(x=>x.id===current()?.id?{...x,connected:!x.connected}:x)));on('simulate-low',()=>{const d=current();if(d){const r={...(isExtended(d.kind)?demoSupportedReading(d.kind):{model:d.kind==='studio'?'BTFM0001':'BTFT0017',firmware:'演示',eq:null,presets:[]}),battery:[15,15,18,null],sampled:Date.now()} as Reading;readings.set(d.id,r);tracker.battery(d,r,prefs).forEach(announce);render()}});on('simulate-fail',()=>{const d=current();if(d)readings.delete(d.id);error='模拟：蓝牙读取超时。连接状态未被改写，请重试。';render()});
}
window.addEventListener('storage',event=>{
 if(event.key===orderStorageKey){deviceOrder=loadDeviceOrder(localStorage.getItem(orderStorageKey));render();return;}
 if(event.key===sidebarCollapsedKey){sidebarCollapsed=localStorage.getItem(sidebarCollapsedKey)==='true';render();return;}
 if(panel&&native&&!demo)selected=localStorage.getItem(selectedProductKey)??selected;
 history=loadHistory(localStorage.getItem(historyKey));syncDeviceOrder();
 sidebarCollapsed=localStorage.getItem(sidebarCollapsedKey)==='true';
 peerRecords=loadRecords(localStorage.getItem(peerStorageKey));
 if(event.key===null||event.key==='preferences'||event.key==='center-material'){prefs=preferences(localStorage.getItem('preferences'));applyTheme();}
 render();
});
syncDeviceOrder();applyTheme();render();
if(panel&&native){const s=await invoke<{visible:boolean;edge:Edge;generation:number}>('center_ready');if(s.visible){if(compositionCenter){root.style.visibility='visible';root.inert=false}else centerMotion!.open(s.edge,s.generation)}}
if(demo&&isDeviceKind(params.get('device'))){const kind=params.get('device')! as Device['kind'];ingest(deviceProfiles.map(p=>({id:'demo-'+p.kind,name:p.names[0],kind:p.kind,connected:p.kind===kind})));selected='demo-'+kind;render()};
if(native&&!demo){
 await listen<{id:string;sampled:number;connections:Pick<StudioSnapshot,'peers'|'peers_error'|'peers_complete'|'peers_notice'|'dual_enabled'|'dual_error'>}>('peer_snapshot',({payload:p})=>{
  const d=devices.find(d=>d.id===p.id);
  if(busy||!d?.connected||p.sampled<(connectedSince.get(p.id)??Infinity)||p.sampled<(peersRefreshed.get(p.id)??0))return;
  const s=d.kind==='studio'?studios.get(p.id):d.kind==='freeclip'?features.get(p.id):undefined;
  if(s){Object.assign(s,p.connections);peersRefreshed.set(p.id,p.sampled);pendingPeers.delete(p.id);if(!p.connections.peers_error&&p.connections.peers)rememberPeers(p.id,p.connections.peers);render()}
 });
 await syncDeviceEvents();setInterval(()=>void syncDeviceEvents(),1000)
}
if(native){void listen<{Ok?:Device[];Err?:string}>('devices',e=>{if(e.payload.Ok&&!demo)acceptDevices(e.payload.Ok);else if(e.payload.Err&&!demo){scanError=e.payload.Err;render()}});if(noticeWindow)void listen<Notice>('notice',e=>{notice=e.payload;render()});else void scan().then(()=>void ensureInitial());}

if(native){void listen<{id:string;result:{Ok?:Reading;Err?:string}}>('reading',e=>{const d=devices.find(d=>d.id===e.payload.id);if((!d||d.connected)&&e.payload.result.Ok){readings.set(e.payload.id,e.payload.result.Ok);updateNotice(e.payload.id,e.payload.result.Ok);if(d&&!panel&&!noticeWindow)tracker.battery(d,e.payload.result.Ok,prefs).forEach(announce)}else if(e.payload.result.Err&&!isIoDeferred(e.payload.result.Err)){/* A read failure does not invalidate unrelated confirmed settings. */}render()});}
if(native&&!demo&&!noticeWindow)setInterval(()=>{
 const d=current();if(!document.hasFocus()||document.visibilityState!=='visible'||!d?.connected||busy||refreshBusy||settings||document.querySelector('.select-menu,dialog[open]:not(#peer-dialog)'))return;
 if(d.kind==='studio'&&studios.has(d.id))void refreshConnections(true);
 else if(d.kind==='freeclip'&&features.has(d.id)){pendingPeers.add(d.id);void refreshEventPeers()}
},30000);
if(native&&!demo&&!noticeWindow)setInterval(()=>{if(settings){void notificationAction('refresh');return}if(current()?.connected&&!busy&&!scanError&&document.hasFocus()&&!document.querySelector('.select-menu,dialog[open]')){initializedDevices.delete(current()!.id);void ensureInitial()}},60000);







window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change',()=>{if(prefs.theme==='system')applyTheme()});


if(demo&&noticeWindow){notice={kind:'connected',title:'耳机已连接',detail:'HUAWEI FreeClip · 模拟通知'};readings.set('demo-freeclip',{model:'BTFT0017',firmware:'演示',battery:[82,82,79,65],eq:1,presets:[1,9],sampled:Date.now()});render()}

window.addEventListener('focus',()=>{void ensureInitial();if(settings){void notificationAction('refresh');void syncStartup()}});
document.addEventListener('keydown',e=>{if(!e.defaultPrevented&&panel&&e.key==='Escape'&&!document.querySelector('dialog[open],.select-menu')){if(native)void invoke('close_center')}});
