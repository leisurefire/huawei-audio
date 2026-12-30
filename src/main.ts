import {deviceAlerts} from './ui/device-alerts.ts';
import {localizeDiagnostic} from './diagnostic-copy.ts';
import {t,currentLocale,syncLanguagePreference,readLanguagePreference,saveLanguagePreference,languagePreference,languageStorageKey} from './i18n.ts';
import {renderGeneralSettings} from './general-settings.ts';
import './ui/styles.css';
import {studioAncCard,studioExtraCards,studioExtraSources,mergeStudioExtra,invalidateStudioExtra,restoreStudioExtraValue,demoStudioExtra,extraOption,editAncCycle,ancCycleTarget,syncStudioAnc,type StudioExtra} from './studio-extra.ts';
const studioExtras=new Map<string,StudioExtra[]>();
let studioExtraPending:string|undefined;
let ancCycleRevision=0;
import './ui/text-interaction.ts';
import {compareRelease,renderAppInfo,type UpdateCheck} from './app-updates.ts';
import {emptyDevices,offlineActions} from './ui/connection-actions.ts';
import {version as appVersion} from '../src-tauri/tauri.conf.json';
import {renderStartupSettings,type StartupState} from './startup-settings.ts';
import {enhanceControls} from './components.ts';
import {renderDiagnostics,type DiagnosticStatus,type DiagnosticView} from './diagnostics.ts';
import {starRing,loadingStatus,markSettingPending} from './ui/loading.ts';
import {settingRow} from './ui/setting-row.ts';
import {settingIcon} from './ui/setting-icons.ts';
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
import {loadHistory,rememberConnected,panelDevices,sameInventory} from './history';
import {createCenterMotion,type Edge} from './center-motion';
import {bindProductCatalog,initialCatalogFilter,renderProductCatalog} from './product-catalog';
import {focusSearch,handleSearchKeys} from './ui/search.ts';
import {enterSurface,exitSurface} from './motion';
import {productImage,installArtworkFallbacks} from './appearance';
import {patch,reconcile} from './reconcile';
import {peerCards,peerSheet,peerActionPendingText,loadRecords,connectedFirst} from './devices';
import {studioCards,demoStudio,mergeStudioSetting,invalidateStudioSetting,type StudioSnapshot,type StudioSettingUpdate} from './studio';
import {decorate} from './decorate';
import {settingDescription,freeclipEqDescription} from './ui/setting-copy.ts';
import {labels,optionLabel,eqLabel,peerActionAllowed,demoFeatures,type Features,type Setting,type Peer} from './features';
import {invoke} from '@tauri-apps/api/core';
import {listen} from '@tauri-apps/api/event';
import {capability,EventTracker,isLowThreshold,preferences,type Preferences,type Device,type Reading,type Notice} from './model';
import {acceptsEvent,mergeBatteryEvent,readingChange,sameEq,validAnc,type EventBatch} from './events';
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
// Native responses may arrive after navigation. Only patch their own mounted
// section, leaving device lists, catalog images and unrelated controls alone.
function updateSection(id:string,markup:()=>string,bindSection:()=>void){
 const current=document.getElementById(id);
 if(!current)return;
 const template=document.createElement('template');
 template.innerHTML=markup();
 patch(current,template.content.firstElementChild!);
 enhanceControls(current);
 bindSection();
 if(settings&&settingSearch)filterSettings(document,settingSearch);
}
function updateAppInfo(){
 updateSection('app-info',()=>renderAppInfo(appVersion,updateCheck,native&&!demo,releaseOpenFailed),bindAppInfo);
}
function updateDiagnostics(){
 updateSection('local-diagnostics',()=>renderDiagnostics(diagnosticView,native&&!demo),bindDiagnostics);
}
function updateStartup(){
 updateSection('startup-settings',()=>renderStartupSettings(startupState,native&&!demo),bindStartup);
}
function updateNotifications(){
 updateSection('notification-settings',()=>renderNotificationSettings(prefs,notificationEnvironment,notificationSettings),bindNotifications);
}
let updateCheck:UpdateCheck={state:'idle'},releaseOpenFailed=false;
async function checkForUpdates(){
 if(!native||demo||!about||updateCheck.state==='busy')return;
 updateCheck={state:'busy'};releaseOpenFailed=false;updateAppInfo();
 try{
  updateCheck=compareRelease(appVersion,await invoke('check_app_update'));
 }catch(e){
  updateCheck={state:e==='limited'?'limited':e==='missing'||e==='invalid'?'missing':'error'};
 }
 if(about){
  const restore=document.activeElement===document.body;
  updateAppInfo();
  if(restore)document.getElementById('check-app-updates')?.focus({preventScroll:true});
 }
}
async function openReleases(){
 if(!native||demo||!about)return;
 try{await invoke('open_app_releases');releaseOpenFailed=false}
 catch{releaseOpenFailed=true}
 if(about)updateAppInfo();
}
async function openBluetoothSettings(){
 if(!native||demo)return;
 try{await invoke('open_bluetooth_settings')}
 catch{error=t('bluetooth.openError');render(false)}
}
let diagnosticView:DiagnosticView={status:null,busy:false,error:''};
async function diagnosticAction(action:'refresh'|'set'|'open',enabled?:boolean){
 if(!native||demo||diagnosticView.busy)return;
 diagnosticView.busy=true;diagnosticView.error='';updateDiagnostics();
 try{
  if(action==='open')await invoke('open_diagnostic_directory');
  diagnosticView.status=await invoke<DiagnosticStatus>(action==='set'?'set_diagnostic_logging':'diagnostic_status',action==='set'?{enabled}:{});
 }catch(e){diagnosticView.error=localizeDiagnostic(String(e))}finally{diagnosticView.busy=false;updateDiagnostics()}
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
 try{localStorage.setItem(orderStorageKey,JSON.stringify(next))}catch{error=t('main.86f1525e67');}
 render();
 const item=[...document.querySelectorAll<HTMLElement>('[data-sort-device]')].find(item=>item.dataset.sortDevice===move.movedId);
 item?.focus({preventScroll:true});
 const status=document.getElementById('device-order-status');if(status)status.textContent=t('main.61d7a0a741');
}
function visibleDevices(){return panel?(scanError?[]:panelDevices(devices)):devices}
function knownProduct(device:Device){
 return history.some(d=>d.id===device.id&&d.kind===device.kind&&d.name.trim().toLowerCase()===device.name.trim().toLowerCase());
}
async function reconnectDevice(id:string){
 const last=history.find(d=>d.id===id);
 const device=devices.find(d=>d.id===id);
 if(!native||demo||connecting||!last||device?.connected||(!panel&&(!device||!knownProduct(device)||busy||scanning||scanError)))return;
 connecting=id;error='';render();
 try{
  await invoke('connect_device',{id});
  if(connecting!==id)return;
  await scan();
  if(connecting!==id)return;
  connectionTimer=setTimeout(()=>{
   if(connecting===id){connecting='';error=t('bluetooth.connectError',{name:last.name});render()}
  },20000);
 }catch(e){
  if(connecting===id){connecting='';error=localizeDiagnostic(String(e));render()}
 }
}
function historyCards(){return history.length?`<section class="known-products" id="recent-devices"><h2>${t('main.0b290c6600')}</h2>${orderedDevices(history,deviceOrder).map(d=>`<button class="known-product" data-reconcile-key="recent-${esc(d.id)}" data-sort-device="${esc(d.id)}" data-reconnect="${esc(d.id)}" title="${esc(d.name)}" ${connecting?'disabled':''}>${productImage(d.kind,undefined,d.name)}<span><strong>${esc(d.name.replace('HUAWEI ',''))}</strong><small>${connecting===d.id?starRing()+t('main.8be0ea36a9'):t('main.a5574109f0')}</small></span></button>`).join('')}</section>`:emptyDevices(true,native&&!demo)}
const tracker=new EventTracker(!demo);
const notificationEnvironment=demo?'preview':native?'native':'browser';
const startupState:StartupState={enabled:null,busy:false,error:''};
async function syncStartup(enabled?:boolean){
 if(!native||demo||startupState.busy)return;
 startupState.busy=true;startupState.error='';updateStartup();
 try{
  const result=enabled===undefined?await invoke<unknown>('autostart_status'):await invoke<unknown>('set_autostart',{enabled});
  if(typeof result!=='boolean')throw Error(t('main.9d9231d89a'));
  startupState.enabled=result;
 }catch(e){
  startupState.enabled=null;startupState.error=t('main.3570077ee6')+localizeDiagnostic(String(e));
 }finally{startupState.busy=false;updateStartup();}
}
const notificationSettings:NotificationSettingsState={status:null,busy:null,error:'',feedback:''};
async function notificationAction(action:NotificationAction){
 if(!notificationActionAllowed(action,notificationEnvironment,notificationSettings))return;
 const focused=action==='refresh'?undefined:document.activeElement?.id;
 notificationSettings.busy=action;notificationSettings.error='';notificationSettings.feedback='';updateNotifications();
 try{
  if(action==='refresh')notificationSettings.status=parseNotificationStatus(await invoke('notification_status'));
  else if(action==='test'){
   notificationSettings.feedback=notificationTestFeedback(await invoke('test_notification'));
   notificationSettings.status=parseNotificationStatus(await invoke('notification_status'));
  }else {await invoke('open_notification_settings');notificationSettings.feedback=t('main.0a275af9c8')}
 }catch(e){notificationSettings.error=localizeDiagnostic(String(e));if(action==='refresh')notificationSettings.status=null;}
 finally{
  notificationSettings.busy=null;updateNotifications();
  if(focused&&document.activeElement===document.body)document.getElementById(focused)?.focus({preventScroll:true});
 }
}
const features=new Map<string,Features>();
const studios=new Map<string,StudioSnapshot>();
const supported=new Map<string,SupportedSnapshot>();
let catalogOpen=false,catalogFilter=initialCatalogFilter();
const connectedSince=new Map<string,number>(),ancUpdated=new Map<string,number>(),batteryEventUpdated=new Map<string,number>();
const wearStates=new Map<string,{worn:boolean;sampled:number}>(),pendingPeers=new Set<string>(),peersRefreshed=new Map<string,number>();
let eventCursor:number|null=null,eventPolling=false,eventTimer:ReturnType<typeof setTimeout>|undefined;
function scheduleEventSync(delay=50){
 if(eventTimer!==undefined)return;
 eventTimer=setTimeout(()=>{eventTimer=undefined;void syncDeviceEvents()},delay);
}
async function syncDeviceEvents(){
 if(eventPolling||busy){scheduleEventSync(250);return}
 eventPolling=true;
 try{
  const batch=await invoke<EventBatch>('device_events',{after:eventCursor});
  if(busy){scheduleEventSync(250);return}
  if(!Array.isArray(batch?.events)||!Number.isSafeInteger(batch.cursor))return;
  const previous=eventCursor;eventCursor=batch.cursor;
  const visible=settings||about?undefined:current()?.id;
  let full=false,batteryChanged=false;
  for(const e of batch.events){
   const d=devices.find(d=>d.id===e.id);
   if(previous===null||e.sequence<=previous||!acceptsEvent(e,d,connectedSince.get(e.id)??Infinity))continue;
   const r=readings.get(e.id);
   if(r&&(e.battery||e.charging!==null)&&e.sampled>=(batteryEventUpdated.get(e.id)??0)){
    const next=mergeBatteryEvent(r,e);
    if(e.id===visible&&readingChange(r,next)==='battery')batteryChanged=true;
    readings.set(e.id,next);batteryEventUpdated.set(e.id,e.sampled);
    const s=studios.get(e.id);if(s)s.reading={...s.reading,battery:next.battery,charging:next.charging,sampled:next.sampled};
    updateNotice(e.id,next);if(!panel&&!noticeWindow)tracker.battery(d!,next,prefs).forEach(announce);
   }
   const s=studios.get(e.id);
   if(s&&e.anc&&validAnc(e.anc)&&e.sampled>=(ancUpdated.get(e.id)??0)){
    if(e.id===visible&&(s.anc?.mode!==e.anc.mode||s.anc?.level!==e.anc.level))full=true;
    s.anc=e.anc;ancUpdated.set(e.id,e.sampled);
   }
   if(d?.kind==='freeclip'&&(e.in_ear===0||e.in_ear===1)){
    wearStates.set(e.id,{worn:e.in_ear===1,sampled:e.sampled});
    if(e.id===visible&&!panel)full=true;
   }
   if(e.peers_changed&&e.sampled>(peersRefreshed.get(e.id)??0)){
    if(e.id===visible)full=true;
    pendingPeers.add(e.id);const snapshot=s??features.get(e.id);if(snapshot)snapshot.peers_error=t('main.3bc2600170');
   }
  }
  if(full)render();
  else if(batteryChanged&&visible)paintBattery(visible,readings.get(visible)!);
 }catch{/* Local mailbox failure does not change device state or send Bluetooth commands. */}
 finally{eventPolling=false}
 if(pendingPeers.size&&document.hasFocus()){
  await refreshEventPeers();
  if(pendingPeers.size)scheduleEventSync(1000);
 }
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
 }catch(e){if(isIoDeferred(e)){pendingPeers.add(id);return}const s=d.kind==='studio'?studios.get(id):features.get(id);if(s&&revision===peerRevision&&connectedSince.get(id)===epoch)s.peers_error=t('main.77199a5c81', {p0: localizeDiagnostic(String(e))})}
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
 error='';peerPending={id:d.id,address,action,text:action==='connect'?t('main.49f458d0e0'):t('main.9e59fea8d5')};render();
 const outcome=await confirmConnection({address,action,current:currentOperation,read:async()=>{
  if(d.kind==='studio'){
   const result=await invoke<Pick<StudioSnapshot,'dual_enabled'|'dual_error'|'peers'|'peers_error'|'peers_complete'|'peers_notice'>>('refresh_studio_connections',{id:d.id,fresh:true});
   if(!currentOperation())return [];
   if(result.peers_error||!result.peers)throw Error(result.peers_error??t('main.f3630d8d3d'));
   const s=studios.get(d.id);if(s)Object.assign(s,result);
   rememberPeers(d.id,result.peers);render();return result.peers;
  }
  const peers=await invoke<Peer[]>('refresh_freeclip_connections',{id:d.id,fresh:true});
  if(!currentOperation())return [];
  const f=features.get(d.id);if(f){f.peers=peers;f.peers_error=null}
  rememberPeers(d.id,peers);render();return peers;
 }});
 if(outcome==='unconfirmed'){
  const text=action==='connect'?t('main.74dfb7f55c'):t('main.91cd83ec81');
  peerFailure={id:d.id,address,action,text};error=text;
 }
}
function settlePeerFailure(id:string,peers:Peer[]){
 if(peerFailure?.id===id&&connectionConfirmed(peers,peerFailure.address,peerFailure.action)){
  if(error===peerFailure.text)error='';peerFailure=null;
 }
}
function rememberPeers(id:string,peers:Peer[]){settlePeerFailure(id,peers);peerRecords={...peerRecords,...loadRecords(localStorage.getItem(peerStorageKey)),[id]:{sampled:Date.now(),peers:structuredClone(peers)}};try{localStorage.setItem(peerStorageKey,JSON.stringify(peerRecords))}catch{error=t('main.bd5483f1f8')}}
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
function wearLabel(id:string){
 const state=wearStates.get(id);
 return state?t('main.9291fafc80',{p0:t(state.worn?'main.53f17aaf6f':'main.61221a067c'),p1:new Date(state.sampled).toLocaleTimeString(currentLocale())}):t('main.d62b96d5b2');
}
function featureCards(d:Device){
 const f=features.get(d.id);
 const rows=f?.settings.map(s=>{
  const label=labels[s.key]??s.key;
  const description=!s.options.length?t('main.04f486309c'):settingDescription(s.key);
  return settingRow({label,description,icon:settingIcon(s.key),controlId:`feature-${s.key}`,content:settingControl('feature',s.key,label,s.value,Object.fromEntries(s.options.map(v=>[v,optionLabel(s.key,v)])),busy||!d.connected||s.value===null||!s.options.includes(s.value),description)});
 }).join('');
 return `<section class="card feature-card" id="freeclip-interaction"><div class="section-heading"><h2>${t('main.2d61109475')}</h2></div>${rows??`<p class="muted">${refreshBusy&&d.connected?loadingStatus(t('main.cb5c898774')):t('main.dcd8c2e05e')}</p>`}<p class="muted wear-status">${esc(wearLabel(d.id))}</p></section><section class="card feature-card" id="device-connections"><h2>${t('main.7e708dd49f')}</h2>${f?.peers_error?`<p class="muted">${t('main.6d5bb2522f')}</p>`:''}${deviceCards()}</section>`;
}
async function featureAction(key?:string,value?:number,address?:string,action?:string){const focusKey=document.activeElement?.id;const d=current();if(!d||d.kind!=='freeclip'||busy||(!key&&!address&&refreshBusy))return;const foreground=!!key||!!address;if(address){peerRevision++;peerFailure=null;peerPending={id:d.id,address,action:action!,text:peerActionPendingText(action!)}}const revision=peerRevision;if(foreground)busy=true;else refreshBusy=true;error='';const g=generation;render();try{let f=features.get(d.id);if(demo){if(!f)f=demoFeatures();if(key){const s=f.settings.find(s=>s.key===key);if(s&&s.options.includes(value!))s.value=value!}else if(address){const p=f.peers.find(p=>p.address===address);if(p&&peerActionAllowed(p,action!)){if(action==='connect')p.state=1;if(action==='disconnect')p.state=0;if(action==='preferred'){for(const row of f.peers)row.preferred=0;p.preferred=1}if(action==='clear_preferred'){for(const row of f.peers)if(row.preferred!==null)row.preferred=0}if(action==='auto_on')p.auto_connect=1;if(action==='auto_off')p.auto_connect=0;if(action==='unpair')f.peers=f.peers.filter(x=>x.address!==address)}}}else if(address){const peers=await invoke<Peer[]>('manage_peer',{id:d.id,address,action});if(f){f.peers=peers;f.peers_error=null}}else if(key){const s=await invoke<Setting>('set_feature',{id:d.id,key,value});if(f)f.settings=f.settings.map(x=>x.key===key?s:x)}else{f=await invoke<Features>('probe_features',{id:d.id})}if(g===generation&&(foreground||revision===peerRevision)&&f){features.set(d.id,f);if(!f.peers_error)rememberPeers(d.id,f.peers)}}catch(e){if(isIoDeferred(e)){if(foreground)error=t('main.344a0729dc');else deferInitial(d.id);return}if(address&&isConnectionAction(action!)){const f=features.get(d.id);if(f)f.peers_error=t('main.4ad529c99a');await recoverPeerConnection(d,address,action!,g);return}error=localizeDiagnostic(String(e));if(key){const f=features.get(d.id);if(f)f.settings=f.settings.map(s=>s.key===key?{...s,value:null,options:[],error:localizeDiagnostic(String(e))}:s)}else if(address){const f=features.get(d.id);if(f){f.peers=[];f.peers_error=t('main.92484a9a37')+localizeDiagnostic(String(e))}}else if(!features.has(d.id)){features.delete(d.id)}}finally{if(address)peerPending=null;if(foreground)busy=false;else refreshBusy=false;render();if(foreground&&focusKey)document.getElementById(focusKey)?.focus({preventScroll:true})}}

