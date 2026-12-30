import {localizeDiagnostic} from './diagnostic-copy.ts';
import {t} from './i18n.ts';
import {starRing} from './ui/loading.ts';
import {switchControl,selectControl} from './ui/controls.ts';
import {settingRow} from './ui/setting-row.ts';
import {escapeHtml as esc} from './ui/html.ts';
import {lowThresholds,type Preferences} from './model.ts';
import type {IconName} from './icons.ts';

export type NotificationEnvironment = 'native'|'browser'|'preview';
export type NotificationAction = 'refresh'|'test'|'open-settings';
export type NotificationPreference = 'connected'|'disconnected'|'low';
export type NotificationStatus = {
 permissionState:string;
 permissionReason:string;
 availability:string;
 registeredForThisExecutable:boolean;
 preview:boolean;
 canTest:boolean;
 canOpenSettings:boolean;
 deliveryVerified:boolean;
 activation?:{state:string;error?:string|null};
 windowsNotificationError?:string|null;
 windowsNotificationHresult?:string|null;
};
export type NotificationSettingsState = {
 status:NotificationStatus|null;
 busy:NotificationAction|null;
 error:string;
 feedback:string;
};
export type NotificationStatusCopy = {title:string;detail:string;tone:'neutral'|'success'|'warning'|'error'};


/** Reject incomplete transport replies instead of displaying a fabricated permission. */
export function parseNotificationStatus(raw:unknown):NotificationStatus {
 if(!raw||typeof raw!=='object')throw new Error(t('notification_settings.e4c931725f'));
 const value=raw as Record<string,unknown>;
 if(['permissionState','permissionReason','availability'].some(k=>typeof value[k]!=='string')||['registeredForThisExecutable','preview','canTest','canOpenSettings'].some(k=>typeof value[k]!=='boolean'))throw new Error(t('notification_settings.35617a8ca9'));
 const activation=value.activation&&typeof value.activation==='object'?value.activation as Record<string,unknown>:null;
 return {
  permissionState:value.permissionState as string,permissionReason:value.permissionReason as string,availability:value.availability as string,
  registeredForThisExecutable:value.registeredForThisExecutable as boolean,preview:value.preview as boolean,canTest:value.canTest as boolean,canOpenSettings:value.canOpenSettings as boolean,
  // Submission never verifies visible delivery, even if an unexpected reply says otherwise.
  deliveryVerified:false,
  activation:activation&&typeof activation.state==='string'?{state:activation.state,error:typeof activation.error==='string'?activation.error:null}:undefined,
  windowsNotificationError:typeof value.windowsNotificationError==='string'?value.windowsNotificationError:null,
  windowsNotificationHresult:typeof value.windowsNotificationHresult==='string'?value.windowsNotificationHresult:null,
 };
}

export function notificationStatusCopy(environment:NotificationEnvironment,status:NotificationStatus|null):NotificationStatusCopy {
 if(environment==='preview'||status?.preview)return {title:t('notification_settings.591a20411e'),detail:t('notification_settings.80310b1544'),tone:'neutral'};
 if(environment==='browser')return {title:t('notification_settings.3af37d3044'),detail:t('notification_settings.741db00172'),tone:'neutral'};
 if(!status)return {title:t('notification_settings.e74f7311d2'),detail:t('notification_settings.5437a65ff0'),tone:'neutral'};
 if(!status.registeredForThisExecutable||status.availability==='registration-incomplete')return {title:t('notification_settings.cff72eaed5'),detail:t('notification_settings.26bb9b3db8'),tone:'warning'};
 if(status.activation?.state==='failed'||status.availability==='activation-failed')return {title:t('notification_settings.e7f942a2fd'),detail:t('notification_settings.2203dd76ef'),tone:'error'};
 if(status.permissionState==='not-initialized'&&status.permissionReason==='first-notification')return {title:t('notification_settings.e5b66c12d2'),detail:t('notification_settings.2e71029648'),tone:'neutral'};
 if(status.permissionState==='enabled'&&status.permissionReason==='allowed'&&status.availability==='available')return {title:t('notification_settings.af70a441c8'),detail:t('notification_settings.1e91291ab2'),tone:'success'};
 if(status.permissionState==='disabled'){
  const reason:Record<string,NotificationStatusCopy>={
   'application-disabled':{title:t('notification_settings.df9ff447c5'),detail:t('notification_settings.9fd0f9900e'),tone:'warning'},
   'user-disabled':{title:t('notification_settings.72d2423495'),detail:t('notification_settings.db2b23f084'),tone:'warning'},
   'policy-disabled':{title:t('notification_settings.fd6f1774eb'),detail:t('notification_settings.8666a509a9'),tone:'warning'},
   'manifest-disabled':{title:t('notification_settings.a2a93b5614'),detail:t('notification_settings.81d9357706'),tone:'warning'},
  };
  if(Object.hasOwn(reason,status.permissionReason))return reason[status.permissionReason];
 }
 if(status.permissionState==='query-failed'||status.availability==='query-failed')return {title:t('notification_settings.a8ebac8352'),detail:t('notification_settings.242ca62a1d'),tone:'error'};
 return {title:t('notification_settings.200ddbccad'),detail:t('notification_settings.1ce57c5051'),tone:'warning'};
}

