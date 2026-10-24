import {test} from 'node:test';
import assert from 'node:assert/strict';
import {defaults} from '../src/model.ts';
import {notificationStatusCopy,parseNotificationStatus,notificationActionAllowed,notificationTestFeedback,renderNotificationSettings,type NotificationStatus,type NotificationSettingsState} from '../src/notification-settings.ts';

function status(overrides:Partial<NotificationStatus>={}):NotificationStatus{return {permissionState:'enabled',permissionReason:'allowed',availability:'available',registeredForThisExecutable:true,preview:false,canTest:true,canOpenSettings:true,deliveryVerified:false,activation:{state:'ready'},...overrides};}
function state(s:NotificationStatus|null=status()):NotificationSettingsState{return {status:s,busy:null,error:'',feedback:''};}

test('notification copy distinguishes Windows permission from installation identity and first use',()=>{
 assert.match(notificationStatusCopy('native',status({registeredForThisExecutable:false,availability:'registration-incomplete'})).title,/未完成通知注册/);
 const first=notificationStatusCopy('native',status({permissionState:'not-initialized',permissionReason:'first-notification',availability:'first-notification'}));assert.equal(first.title,'等待首次通知');assert.match(first.detail,/不代表通知被禁用/);
 assert.equal(notificationStatusCopy('native',status()).title,'Windows 允许通知');
 assert.match(notificationStatusCopy('native',status({activation:{state:'failed',error:'故障'}})).title,/点击服务/);
 const reasons=['application-disabled','user-disabled','policy-disabled','manifest-disabled'];const titles=reasons.map(reason=>notificationStatusCopy('native',status({permissionState:'disabled',permissionReason:reason,availability:'disabled',canTest:false})).title);assert.equal(new Set(titles).size,reasons.length);
 assert.match(titles[2],/组织策略/);assert.match(notificationStatusCopy('native',status({permissionReason:'unknown-setting',permissionState:'disabled'})).title,/尚未确认/);
 assert.match(notificationStatusCopy('native',status({permissionState:'query-failed',permissionReason:'query-failed',availability:'query-failed'})).title,/无法查询/);
});

test('test permission fails closed for every nonnative, blocked, stale or unexpected status',()=>{
 assert.equal(notificationActionAllowed('test','native',state()),true);
 assert.equal(notificationActionAllowed('test','native',state(status({permissionState:'not-initialized',permissionReason:'first-notification',availability:'first-notification'}))),true);
 for(const environment of ['browser','preview'] as const)for(const action of ['refresh','test','open-settings'] as const)assert.equal(notificationActionAllowed(action,environment,state()),false);
 for(const override of [{preview:true},{registeredForThisExecutable:false},{activation:{state:'failed'}},{canTest:false},{availability:'disabled'},{availability:'activation-failed'},{permissionState:'disabled'},{permissionReason:'unknown-setting'}])assert.equal(notificationActionAllowed('test','native',state(status(override))),false);
 assert.equal(notificationActionAllowed('test','native',{...state(),error:'状态查询失败'}),false);
 assert.equal(notificationActionAllowed('test','native',{...state(),busy:'test'}),false);
 assert.equal(notificationActionAllowed('test','native',state(null)),false);
 assert.equal(notificationActionAllowed('refresh','native',state(null)),true);
 assert.equal(notificationActionAllowed('open-settings','native',state(null)),true);
});

test('native status parsing and test submission never imply visible delivery',()=>{
 assert.throws(()=>parseNotificationStatus(1),/有效/);assert.throws(()=>parseNotificationStatus({permissionState:'enabled'}),/完整/);
 assert.equal(parseNotificationStatus({...status(),deliveryVerified:true}).deliveryVerified,false);
 assert.match(notificationTestFeedback('submitted-to-windows'),/^已提交给 Windows，请查看通知/);
 for(const value of ['sent','shown','success',true,null,undefined])assert.throws(()=>notificationTestFeedback(value),/未确认接收/);
});

test('settings render the exact preference values, escape errors and explain preview restrictions',()=>{
 const html=renderNotificationSettings({...defaults,disconnected:false},'native',{...state(),error:'<script>bad</script>',feedback:'<submitted>'});
 assert.match(html,/id="notification-pref-connected"[^>]* checked/);assert.doesNotMatch(html,/id="notification-pref-disconnected"[^>]* checked/);
 assert.ok(html.includes('&lt;script&gt;bad&lt;/script&gt;'));assert.ok(html.includes('&lt;submitted&gt;'));assert.equal((html.match(/role="switch"/g)||[]).length,3);
 assert.match(html,/id="notification-test"[^>]* disabled/);
 for(const environment of ['preview','browser'] as const){const preview=renderNotificationSettings(defaults,environment,state());assert.match(preview,/不会发送/);assert.match(preview,/id="notification-test"[^>]* disabled/);assert.match(preview,/id="notification-open-settings"[^>]* disabled/);}
});