const icon=(studio=false,r?:Reading,d=current())=>productImage(d?.kind??studio,(r??readings.get(d?.id??''))?.appearance,d?.name);

function syncCenterMaterial(){
 if(native&&!noticeWindow)return invoke('center_appearance',{solid:localStorage.getItem('center-material')==='solid'});
}
function applyTheme(){
 const previewTheme=demo?params.get('previewTheme'):null;
 document.documentElement.dataset.theme=previewTheme==='light'||previewTheme==='dark'?previewTheme:'system';
 if(native&&!noticeWindow)void invoke<boolean>('set_native_theme',{theme:prefs.theme}).then(ok=>{
  document.documentElement.dataset.mica=String(ok);
  return syncCenterMaterial();
 }).catch(()=>{document.documentElement.dataset.mica='false'});
}
function current(){const rows=visibleDevices();return rows.find(d=>d.id===selected)??rows.find(d=>d.connected)??rows[0];}
const lastNoticeUpdate=new Map<string,{key:string;time:number}>();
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
 try{await invoke('notify',{notice:{...n,device_name:d?.name??n.detail,appearance:r?.appearance??null,battery:n.kind!=='disconnected'&&r&&Date.now()-r.sampled<=15000?r.battery:[]}});lastNoticeUpdate.delete(id)}catch(e){notificationError=localizeDiagnostic(String(e));render()}
}
function updateNotice(id:string,r:Reading){
 if(!native||demo||panel||noticeWindow||Date.now()-r.sampled>60000)return;
 const previous=lastNoticeUpdate.get(id),entry={key:JSON.stringify(r.battery),time:Date.now()};
 if(previous?.key===entry.key&&entry.time-previous.time<60000)return;
 lastNoticeUpdate.set(id,entry);
 void invoke<{group:string;status:string}[]>('update_notification',{id,kind:devices.find(d=>d.id===id)?.kind,battery:r.battery}).then(results=>{
  if(results.some(r=>r.status==='failed'))throw new Error(t('main.c5283a7534'));
 }).catch(e=>{
  if(lastNoticeUpdate.get(id)!==entry)return;
  lastNoticeUpdate.delete(id);notificationError=localizeDiagnostic(String(e));render();
 });
}
function ingest(next:Device[]){
 const connected=connecting&&next.some(d=>d.id===connecting&&d.connected);
 if(connected){connecting='';clearTimeout(connectionTimer)}
 if(sameInventory(devices,next))return !!connected;
 const currentById=new Map(next.map(d=>[d.id,d]));
 const notices=tracker.connections(next,prefs);
 for(const d of devices){
  const replacement=currentById.get(d.id);
  if(d.connected&&(!replacement?.connected||replacement.kind!==d.kind||replacement.name!==d.name)){
   lastNoticeUpdate.delete(d.id);pendingConnectionNotices.delete(d.id);connectedSince.delete(d.id);ancUpdated.delete(d.id);batteryEventUpdated.delete(d.id);
   wearStates.delete(d.id);pendingPeers.delete(d.id);peersRefreshed.delete(d.id);initializedDevices.delete(d.id);
   readings.delete(d.id);features.delete(d.id);studios.delete(d.id);studioExtras.delete(d.id);supported.delete(d.id);generation++;
  }
 }
 const arrivals=next.filter(d=>d.connected&&!connectedSince.has(d.id));
 for(const d of arrivals)connectedSince.set(d.id,Date.now());
 // Keep the panel usable before the main window's storage event arrives.
 // Only the main window persists history, once per connection.
 if(!demo&&!noticeWindow&&arrivals.length){
  history=rememberConnected(panel?history:loadHistory(localStorage.getItem(historyKey)),arrivals);
  if(!panel)try{localStorage.setItem(historyKey,JSON.stringify(history))}catch{}
 }
 devices=next;syncDeviceOrder();
 if(!currentById.has(selected))selected=(devices.find(d=>d.connected)??devices[0])?.id??'';
 if(!panel&&!noticeWindow)notices.forEach(announce);
 return true;
}
function battery(r?:Reading,kind=current()?.kind as string|undefined){return batteryMarkup(r,kind)}
function desktopLayout(d:Device|undefined,r:Reading|undefined){
 if(panel)return;
  if(!about&&(settings||d))root.querySelector('main>header')?.insertAdjacentHTML('beforeend',`<div class="device-tools"><input id="setting-search" type="search" aria-keyshortcuts="Control+f" aria-label="${settings?t('main.44016e1594'):t('main.aeb712bd28')}" placeholder="${t('main.2874151bd3')}"></div>`);
 if(settings||about||!d||isExtended(d.kind))return;
 const host=root.querySelector('.device-content');if(!host)return;const c=capability(d,r);
 host.innerHTML=`${deviceSummary(d,r,demo)}<h3 class="group-label">${t('main.e3908bbbb9')}</h3><section class="card">${settingRow({label:t('main.5e9d80d0e3'),description:r?.eq!=null?freeclipEqDescription():t('main.12c29ab5a9'),layout:'setting',icon:'sliders',controlId:'eq-select',content:numericSelectControl({id:'eq-select',label:t('main.5e9d80d0e3'),describedBy:'eq-select-description',disabled:busy||!d.connected||!c.eq||r?.eq==null,value:r?.eq,options:(d.kind!=='freeclip'?[]:r?.presets.length?r.presets:[1,9]).map(value=>({value,label:eqLabel(value)}))})})}</section>${d.kind==='freeclip'?featureCards(d):d.kind==='studio'?studioCards(studios.get(d.id),busy,d.connected,deviceCards()):''}${deviceInformation(d,r)}`;
 const connections=host.querySelector('#studio-connections,#device-connections');if(connections)host.querySelector('.summary-card')?.after(connections);
}
function quickLayout(d:Device|undefined,r:Reading|undefined){if(!panel||!d||about)return;const host=root.querySelector('.device-content');if(!host)return;const c=capability(d,r);host.innerHTML=`<div class="quick-grid"><div class="quick-tile device-tile">${icon(d.kind==='studio')}<span>${esc(d.name.replace('HUAWEI ',''))}<small>${demo?t('main.816e79a461'):''}${d.connected?t('main.5be0323e8a'):t('main.3d52574ce1')}</small></span></div></div><section class="card quick-battery"><div class="section-heading"><h2>${profileFor(d.kind)?.form==='glasses'?t('main.5ac606a5d5'):t('main.9e95122c91')}</h2><span class="muted">${r?new Date(r.sampled).toLocaleTimeString(currentLocale()):t('main.c4cf69f358')}</span></div>${battery(r)}<p class="muted">${demo?t('main.bad84c328f'):t('main.a22f5e3ca6')}</p></section><section class="card quick-sound"><div class="section-heading"><h2>${t('main.e3908bbbb9')}</h2><span class="muted">${r?.eq!=null?t('main.6606488056')+esc(eqLabel(r.eq)):t('main.93e474c68e')}</span></div><div class="eq-options">${(d.kind!=='freeclip'?[]:r?.presets.length?r.presets:[1,9]).map(p=>`<button id="eq-${p}" data-eq="${p}" ${busy||!d.connected||!c.eq?'disabled':''} aria-pressed="${r?.eq===p}">${eqLabel(p)}</button>`).join('')}</div>${d.kind==='studio'?studioCards(studios.get(d.id),busy,d.connected,deviceCards()):''}</section>`}