/** Buttons use both the trusted environment and the latest native capability reply. */
export function notificationActionAllowed(action:NotificationAction,environment:NotificationEnvironment,state:NotificationSettingsState):boolean {
 if(environment!=='native'||state.status?.preview||state.busy)return false;
 if(action==='refresh')return true;
 if(action==='open-settings')return state.status?.canOpenSettings??true;
 const s=state.status;
 return !!s&&!state.error&&s.canTest&&s.registeredForThisExecutable&&s.activation?.state!=='failed'&&(
  s.availability==='available'&&s.permissionState==='enabled'&&s.permissionReason==='allowed'||
  s.availability==='first-notification'&&s.permissionState==='not-initialized'&&s.permissionReason==='first-notification'
 );
}

export function notificationTestFeedback(result:unknown):string {
 if(result!=='submitted-to-windows')throw new Error(t('notification_settings.de3615c6e5'));
 return t('notification_settings.9a8a557510');
}

export function renderNotificationSettings(prefs:Pick<Preferences,NotificationPreference|'lowThreshold'>,environment:NotificationEnvironment,state:NotificationSettingsState):string {
 const copy=notificationStatusCopy(environment,state.status);
 const statusCopy=state.busy==='refresh'?{...copy,title:t('notification_settings.cddaf0e579')}:copy;
 const disabled=(action:NotificationAction)=>notificationActionAllowed(action,environment,state)?'':' disabled';
 const choices:[NotificationPreference,IconName,string,string][]=[
  ['connected','bluetooth',t('notification_settings.a436154184'),t('notification_settings.b31311a385')],
  ['disconnected','disconnected',t('notification_settings.33f4195f62'),t('notification_settings.a9a928e430')],
  ['low','battery',t('notification_settings.2974f97b5a'),t('notification_settings.07f4f7f144',{level:prefs.lowThreshold})],
 ];
 const thresholds=settingRow({
  label:t('notification.threshold'),icon:'bell',controlId:'low-threshold',
  content:selectControl({
   id:'low-threshold',label:t('notification.threshold'),disabled:!prefs.low,value:prefs.lowThreshold,
   options:lowThresholds.map(value=>({value,label:value+'%'})),
  }),
 });
 return `<section id="notification-settings" class="card feature-card notification-settings" aria-labelledby="notification-settings-title"><h2 id="notification-settings-title">${t('notification_settings.f48f870e1f')}</h2><div class="notification-permission" data-tone="${statusCopy.tone}" role="status" aria-live="polite"><strong>${state.busy==='refresh'?starRing():''}${esc(statusCopy.title)}</strong><p class="muted">${esc(statusCopy.detail)}</p></div><div class="notification-preferences">${choices.map(([key,icon,label,description])=>settingRow({icon,label,description,controlId:`notification-pref-${key}`,content:switchControl({id:`notification-pref-${key}`,label,describedBy:`notification-pref-${key}-description`,data:{'notification-preference':key},checked:prefs[key]})})).join('')}${thresholds}</div><div class="notification-actions"><button id="notification-open-settings" aria-busy="${state.busy==='open-settings'}"${disabled('open-settings')}>${t('notification_settings.a0825d91f7', {p10: state.busy==='open-settings'?starRing():''})}</button><button id="notification-test" aria-busy="${state.busy==='test'}"${disabled('test')}>${state.busy==='test'?starRing()+t('notification_settings.26ef00b7d0'):t('notification_settings.a6df8d6615')}</button></div>${state.error?`<p class="notification-result is-error" role="alert">${esc(localizeDiagnostic(state.error))}</p>`:''}${state.feedback?`<p class="notification-result" role="status">${esc(localizeDiagnostic(state.feedback))}</p>`:''}</section>`;
}
