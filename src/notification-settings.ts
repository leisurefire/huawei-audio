import {starRing} from './ui/loading.ts';
import {switchControl} from './ui/controls.ts';
import {settingRow} from './ui/setting-row.ts';
import {escapeHtml as esc} from './ui/html.ts';
import type {Preferences} from './model.ts';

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
 if(!raw||typeof raw!=='object')throw new Error('Windows 未返回有效的通知状态，将自动重试。');
 const value=raw as Record<string,unknown>;
 if(['permissionState','permissionReason','availability'].some(k=>typeof value[k]!=='string')||['registeredForThisExecutable','preview','canTest','canOpenSettings'].some(k=>typeof value[k]!=='boolean'))throw new Error('Windows 未返回完整的通知状态，将自动重试。');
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
 if(environment==='preview'||status?.preview)return {title:'演示环境',detail:'这里只预览通知设置，不会发送系统通知或打开 Windows 设置。',tone:'neutral'};
 if(environment==='browser')return {title:'浏览器预览',detail:'系统通知在 Windows 安装版中提供，浏览器预览不会发送通知。',tone:'neutral'};
 if(!status)return {title:'通知状态待查询',detail:'自动查询 Windows 是否允许耳畔发送通知。',tone:'neutral'};
 if(!status.registeredForThisExecutable||status.availability==='registration-incomplete')return {title:'当前程序尚未完成通知注册',detail:'请使用当前用户安装版；已安装时，重新运行安装程序可修复通知快捷方式。此操作不会更改 Windows 通知权限。',tone:'warning'};
 if(status.activation?.state==='failed'||status.availability==='activation-failed')return {title:'通知点击服务未启动',detail:'请重新启动耳畔后会自动更新状态；问题持续时，可重新运行安装程序修复。',tone:'error'};
 if(status.permissionState==='not-initialized'&&status.permissionReason==='first-notification')return {title:'等待首次通知',detail:'Windows 尚未建立通知记录。可主动发送一次静音测试，再到通知中心查看；这不代表通知被禁用。',tone:'neutral'};
 if(status.permissionState==='enabled'&&status.permissionReason==='allowed'&&status.availability==='available')return {title:'Windows 允许通知',detail:'设备通知保持静音。横幅和通知中心中的显示还取决于 Windows 设置与勿扰状态。',tone:'success'};
 if(status.permissionState==='disabled'){
  const reason:Record<string,NotificationStatusCopy>={
   'application-disabled':{title:'耳畔通知已被关闭',detail:'可打开 Windows 通知设置，为耳畔开启通知。',tone:'warning'},
   'user-disabled':{title:'Windows 通知已被关闭',detail:'可打开 Windows 通知设置，检查系统通知开关。',tone:'warning'},
   'policy-disabled':{title:'通知受组织策略限制',detail:'当前 Windows 策略禁用了通知，需要由设备管理员调整。',tone:'warning'},
   'manifest-disabled':{title:'当前安装不支持通知',detail:'Windows 拒绝了当前应用的通知配置，请重新运行安装程序修复。',tone:'warning'},
  };
  if(Object.hasOwn(reason,status.permissionReason))return reason[status.permissionReason];
 }
 if(status.permissionState==='query-failed'||status.availability==='query-failed')return {title:'暂时无法查询通知状态',detail:'稍后会自动更新，或打开 Windows 通知设置检查当前状态。',tone:'error'};
 return {title:'通知状态尚未确认',detail:'Windows 返回了未识别的状态，可在系统通知设置中检查。',tone:'warning'};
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
 if(result!=='submitted-to-windows')throw new Error('Windows 未确认接收测试通知，等待自动更新状态后重试。');
 return '已提交给 Windows，请查看通知。未出现时，可检查勿扰模式和通知横幅设置。';
}

export function renderNotificationSettings(prefs:Pick<Preferences,NotificationPreference>,environment:NotificationEnvironment,state:NotificationSettingsState):string {
 const copy=notificationStatusCopy(environment,state.status);
 const statusCopy=state.busy==='refresh'?{...copy,title:'正在查询通知状态…'}:copy;
 const disabled=(action:NotificationAction)=>notificationActionAllowed(action,environment,state)?'':' disabled';
 const choices:[NotificationPreference,string,string][]=[['connected','设备连接','连接耳机时显示通知'],['disconnected','设备断开','耳机断开连接时显示通知'],['low','低电量提醒','耳机或充电盒电量不高于 20% 时提醒']];
 return `<section class="card feature-card notification-settings" aria-labelledby="notification-settings-title"><div class="section-heading"><h2 id="notification-settings-title">设备通知</h2><button id="notification-refresh" aria-busy="${state.busy==='refresh'}"${disabled('refresh')}>${state.busy==='refresh'?starRing()+'查询中…':'刷新状态'}</button></div><div class="notification-permission" data-tone="${statusCopy.tone}" role="status" aria-live="polite"><strong>${state.busy==='refresh'?starRing():''}${esc(statusCopy.title)}</strong><p class="muted">${esc(statusCopy.detail)}</p></div><div class="notification-preferences">${choices.map(([key,label,description])=>settingRow({label,description,controlId:`notification-pref-${key}`,content:switchControl({id:`notification-pref-${key}`,label,describedBy:`notification-pref-${key}-description`,data:{'notification-preference':key},checked:prefs[key]})})).join('')}</div><div class="notification-actions"><button id="notification-open-settings" aria-busy="${state.busy==='open-settings'}"${disabled('open-settings')}>${state.busy==='open-settings'?starRing():''}Windows 通知设置</button><button id="notification-test" aria-busy="${state.busy==='test'}"${disabled('test')}>${state.busy==='test'?starRing()+'正在提交…':'发送静音测试'}</button></div>${state.error?`<p class="notification-result is-error" role="alert">${esc(state.error)}</p>`:''}${state.feedback?`<p class="notification-result" role="status">${esc(state.feedback)}</p>`:''}</section>`;
}