function catalogPanel(){return panel?'':renderProductCatalog(catalogOpen,devices)}
function extendedLayout(d:Device|undefined,r:Reading|undefined){
 if(!d||!isExtended(d.kind)||settings||about)return;
 const host=root.querySelector('.device-content');if(!host)return;
 const cards=supportedCards(d.kind,supported.get(d.id),busy,d.connected,deviceCards(),refreshBusy);
 if(panel){
  host.querySelector('.quick-sound')?.remove();host.insertAdjacentHTML('beforeend',cards);
  const readButton=host.querySelector('#read');if(readButton){readButton.setAttribute('aria-label',t('main.aaef2819dd'));const caption=readButton.querySelector('small');if(caption)caption.textContent=t('main.e1324a82b5')}
  const note=host.querySelector('.quick-battery>.muted');if(note)note.textContent=demo?t('main.bad84c328f'):t('main.12e8284a16');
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
  if(update.state.key!==key)throw Error(t('main.76b83b38e0'));
  if(g===generation&&devices.find(x=>x.id===d.id)?.connected){supported.set(d.id,mergeSupportedUpdate(supported.get(d.id)??before,update));}
 }catch(e){if(g===generation){error=localizeDiagnostic(String(e));const snapshot=supported.get(d.id)??before;supported.set(d.id,mergeSupportedUpdate(snapshot,{state:{key,fields:{},error:localizeDiagnostic(String(e))},controls:[],sampled:Date.now()}));}}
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
   if(update.state.key!==sourceKey(key))throw Error(t('main.7c66b38b8e'));
   result=mergeSupportedUpdate(latestSupportedReading(supported.get(d.id)??before!,readings.get(d.id)),update);
  }else result=demo?demoSupported(d.kind):await invoke<SupportedSnapshot>('probe_supported',{id:d.id});
  if(g===generation&&devices.find(x=>x.id===d.id)?.connected){supported.set(d.id,result);if(key)readings.set(d.id,result.reading);else receiveReading(d.id,result.reading,false);if(!key&&!result.peers_error&&profileFor(d.kind)?.features.includes('dual'))rememberPeers(d.id,result.peers)}
 }catch(e){if(g===generation){if(isIoDeferred(e)){if(key)error=t('main.344a0729dc');else deferInitial(d.id);return}if(key&&before){const result=invalidateSupportedControl(latestSupportedReading(supported.get(d.id)??before,readings.get(d.id)),key,localizeDiagnostic(String(e)));supported.set(d.id,result);readings.set(d.id,result.reading)}else if(!before)supported.delete(d.id);error=localizeDiagnostic(String(e))}}
 finally{if(key)busy=false;else refreshBusy=false;render();if(key&&focusKey)document.getElementById(focusKey)?.focus({preventScroll:true})}
}

function latestStudio(id:string){const s=studios.get(id),r=readings.get(id);return s&&r?{...s,reading:{...r,eq:s.reading.eq,presets:s.reading.presets}}:s}
async function studioExtraAction(key:string,tag?:string,value?:number,restore=false){
 const d=current();if(d?.kind!=='studio'||!d.connected||busy||(refreshBusy&&key!=='anc_cycle')||!(key in studioExtraSources))return;
 const states=studioExtras.get(d.id)??[],state=states.find(s=>s.key===key);
 if(restore&&tag)value=restoreStudioExtraValue(state,tag);
 const control=state?.controls.find(c=>c.key===tag);
 if(tag&&(!control||control.value==null||value==null||!control.options.includes(value)||control.value===value))return;
 const focusId=tag?`studio-extra-${key}-${tag}`:`studio-extra-read-${key}`;
 if(key==='anc_cycle')ancCycleRevision++;
 const g=generation;busy=true;studioExtraPending=key;error='';render(key!=='anc_cycle');
 try{
  let update:StudioExtra;
  if(demo){update=structuredClone(states.find(s=>s.key===key)??demoStudioExtra(key));if(tag){for(const c of update.controls.filter(c=>key==='anc_cycle'||c.key===tag)){c.value=value!;update.fields[c.key]=[value!];}}}
  else update=await invoke<StudioExtra>(tag?'set_studio_extra':'read_studio_extra',{id:d.id,key,...(tag?{tag:Number(tag),value,expected:control!.value,expectedFields:state!.fields}:{})});
  if(update.key!==key)throw Error(t('main.76b83b38e0'));
  if(g===generation&&current()?.id===d.id&&current()?.connected)studioExtras.set(d.id,mergeStudioExtra(studioExtras.get(d.id)??[],{...update,confirmed:!!tag,feedback:tag?t('main.faddd27dc9', {p0: restore?t('main.31eb3f8fb6'):t('main.dcaee44404'), p1: extraOption(key,tag,value!), p2: update.notice??''}):undefined}));
 }catch(e){if(g===generation&&current()?.id===d.id&&current()?.connected){
  studioExtras.set(d.id,invalidateStudioExtra(studioExtras.get(d.id)??[],key,localizeDiagnostic(String(e))));
  if(key==='anc_cycle'&&tag&&!demo){try{
   // One read-only recovery, never another write. Keep usable current values.
   const actual=await invoke<StudioExtra>('read_studio_extra',{id:d.id,key});
   if(actual.key===key&&g===generation&&current()?.id===d.id&&current()?.connected)studioExtras.set(d.id,mergeStudioExtra(studioExtras.get(d.id)??[],{...actual,feedback:t('main.c36b40425e')}));
  }catch{/* Keep the original uncertainty and the manual read entry. */}}
 }}
 finally{busy=false;studioExtraPending=undefined;render(key!=='anc_cycle'||g!==generation);if(g===generation&&current()?.id===d.id)(document.getElementById(focusId)??document.getElementById(`studio-extra-read-${key}`))?.focus({preventScroll:true})}
}
let studioPending:{id:string;key:string;value:number}|null=null;
let studioFeedback:{id:string;key:string;text:string}|null=null;
let studioRevision=0;
async function retryStudioSync(id:string,key:string,g:number,revision:number){
 if(g!==generation||revision!==studioRevision||current()?.id!==id||!current()?.connected||busy)return;
 const before=latestStudio(id);if(!before)return;busy=true;render();
 try{const update=await invoke<StudioSettingUpdate>('read_studio_setting',{id,key});if(update.key!==key)throw Error(t('main.bfd57557a9'));
  if(g===generation&&revision===studioRevision){const result=mergeStudioSetting(latestStudio(id)??before,update);studios.set(id,result);readings.set(id,result.reading);if(key==='mode'||key==='level')ancUpdated.set(id,update.sampled??Date.now());studioFeedback=null;}
 }catch{/* One bounded read-only retry; normal automatic refresh remains available. */}
 finally{busy=false;render()}
}
async function studioAction(key?:string,value?:number){const d=current();if(!d||d.kind!=='studio'||busy||(!key&&refreshBusy))return;const focusKey=document.activeElement?.id;const before=latestStudio(d.id);const expected=key==='auto_pause'?before?.auto_pause:key==='eq'?before?.reading.eq:key==='dual_enabled'?before?.dual_enabled:key==='mode'?before?.anc?.mode:before?.anc?.level;const expectedMode=before?.anc?.mode??255;
 if(key&&value===expected)return;
 const g=generation,revision=++studioRevision,cycleRevision=ancCycleRevision;if(key)busy=true;else refreshBusy=true;error='';studioFeedback=null;if(key)studioPending={id:d.id,key,value:value!};render();
 try{
  let result:StudioSnapshot;
  if(key){
   if(!before)throw Error(t('main.2351f280ef'));
   const update=demo?{key,value:value!,anc:key==='mode'?{mode:value!,level:value===2?2:0}:key==='level'?{mode:expectedMode,level:value!}:null}:await invoke<StudioSettingUpdate>('set_studio',{id:d.id,key,value,expected,expectedMode});
   if(update.key!==key)throw Error(t('main.8ef2f8ed65'));
   result=mergeStudioSetting(latestStudio(d.id)??before,update);
  }else result=demo?structuredClone(before??demoStudio()):await invoke<StudioSnapshot>('probe_studio',{id:d.id});
  if(g===generation&&(key||revision===studioRevision)){
   if(!key&&result.anc_cycle&&cycleRevision===ancCycleRevision)studioExtras.set(d.id,syncStudioAnc(studioExtras.get(d.id)??[],result.anc_cycle));
   const latest=latestStudio(d.id);
   if(!key&&latest){if(result.anc_sampled!==undefined&&result.anc_sampled<(ancUpdated.get(d.id)??0)){result.anc=latest.anc;result.anc_sampled=ancUpdated.get(d.id);}if(result.reading.sampled<latest.reading.sampled)result.reading={...result.reading,battery:latest.reading.battery,charging:latest.reading.charging,sampled:latest.reading.sampled};}
   if(!key||key==='mode'||key==='level')ancUpdated.set(d.id,result.anc_sampled??Date.now());studios.set(d.id,result);if(key)readings.set(d.id,result.reading);else receiveReading(d.id,result.reading,false);if(!key&&!result.peers_error&&result.peers)rememberPeers(d.id,result.peers)
  }
 }catch(e){if(g===generation){
  if(isIoDeferred(e)){if(key)studioFeedback={id:d.id,key,text:t('main.344a0729dc')};else if(!before)deferInitial(d.id);return}
  if(key&&before){
   // Stale state and uncertain readback are recovered by reading only. Never
   // retry the write: a command may already have reached the headphones.
   try{
    const update=await invoke<StudioSettingUpdate>('read_studio_setting',{id:d.id,key});
    if(update.key!==key)throw Error(t('main.bfd57557a9'));
    if(g===generation){const result=mergeStudioSetting(latestStudio(d.id)??before,update);studios.set(d.id,result);readings.set(d.id,result.reading);if(key==='mode'||key==='level')ancUpdated.set(d.id,update.sampled??Date.now());
     if(update.value!==value||(key==='level'&&update.anc?.mode!==expectedMode))studioFeedback={id:d.id,key,text:t('main.bfd156aea2')};
    }
   }catch{if(g===generation){const result=invalidateStudioSetting(latestStudio(d.id)??before,key);studios.set(d.id,result);readings.set(d.id,result.reading);studioFeedback={id:d.id,key,text:t('main.6798d894d1')};setTimeout(()=>void retryStudioSync(d.id,key,g,revision),2500);}}
  }else{const s=studios.get(d.id);if(s)s.peers_error=t('main.6169500d59');error=localizeDiagnostic(String(e))}
 }}
 finally{if(key){busy=false;studioPending=null;}else refreshBusy=false;render();if(key&&focusKey)document.getElementById(focusKey)?.focus({preventScroll:true})}}

async function studioPeerAction(address:string,action:string){
 const d=current();if(!d||d.kind!=='studio'||busy)return;const s=studios.get(d.id);if(!s)return;
 const g=generation;peerRevision++;studioRevision++;peerFailure=null;peerPending={id:d.id,address,action,text:peerActionPendingText(action)};busy=true;error='';render();
 try{if(demo){const p=s.peers?.find(p=>p.address===address);if(p&&peerActionAllowed(p,action)){if(action==='connect')p.state=1;if(action==='disconnect')p.state=0;if(action==='preferred'){s.peers?.forEach(p=>p.preferred=0);p.preferred=1}if(action==='clear_preferred'){s.peers?.forEach(row=>{if(row.preferred!==null)row.preferred=0})}if(action==='auto_on')p.auto_connect=1;if(action==='auto_off')p.auto_connect=0;if(action==='unpair')s.peers=s.peers?.filter(x=>x.address!==address)}}
 else {const result=await invoke<{peers:Peer[];complete:boolean;notice:string|null}>('manage_studio_peer',{id:d.id,address,action});if(g===generation){s.peers=result.peers;s.peers_complete=result.complete;s.peers_notice=result.notice;s.peers_error=null}}if(g===generation&&!s.peers_error&&s.peers)rememberPeers(d.id,s.peers)}
 catch(e){if(g===generation){if(isIoDeferred(e)){error=t('main.344a0729dc');return}if(isConnectionAction(action)){s.peers_error=t('main.4ad529c99a');await recoverPeerConnection(d,address,action,g);return}s.peers_error=t('main.92484a9a37')+localizeDiagnostic(String(e));error=localizeDiagnostic(String(e));setTimeout(()=>{if(g===generation&&current()?.id===d.id&&!busy)void refreshConnections(true)},1200)}}finally{peerPending=null;busy=false;render()}
}
async function refreshConnections(quiet=false){
 const d=current();if(!d?.connected||d.kind!=='studio'||busy||refreshBusy)return;
 const s=studios.get(d.id);if(!s){await studioAction();return}
 if(demo){render();return}
 const g=generation,revision=peerRevision;refreshBusy=true;if(!quiet)error='';render();
 try{const result=await invoke<Pick<StudioSnapshot,'dual_enabled'|'dual_error'|'peers'|'peers_error'|'peers_complete'|'peers_notice'>>('refresh_studio_connections',{id:d.id});if(g===generation&&revision===peerRevision){Object.assign(s,result);if(!result.peers_error&&result.peers)rememberPeers(d.id,result.peers)}}
 catch(e){if(g===generation&&revision===peerRevision&&!isIoDeferred(e)){s.peers_error=localizeDiagnostic(String(e));if(!quiet)error=localizeDiagnostic(String(e))}}finally{refreshBusy=false;render()}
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
 const search=document.querySelector<HTMLInputElement>('#setting-search,#catalog-search');
 const menuSelect=document.querySelector<HTMLButtonElement>('.select-trigger[aria-expanded="true"]');
 const menu=menuSelect?document.getElementById(menuSelect.getAttribute('aria-controls')??''):null;
 return {top:pageScroller()?.scrollTop??0,left:pageScroller()?.scrollLeft??0,sidebarTop:document.getElementById('sidebar-devices')?.scrollTop??0,x:scrollX,y:scrollY,focus:active?.id,sortDevice:active?.closest<HTMLElement>('[data-sort-device]')?.dataset.sortDevice,selection:active===search?[search?.selectionStart??0,search?.selectionEnd??0]:null,menu:menuSelect?.id,option:menu?[...menu.children].findIndex(x=>x.classList.contains('is-active')):-1};
}
function syncSettingsSearch(){
 if(about){bindProductCatalog(root,catalogFilter);return}
 const search=document.querySelector<HTMLInputElement>('#setting-search');
 if(search){
  if(search.value!==settingSearch)search.value=settingSearch;
  if(settingSearch)filterSettings(document,settingSearch);
 }
}
function restoreView(v:ReturnType<typeof captureView>){
 const search=document.querySelector<HTMLInputElement>('#setting-search,#catalog-search');
 if(v.focus)document.getElementById(v.focus)?.focus({preventScroll:true});
 else if(v.sortDevice)[...document.querySelectorAll<HTMLElement>('[data-sort-device]')].find(item=>item.dataset.sortDevice===v.sortDevice)?.focus({preventScroll:true});
 if(search&&v.selection)search.setSelectionRange(v.selection[0],v.selection[1]);
 const trigger=v.menu?document.getElementById(v.menu) as HTMLButtonElement|null:null;
 const select=trigger?.parentElement?.querySelector('select');
 if(trigger&&select&&!trigger.disabled&&trigger.getAttribute('aria-expanded')!=='true'){trigger.focus({preventScroll:true});trigger.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));if(v.option>=0){trigger.dispatchEvent(new KeyboardEvent('keydown',{key:'Home',bubbles:true}));for(let i=0;i<v.option;i++)if(!select.options[i].disabled)trigger.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true}));}}
 const main=pageScroller();if(main){main.scrollTop=v.top;main.scrollLeft=v.left;}window.scrollTo(v.x,v.y);
 const sidebar=document.getElementById('sidebar-devices');if(sidebar)sidebar.scrollTop=v.sidebarTop;
}
function render(ensureDevice=true){if(ensureDevice)queueMicrotask(()=>{void ensureInitial()});const view=captureView();const d=current(),r=d?readings.get(d.id):undefined;const mounted=root;root=document.createElement('div');
 if(noticeWindow){const target=devices.find(x=>x.id===notice?.device_id)??devices.find(x=>notice?.detail.includes(x.name));const nr=target?readings.get(target.id):undefined;root.innerHTML=`<main class="notification"><span class="eyebrow" data-tauri-drag-region>${t('main.722720a7a0', {p0: demo?t('main.944b481803'):t('main.f48f870e1f')})}</span>${productImage(target?.kind??notice?.device_kind??'unknown',nr?.appearance,target?.name??notice?.detail)}<h2>${esc(notice?.title??t('main.c981225348'))}</h2><p>${esc(notice?.detail??t('main.a0a93fa556'))}</p>${notice?.kind!=='disconnected'?battery(nr,target?.kind??notice?.device_kind):''}<button id="dismiss">${t('main.27413c3156')}</button></main>`;reconcile(mounted,root);root=mounted;decorate();syncSettingsSearch();bind();return;}
 const showStudioAlerts=d?.kind==='studio'&&d.connected&&!settings&&!about;
 root.innerHTML=`<div data-busy="${busy}" class="shell ${panel?'compact':''}">${!panel?renderSidebar(orderedDevices(visibleDevices(),deviceOrder),d?.id,about?'about':settings?'settings':'devices',sidebarCollapsed):''}<main class="${about?'about-page':settings?'preferences-page':'devices-page'}"><header data-tauri-drag-region="deep"><div><h1>${about?t('main.c946c05ffe'):settings?t('main.57907a69fc'):panel?t('main.51da9693e6'):t('main.0542b7f634')}</h1></div></header>
 ${demo?`<div class="banner" data-tone="neutral">${t('main.7684d243f0', {p0: native&&!panel?`<button id="preview-center" class="preview-center-button">${t('main.779dbc8328')}</button>`:''})}</div>`:!native?`<div class="banner" data-tone="neutral">${t('main.d9ec9f1a38')}</div>`:''}
 ${deviceAlerts(scanError,error,notificationError,showStudioAlerts?(studioExtras.get(d!.id)??[]):[],showStudioAlerts&&studioFeedback?.id===d?.id?studioFeedback:null)}
 ${about?`${renderAppInfo(appVersion,updateCheck,native&&!demo,releaseOpenFailed)}${renderDiagnostics(diagnosticView,native&&!demo)}${catalogPanel()}`:settings?`${renderGeneralSettings(startupState,native&&!demo,busy||refreshBusy,localStorage.getItem('center-material')==='solid')}${renderNotificationSettings(prefs,notificationEnvironment,notificationSettings)}`:`<div class="device-content">${d?'':emptyDevices(false,native&&!demo)}
 </div>${demo?`<section class="demo-controls"><button id="simulate-connect">${t('main.a50e428e63')}</button><button id="simulate-low">${t('main.27ddbfa1c4')}</button><button id="simulate-fail">${t('main.c545027a07')}</button></section>`:''}`}
 <div id="device-order-status" class="visually-hidden" role="status" aria-live="polite"></div></main></div>
 ${notice?`<div class="toast" role="status"><strong>${esc(notice.title)}</strong><p>${esc(notice.detail)}</p><button id="dismiss">${t('main.27413c3156')}</button></div>`:''}
`;
 desktopLayout(d,r);quickLayout(d,r);extendedLayout(d,r);
 if(settings&&!panel)root.querySelector('main')?.insertAdjacentHTML('beforeend',`<p id="preferences-search-empty" class="search-empty" role="status" hidden>${t('main.d6f233acb7')}</p>`);
 if(d?.connected&&busy&&pendingControl)markSettingPending(root.querySelector('#'+pendingControl.id)?.closest('.feature-row,.setting-line')??null);
 if(d&&batterySlots(d.kind).length===1){const ring=root.querySelector('.device-content .battery-ring'),tile=root.querySelector(panel?'.device-tile':'.device-summary');if(ring&&tile){tile.append(ring);tile.classList.add('has-battery-ring');root.querySelector(panel?'.quick-battery':'.battery-line')?.remove();}}
 if(d&&!d.connected&&!panel&&native&&!demo)root.querySelector('.summary-card')?.insertAdjacentHTML('beforeend',offlineActions(d,knownProduct(d),connecting,busy||scanning||!!scanError));
 root.querySelectorAll('.quick-battery>.muted').forEach(n=>n.remove());
 if(!settings&&!about&&(scanning||d?.connected&&(refreshBusy||(busy&&studioExtraPending!=='anc_cycle'))||connecting)){
  const label=scanning?t('main.4e3ee256c6'):connecting?t('main.6cea2c0e09'):busy?t('main.57c4ab324f'):t('main.f8a97d790e');
  root.querySelector('main>header h1')?.insertAdjacentHTML('beforeend',`<span class="heading-loading" role="status" aria-label="${label}">${starRing()}</span>`);
 }
 if(d?.connected&&busy&&pendingEq!==null){
  const button=root.querySelector<HTMLButtonElement>('[data-eq="'+pendingEq+'"]');
  if(button){button.setAttribute('aria-busy','true');button.insertAdjacentHTML('afterbegin',`<span class="eq-loading-disc">${starRing()}</span>`);}
 }
 if(refreshBusy&&d?.connected)root.querySelector('#device-connections h2,#studio-connections h2')?.insertAdjacentHTML('beforeend',`<span class="heading-loading" role="status" aria-label="${t('main.f5a28f2151')}">${starRing()}</span>`);
 // Automatic refresh is shared by every product layout.
 root.querySelectorAll('#read,#scan,#scan-empty,#retry-scan,#probe,#studio-probe,#refresh-connections,#quick-theme,#quick-notify,.sample,.quick-battery>.section-heading>.muted').forEach(e=>e.remove());
 if(panel&&!d){const host=root.querySelector('.device-content');if(host)host.innerHTML=historyCards();}
 if(!d&&scanning){const host=root.querySelector('.device-content');if(host)host.innerHTML=`<section class="card empty">${loadingStatus(t('main.1dd8638c9f'),'medium')}</section>`;}
 if(panel&&d){const tile=root.querySelector('.device-tile');tile?.classList.add('connected-product');}
 if(d?.kind==='studio'){
  const pending=d.connected&&studioPending?.id===d.id?studioPending:null;
  const target=(key:string)=>root.querySelector(key==='mode'||key==='level'?'.noise-control':`#studio-${key}`)?.closest(key==='mode'||key==='level'?'.noise-control':'.feature-row');
  if(pending){const row=target(pending.key);markSettingPending(row??null);if(pending.key==='mode')root.querySelector(`#studio-mode-${pending.value}`)?.setAttribute('data-pending','true');}
 }
 if(d?.kind==='studio'){root.querySelector('#eq-select')?.closest('.card')?.remove();root.querySelectorAll('.group-label').forEach(e=>{if(e.textContent===t('main.e3908bbbb9'))e.remove()});const sound=root.querySelector('.quick-sound');if(sound)sound.replaceWith(...sound.querySelectorAll(':scope>.feature-card'));}if(d?.kind==='studio'&&!settings&&!about){const cards=(panel?studioAncCard:studioExtraCards)(d.connected?studioExtras.get(d.id)??[]:[],busy,d.connected,studioExtraPending,refreshBusy);const sound=panel?root.querySelector('.device-content #studio-sound'):null;if(sound)sound.insertAdjacentHTML('afterend',cards);else root.querySelector('.device-content')?.insertAdjacentHTML('beforeend',cards);}if(!panel&&!settings&&!about)groupDeviceModules(root);separateDesktopScroll();const v=peerView(),p=v.peers.find(p=>p.address===activePeer);if(p)root.insertAdjacentHTML('beforeend',isExtended(d?.kind)?supportedPeerSheet(p,v.stale):peerSheet(p,d?.kind==='studio',busy,v.stale,deletePeer,d?.connected&&peerPending?.id===d.id&&peerPending.address===p.address?peerPending:undefined));else activePeer='';if(refreshBusy&&d?.connected)root.querySelector('#peer-dialog .peer-sheet-status')?.insertAdjacentHTML('beforeend',`<span role="status" aria-label="${t('main.f5a28f2151')}">${starRing()}</span>`);reconcile(mounted,root);root=mounted;decorate();syncSettingsSearch();if(d?.connected&&busy&&pendingControl){const input=document.getElementById(pendingControl.id);if(input instanceof HTMLInputElement){input.checked=pendingControl.value===Number(input.dataset.on);input.setAttribute('aria-busy','true')}}bind();const dialog=document.querySelector<HTMLDialogElement>('#peer-dialog');if(dialog){if(!dialog.open){dialog.showModal();enterSurface(dialog,'sheet');}const previous=view.focus?document.getElementById(view.focus):null;const focus=previous&&dialog.contains(previous)?previous:document.getElementById(deletePeer?'peer-delete-cancel':'peer-close');focus?.focus({preventScroll:true});}if(!dialog)restoreView(view);}
function on(id:string,fn:()=>void){const e=document.getElementById(id);if(e)e.onclick=fn;}
let inventoryRevision=0;
function acceptDevices(next:Device[]){
 const recovered=!!scanError;scanError='';
 if((ingest(next)||recovered)&&!scanning)render();
}
async function scan():Promise<boolean>{
 if(!native||demo||scanning)return false;
 const revision=inventoryRevision;scanning=true;render();
 try{
  const next=await invoke<Device[]>('list_devices');
  if(revision===inventoryRevision)acceptDevices(next);
  return !scanError;
 }catch(e){if(revision===inventoryRevision)scanError=localizeDiagnostic(String(e));return false}
 finally{scanning=false;render()}
}
async function read(preset?:number){const d=current();if(!d||busy||(preset===undefined&&refreshBusy)||(preset!==undefined&&d.kind!=='freeclip'))return;const started=generation,foreground=preset!==undefined;if(foreground){busy=true;pendingEq=preset!;}else refreshBusy=true;error='';render();try{if(preset!==undefined){
 const update=demo?{eq:preset,presets:[1,10,3,9]}:await invoke<Pick<Reading,'eq'|'presets'>>('set_eq',{id:d.id,preset});
 if(started===generation)mergeEqUpdate(d.id,update);
 return;
}
const r=demo?(d.kind==='studio'?demoStudio().reading:isExtended(d.kind)?demoSupportedReading(d.kind):{model:'BTFT0017',firmware:'HarmonyOS 6.0.0.296(F001H003C00)',battery:[82,82,79,65],eq:1,presets:[1,10,3,9],sampled:Date.now()} as Reading):await invoke<Reading>('read_device',{id:d.id});if(started===generation&&current()?.id===d.id&&devices.find(x=>x.id===d.id)?.connected){receiveReading(d.id,r,false);}}catch(e){if(isIoDeferred(e)){if(foreground)error=t('main.344a0729dc');else deferInitial(d.id);return}if(foreground){const previous=readings.get(d.id);if(previous)readings.set(d.id,{...previous,eq:null,presets:[]});}error=localizeDiagnostic(String(e));}finally{if(foreground){busy=false;pendingEq=null;}else refreshBusy=false;render()}}
let nativeLanguageSync=Promise.resolve();
function syncNativeLanguage(){
 const locale=currentLocale();
 nativeLanguageSync=nativeLanguageSync.then(async()=>{
  if(!native||panel||noticeWindow||locale!==currentLocale())return;
  try{await invoke('set_display_language',{locale})}
  catch{if(locale===currentLocale()){error=t('language.syncError');render(false)}}
 });
 return nativeLanguageSync;
}
function applyLanguage(){
 syncLanguagePreference();
 document.title=t(panel?'window.center':noticeWindow?'window.notice':'window.main');
 render(false);
 void syncNativeLanguage();
}
function saveNotificationPreference(next:Preferences,refresh:boolean){
 try{
  localStorage.setItem('preferences',JSON.stringify(next));
  prefs=next;
 }catch{error=t('preferences.saveError');render(false);return}
 if(refresh)updateNotifications();
}
function focusCatalog(){
 if(!catalogOpen){catalogOpen=true;render(false)}
 document.querySelector('.compatibility-catalog')?.scrollIntoView({block:'start',behavior:'instant'});
 focusSearch(document.querySelector('#catalog-search'));
}
function showAbout(browse=false){
 settingSearch='';about=true;settings=false;catalogOpen=true;catalogFilter=initialCatalogFilter();
 render(false);void diagnosticAction('refresh');
 if(browse)focusCatalog();
 else pageScroller()?.scrollTo({top:0,behavior:'instant'});
}
function openDevice(id:string){
 settingSearch='';about=false;settings=false;
 selectProduct(id);
 pageScroller()?.scrollTo({top:0,behavior:'instant'});
 const item=document.querySelector<HTMLElement>('[data-device][aria-current=page]');
 item?.focus({preventScroll:true});
 item?.scrollIntoView({block:'nearest',behavior:'instant'});
}
if(!panel&&!noticeWindow)document.addEventListener('keydown',event=>{
 const input=document.querySelector<HTMLInputElement>('#setting-search');
 if(about||input)handleSearchKeys(event,()=>about?focusCatalog():focusSearch(input));
});
function bindAppInfo(){
 on('check-app-updates',()=>void checkForUpdates());
 on('open-app-releases',()=>void openReleases());
}
function bindDiagnostics(){
 on('diagnostics-refresh',()=>void diagnosticAction('refresh'));
 on('diagnostics-open',()=>void diagnosticAction('open'));
 const diagnosticSwitch=document.getElementById('diagnostics-enabled') as HTMLInputElement|null;if(diagnosticSwitch)diagnosticSwitch.onchange=()=>void diagnosticAction('set',diagnosticSwitch.checked);
}
function bindNotifications(){
 for(const action of ['test','open-settings'] as const)on('notification-'+action,()=>{void notificationAction(action)});
 document.querySelectorAll<HTMLInputElement>('[data-notification-preference]').forEach(input=>input.onchange=()=>{
  const key=input.dataset.notificationPreference as NotificationPreference;
  saveNotificationPreference({...prefs,[key]:input.checked},key==='low');
 });
 const threshold=document.querySelector<HTMLSelectElement>('#low-threshold');
 if(threshold)threshold.onchange=()=>{
  const value=Number(threshold.value);
  if(prefs.low&&isLowThreshold(value))saveNotificationPreference({...prefs,lowThreshold:value},true);
 };
}
function bindStartup(){
 on('startup-retry',()=>{void syncStartup()});
 const startupInput=document.getElementById('startup-enabled') as HTMLInputElement|null;
 if(startupInput)startupInput.onchange=()=>{void syncStartup(startupInput.checked)};
}
function bind(){
 const language=document.querySelector<HTMLSelectElement>('#display-language');
 if(language)language.onchange=()=>{try{saveLanguagePreference(languagePreference(language.value));applyLanguage()}catch{error=t('language.saveError');render(false)}};

 document.querySelectorAll<HTMLButtonElement>('[data-clip2-probe]').forEach(button=>button.onclick=()=>void probeClip2Extra(button.dataset.clip2Probe!));
 bindAppInfo();
 on('open-bluetooth',()=>void openBluetoothSettings());
 on('browse-products',()=>showAbout(true));
 on('catalog-toggle',()=>{catalogOpen=!catalogOpen;render(false)});
 bindDiagnostics();
 syncCenterDrag();
 for(const id of ['sidebar-devices','recent-devices']){const list=document.getElementById(id);if(list)bindDeviceReorder(list,reorderDevice);}
 document.querySelectorAll('[data-sort-device]').forEach(item=>item.setAttribute('aria-keyshortcuts','Alt+ArrowUp Alt+ArrowDown'));
 on('sidebar-toggle',()=>{sidebarCollapsed=!sidebarCollapsed;try{localStorage.setItem(sidebarCollapsedKey,String(sidebarCollapsed))}catch{error=t('main.22197da176');}render();document.getElementById('sidebar-toggle')?.focus({preventScroll:true});});
 document.querySelectorAll<HTMLButtonElement>('[data-reconnect]').forEach(b=>b.onclick=()=>void reconnectDevice(b.dataset.reconnect!));
 const closePeer=()=>{const id=activePeer;const finish=()=>{activePeer='';deletePeer=false;render();document.getElementById('peer-card-'+id)?.focus({preventScroll:true})};const dialog=document.querySelector<HTMLDialogElement>('#peer-dialog');if(dialog)exitSurface(dialog,finish);else finish()};
 document.querySelectorAll<HTMLButtonElement>('[data-open-peer]').forEach(b=>b.onclick=()=>{activePeer=b.dataset.openPeer!;deletePeer=false;render()});
 on('peer-close',closePeer);on('peer-delete',()=>{deletePeer=true;render();document.getElementById('peer-delete-cancel')?.focus()});on('peer-delete-cancel',()=>{deletePeer=false;render();document.getElementById('peer-delete')?.focus()});
 const peerDialog=document.getElementById('peer-dialog');if(peerDialog)peerDialog.oncancel=e=>{e.preventDefault();closePeer()};

 document.querySelectorAll<HTMLButtonElement>('[data-studio-peer]').forEach(b=>b.onclick=()=>{void studioPeerAction(b.dataset.studioPeer!,b.dataset.action!)});

 const eq=document.querySelector<HTMLSelectElement>('#eq-select');if(eq)eq.onchange=()=>void changeSetting(eq,value=>read(value));
 const search=document.querySelector<HTMLInputElement>('#setting-search');
 if(search)search.oninput=()=>{
  settingSearch=search.value;
  filterSettings(document,settingSearch);
  pageScroller()?.scrollTo({top:0,behavior:'instant'});
 };
 document.querySelectorAll<HTMLButtonElement>('[data-studio-extra-read]').forEach(b=>b.onclick=()=>void studioExtraAction(b.dataset.studioExtraRead!));
 if(demo&&native&&!panel)on('preview-center',()=>void invoke('show_window',{label:'center'}));
 document.querySelectorAll<HTMLSelectElement>('[data-studio-extra]').forEach(e=>e.onchange=()=>void studioExtraAction(e.dataset.studioExtra!,e.dataset.studioExtraTag!,Number(e.value)));
 document.querySelectorAll<HTMLButtonElement>('[data-studio-extra-restore]').forEach(b=>b.onclick=()=>void studioExtraAction(b.dataset.studioExtraRestore!,b.dataset.studioExtraTag!,undefined,true));
 document.querySelectorAll<HTMLInputElement>('[data-studio-anc-mode]').forEach(input=>input.onchange=()=>{
  const d=current();if(d?.kind!=='studio'||!d.connected||busy)return;
  const tag=input.dataset.studioExtraTag!,focusId=input.id;
  studioExtras.set(d.id,editAncCycle(studioExtras.get(d.id)??[],tag,input.dataset.studioAncMode!,input.checked));
  const target=ancCycleTarget(studioExtras.get(d.id)?.find(s=>s.key==='anc_cycle'),tag);
  if(target!==undefined)void studioExtraAction('anc_cycle',tag,target).then(()=>document.getElementById(focusId)?.focus({preventScroll:true}));
  else {render();document.getElementById(focusId)?.focus({preventScroll:true});}
 });
 document.querySelectorAll<HTMLButtonElement>('[data-studio-mode]').forEach(b=>b.onclick=()=>void studioAction('mode',Number(b.dataset.studioMode)));document.querySelectorAll<HTMLSelectElement|HTMLInputElement>('[data-studio]').forEach(e=>e.onchange=()=>void changeSetting(e,value=>studioAction(e.dataset.studio,value)));document.querySelectorAll<HTMLSelectElement|HTMLInputElement>('[data-supported]').forEach(select=>select.onchange=()=>void changeSetting(select,value=>supportedAction(select.dataset.supported,value)));
 document.querySelectorAll<HTMLButtonElement>('[data-eq]').forEach(b=>b.onclick=()=>void read(Number(b.dataset.eq)));
 document.querySelectorAll<HTMLSelectElement|HTMLInputElement>('[data-feature]').forEach(s=>s.onchange=()=>void changeSetting(s,value=>featureAction(s.dataset.feature,value)));
 document.querySelectorAll<HTMLButtonElement>('[data-peer]').forEach(b=>b.onclick=()=>{void featureAction(undefined,undefined,b.dataset.peer,b.dataset.action)});
 on('clear-notification-error',()=>{notificationError='';render()});on('clear-scan-error',()=>{scanError='';render()});on('clear-error',()=>{error='';render()});
 document.querySelectorAll<HTMLButtonElement>('[data-catalog-device]').forEach(b=>b.onclick=()=>openDevice(b.dataset.catalogDevice!));
 document.querySelectorAll<HTMLButtonElement>('[data-device]').forEach(b=>b.onclick=()=>{
  if(about||settings||selected!==b.dataset.device)openDevice(b.dataset.device!);
 });
 on('about',()=>{if(!about)showAbout()});
 on('settings',()=>{if(settings)return;settingSearch='';about=false;settings=true;render();pageScroller()?.scrollTo({top:0,behavior:'instant'});void notificationAction('refresh');void syncStartup()});on('device-page',()=>{if(!about&&!settings)return;settingSearch='';about=false;settings=false;render();pageScroller()?.scrollTo({top:0,behavior:'instant'})});
 bindNotifications();
 bindStartup();
 on('dismiss',()=>{notice=null;render();if(native&&noticeWindow)void invoke('hide_window')});
 const material=document.querySelector<HTMLSelectElement>('#center-material');
 if(material)material.onchange=()=>{
  try{
   localStorage.setItem('center-material',material.value);
   void syncCenterMaterial()?.catch(()=>{error=t('preferences.materialError');render(false)});
  }catch{error=t('preferences.saveError');render(false)}
 };
 on('simulate-connect',()=>acceptDevices(devices.map(x=>x.id===current()?.id?{...x,connected:!x.connected}:x)));on('simulate-low',()=>{const d=current();if(d){const r={...(isExtended(d.kind)?demoSupportedReading(d.kind):{model:d.kind==='studio'?'BTFM0001':'BTFT0017',firmware:t('main.193538685f'),eq:null,presets:[]}),battery:[Math.min(15,prefs.lowThreshold),15,18,null],sampled:Date.now()} as Reading;readings.set(d.id,r);tracker.battery(d,r,prefs).forEach(announce);render()}});on('simulate-fail',()=>{const d=current();if(d)readings.delete(d.id);error=t('main.6cc4d95158');render()});
}
window.addEventListener('languagechange',()=>{if(readLanguagePreference()==='system')applyLanguage()});
window.addEventListener('storage',event=>{
 if(event.key===languageStorageKey){applyLanguage();return;}
 if(event.key==='preferences'){prefs=preferences(localStorage.getItem('preferences'));if(settings)render(false);return;}
 if(event.key==='center-material'){if(settings)render(false);return;}
 if(noticeWindow&&event.key!==null)return;
 if(event.key===orderStorageKey){deviceOrder=loadDeviceOrder(localStorage.getItem(orderStorageKey));render();return;}
 if(event.key===sidebarCollapsedKey){sidebarCollapsed=localStorage.getItem(sidebarCollapsedKey)==='true';render();return;}
 if(event.key===selectedProductKey){
  if(panel&&native&&!demo){selected=localStorage.getItem(selectedProductKey)??selected;render()}
  return;
 }
 if(event.key===peerStorageKey){
  peerRecords=loadRecords(localStorage.getItem(peerStorageKey));
  if(!settings&&!about&&peerView().stale)render(false);
  return;
 }
 if(event.key===historyKey){
  history=loadHistory(localStorage.getItem(historyKey));syncDeviceOrder();
  if(panel&&!current())render(false);
  return;
 }
 if(event.key!==null)return;
 if(panel&&native&&!demo)selected=localStorage.getItem(selectedProductKey)??'';
 history=loadHistory(localStorage.getItem(historyKey));syncDeviceOrder();
 sidebarCollapsed=localStorage.getItem(sidebarCollapsedKey)==='true';
 peerRecords=loadRecords(localStorage.getItem(peerStorageKey));
 prefs=preferences(localStorage.getItem('preferences'));applyTheme();applyLanguage();
});
document.title=t(panel?'window.center':noticeWindow?'window.notice':'window.main');
await syncNativeLanguage();
syncDeviceOrder();applyTheme();render();
if(panel&&native){const s=await invoke<{visible:boolean;edge:Edge;generation:number}>('center_ready');if(s.visible){if(compositionCenter){root.style.visibility='visible';root.inert=false}else centerMotion!.open(s.edge,s.generation)}}
if(demo&&isDeviceKind(params.get('device'))){const kind=params.get('device')! as Device['kind'];ingest(deviceProfiles.map(p=>({id:'demo-'+p.kind,name:p.names[0],kind:p.kind,connected:p.kind===kind})));selected='demo-'+kind;render()};
if(native&&!demo&&!noticeWindow){
 await listen<{id:string;sampled:number;connections:Pick<StudioSnapshot,'peers'|'peers_error'|'peers_complete'|'peers_notice'|'dual_enabled'|'dual_error'>}>('peer_snapshot',({payload:p})=>{
  const d=devices.find(d=>d.id===p.id);
  if(busy||!d?.connected||p.sampled<(connectedSince.get(p.id)??Infinity)||p.sampled<(peersRefreshed.get(p.id)??0))return;
  const s=d.kind==='studio'?studios.get(p.id):d.kind==='freeclip'?features.get(p.id):undefined;
  if(s){Object.assign(s,p.connections);peersRefreshed.set(p.id,p.sampled);pendingPeers.delete(p.id);if(!p.connections.peers_error&&p.connections.peers)rememberPeers(p.id,p.connections.peers);if(!settings&&!about&&current()?.id===p.id)render(false)}
 });
 await listen('device-events-ready',()=>scheduleEventSync());
 await syncDeviceEvents();
 // Fallback for missed wake-ups. Only these two profiles publish events.
 const catchUp=()=>{if(devices.some(d=>d.connected&&(d.kind==='freeclip'||d.kind==='studio')))scheduleEventSync()};
 window.addEventListener('focus',catchUp);
 setInterval(catchUp,15000);
}
if(native&&!demo){
 await listen<{Ok?:Device[];Err?:string}>('devices',({payload})=>{
  inventoryRevision++;
  if(payload.Ok)acceptDevices(payload.Ok);
  else if(payload.Err&&payload.Err!==scanError){scanError=payload.Err;if(!scanning)render()}
 });
 if(noticeWindow)void listen<Notice>('notice',e=>{notice=e.payload;render()});
 else void scan();
}

function mergeEqUpdate(id:string,update:Pick<Reading,'eq'|'presets'>){
 const previous=readings.get(id);
 if(!previous||!devices.some(d=>d.id===id&&d.connected)||sameEq(previous,update))return false;
 readings.set(id,{...previous,eq:update.eq,presets:update.presets});
 return true;
}
function paintBattery(id:string,reading:Reading){
 const device=current();
 if(settings||about||device?.id!==id)return;
 const old=root.querySelector('.device-content .batteries');
 if(!old)return;
 const template=document.createElement('template');
 template.innerHTML=batteryMarkup(reading,device.kind);
 patch(old,template.content.firstElementChild!);
}
function receiveReading(id:string,reading:Reading,paint=true){
 const device=devices.find(d=>d.id===id);
 if(device&&!device.connected)return;
 const previous=readings.get(id);
 if(previous&&reading.sampled<previous.sampled)return;
 readings.set(id,reading);
 if(device&&!panel&&!noticeWindow){
  updateNotice(id,reading);
  tracker.battery(device,reading,prefs).forEach(announce);
 }
 // Even a background reading updates the cache, expiry and notification logic.
 if(!paint||settings||about)return;
 const change=readingChange(previous,reading);
 if(change==='none')return;
 if(noticeWindow){
  if(notice&&(notice.device_id?notice.device_id===id:device&&notice.detail.includes(device.name)))render(false);
  return;
 }
 if(!device||current()?.id!==id)return;
 if(change==='battery')paintBattery(id,reading);
 else render(false);
}
if(native){
 void listen<{id:string;result:{Ok?:Pick<Reading,'eq'|'presets'>}}>('eq-update',({payload})=>{
  if(payload.result.Ok&&mergeEqUpdate(payload.id,payload.result.Ok)&&!about&&!settings&&!noticeWindow&&current()?.id===payload.id)render(false);
 });
 void listen<{id:string;result:{Ok?:Reading;Err?:string}}>('reading',({payload})=>{
  if(payload.result.Ok)receiveReading(payload.id,payload.result.Ok);
 });
}
if(native&&!demo&&!noticeWindow){
 // A full snapshot already includes peers. One clock avoids opening two
 // sessions at the minute boundary and keeps peer sheets refreshing.
 let lastFullTick=Date.now();
 setInterval(()=>{
  const full=Date.now()-lastFullTick>=60000;
  if(full)lastFullTick=Date.now();
  if(!document.hasFocus()||document.visibilityState!=='visible'||about)return;
  if(settings){if(full)void notificationAction('refresh');return}
  const d=current();
  if(!d?.connected||busy||refreshBusy||scanning||scanError||document.querySelector('.select-menu,dialog[open]:not(#peer-dialog)'))return;
  if(full&&!document.querySelector('dialog[open]')){
   initializedDevices.delete(d.id);void ensureInitial();
  }else if(d.kind==='studio'&&studios.has(d.id))void refreshConnections(true);
  else if(d.kind==='freeclip'&&features.has(d.id)){pendingPeers.add(d.id);void refreshEventPeers()}
 },30000);
}







window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change',()=>{if(prefs.theme==='system')applyTheme()});


if(demo&&noticeWindow){notice={kind:'connected',title:t('main.1adfd371ae'),detail:t('main.d3b3a6a1b2')};readings.set('demo-freeclip',{model:'BTFT0017',firmware:t('main.193538685f'),battery:[82,82,79,65],eq:1,presets:[1,9],sampled:Date.now()});render()}

window.addEventListener('focus',()=>{void ensureInitial();if(settings){void notificationAction('refresh');void syncStartup()}});
if(settings){void notificationAction('refresh');void syncStartup();}
document.addEventListener('keydown',e=>{if(!e.defaultPrevented&&panel&&e.key==='Escape'&&!document.querySelector('dialog[open],.select-menu')){if(native)void invoke('close_center')}});
