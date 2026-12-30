import {test,expect,type Page} from '@playwright/test';

async function setup(page:Page,preview=false){
 await page.addInitScript((preview:boolean)=>{
  const w=window as any;let callback=0;
  w.notificationCalls=[];w.failNotificationStatus=false;w.failNotificationTest=false;w.holdNotificationTest=false;
  w.notificationStatus={permissionState:'enabled',permissionReason:'allowed',availability:'available',registeredForThisExecutable:true,preview:false,canTest:true,canOpenSettings:true,deliveryVerified:false,activation:{state:'ready'}};
  w.__TAURI_INTERNALS__={transformCallback:()=>++callback,invoke:async(command:string)=>{
   if(command==='preview_mode')return preview;
   if(command==='autostart_status')return false;
   if(command==='list_devices')return [];
   if(command==='device_events')return {events:[],cursor:0};
   if(command==='notification_status'){w.notificationCalls.push(command);if(w.holdStatus)await new Promise(resolve=>w.releaseStatus=()=>{w.holdStatus=false;resolve(true)});if(w.failNotificationStatus)throw Error('通知查询暂时失败');return structuredClone(w.notificationStatus)}
   if(command==='test_notification'){w.notificationCalls.push(command);if(w.failNotificationTest)throw Error('测试通知未提交：系统拒绝');if(w.holdNotificationTest)return new Promise(resolve=>w.resolveNotificationTest=()=>resolve('submitted-to-windows'));return 'submitted-to-windows'}
   if(command==='open_notification_settings'){w.notificationCalls.push(command);return null}
   if(command==='send_notification'){w.notificationCalls.push(command);throw Error('不得自动发送通知')}
   return 1;
  }};
 },preview);
}

test('notification settings do not send automatically and an explicit test reports only submission',async({page})=>{
 await setup(page);await page.goto('/');await page.locator('#settings').click();
 await expect(page.locator('.notification-permission')).toContainText('Windows 允许通知');
 expect(await page.evaluate(()=>(window as any).notificationCalls.filter((x:string)=>x==='test_notification'||x==='send_notification'))).toEqual([]);
 await expect(page.getByRole('switch',{name:'设备连接',exact:true})).toBeChecked();
 await page.getByRole('switch',{name:'设备断开',exact:true}).uncheck();
 expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('preferences')!).disconnected)).toBe(false);
 await page.evaluate(()=>{(window as any).holdNotificationTest=true});await page.locator('#notification-test').click();
 await expect(page.locator('#notification-test')).toBeDisabled();await expect(page.locator('#notification-refresh')).toHaveCount(0);
 await expect(page.locator('#notification-test .star-ring')).toHaveCount(1);await expect(page.locator('#notification-test')).toHaveAttribute('aria-busy','true');
 await page.evaluate(()=>{document.getElementById('notification-test')!.dispatchEvent(new MouseEvent('click',{bubbles:true}));(window as any).resolveNotificationTest()});
 await expect(page.locator('.notification-result')).toContainText('已提交给 Windows，请查看通知');
 await expect(page.locator('#notification-test .star-ring')).toHaveCount(0);await expect(page.locator('#notification-test')).toHaveAttribute('aria-busy','false');
 expect(await page.evaluate(()=>(window as any).notificationCalls.filter((x:string)=>x==='test_notification'))).toHaveLength(1);
 await page.reload();await page.locator('#settings').click();await expect(page.getByRole('switch',{name:'设备断开',exact:true})).not.toBeChecked();
});

test('an asynchronous permission refresh preserves input focus, selection and the mounted sidebar',async({page})=>{
 await setup(page);await page.goto('/');await page.locator('#settings').click();
 await expect(page.locator('#notification-test')).toBeEnabled();
 await page.evaluate(()=>{
  const w=window as any;
  w.holdStatus=true;
  w.changes=0;
  w.observer=new MutationObserver((list)=>w.changes+=list.length);
  w.observer.observe(document.querySelector('aside'),{attributes:true,subtree:true,childList:true});
  window.dispatchEvent(new Event('focus'));
 });
 await expect(page.locator('#notification-test')).toBeDisabled();
 const search=page.locator('#setting-search');
 await search.fill('提醒');
 await search.evaluate((el:HTMLInputElement)=>el.setSelectionRange(0,1));
 await page.evaluate(()=>(window as any).releaseStatus());
 await expect(page.locator('#notification-test')).toBeEnabled();
 await expect(search).toBeFocused();
 expect(await search.evaluate((el:HTMLInputElement)=>[el.selectionStart,el.selectionEnd])).toEqual([0,1]);
 await expect(page.locator('#notification-pref-connected')).toBeHidden();
 expect(await page.evaluate(()=>{const w=window as any;w.observer.disconnect();return w.changes})).toBe(0);
});

test('missing registration, first notification and Windows restrictions remain distinct',async({page})=>{
 await setup(page);await page.goto('/');await page.locator('#settings').click();
 await expect(page.locator('.notification-permission')).toContainText('Windows 允许通知');
 await page.evaluate(()=>{Object.assign((window as any).notificationStatus,{registeredForThisExecutable:false,availability:'registration-incomplete',permissionState:'not-initialized',permissionReason:'first-notification',canTest:false})});
 await page.evaluate(()=>window.dispatchEvent(new Event('focus')));await expect(page.locator('.notification-permission')).toContainText('通知注册待完成');await expect(page.locator('#notification-test')).toBeDisabled();
 await page.evaluate(()=>{Object.assign((window as any).notificationStatus,{registeredForThisExecutable:true,availability:'first-notification',canTest:true})});
 await page.evaluate(()=>window.dispatchEvent(new Event('focus')));await expect(page.locator('.notification-permission')).toContainText('等待首次通知');await expect(page.locator('#notification-test')).toBeEnabled();
 for(const [permissionReason,text] of [['application-disabled','耳畔通知已被关闭'],['user-disabled','Windows 通知已被关闭'],['policy-disabled','通知受组织策略限制'],['manifest-disabled','当前安装不支持通知'],['unknown-setting','通知状态尚未确认']]){
  await page.evaluate(reason=>{Object.assign((window as any).notificationStatus,{availability:'disabled',permissionState:'disabled',permissionReason:reason,canTest:false})},permissionReason);
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')));await expect(page.locator('.notification-permission')).toContainText(text);await expect(page.locator('#notification-test')).toBeDisabled();
 }
 expect(await page.evaluate(()=>(window as any).notificationCalls.filter((x:string)=>x==='test_notification'))).toHaveLength(0);
 await page.locator('#notification-open-settings').click();expect(await page.evaluate(()=>(window as any).notificationCalls.filter((x:string)=>x==='open_notification_settings'))).toHaveLength(1);
});

test('failed queries and test errors remain recoverable without automatic retries',async({page})=>{
 await setup(page);await page.goto('/');await page.locator('#settings').click();await expect(page.locator('#notification-test')).toBeEnabled();
 await page.evaluate(()=>{(window as any).failNotificationStatus=true});await page.evaluate(()=>window.dispatchEvent(new Event('focus')));await expect(page.locator('.notification-result[role=alert]')).toContainText('通知查询暂时失败');await expect(page.locator('#notification-test')).toBeDisabled();
 await page.evaluate(()=>{(window as any).failNotificationStatus=false});await page.evaluate(()=>window.dispatchEvent(new Event('focus')));await expect(page.locator('#notification-test')).toBeEnabled();
 await page.evaluate(()=>{(window as any).failNotificationTest=true});await page.locator('#notification-test').click();await expect(page.locator('.notification-result[role=alert]')).toContainText('系统拒绝');
 expect(await page.evaluate(()=>(window as any).notificationCalls.filter((x:string)=>x==='test_notification'))).toHaveLength(1);
 await page.evaluate(()=>window.dispatchEvent(new Event('focus')));await page.evaluate(()=>{(window as any).failNotificationTest=false});await page.locator('#notification-test').click();await expect(page.locator('.notification-result')).toContainText('已提交给 Windows，请查看通知');
});

test('preview and browser settings never invoke notification effects and fit the narrow window',async({page,context})=>{
 await setup(page,true);await page.setViewportSize({width:740,height:620});await page.goto('/');await page.locator('#settings').click();
 await expect(page.locator('.notification-permission')).toContainText('演示环境');await expect(page.locator('#notification-test')).toBeDisabled();await expect(page.locator('#notification-open-settings')).toBeDisabled();
 expect(await page.evaluate(()=>(window as any).notificationCalls)).toEqual([]);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(740);
 const browser=await context.newPage();await browser.goto('/');await browser.locator('#settings').click();await expect(browser.locator('.notification-permission')).toContainText('浏览器预览');await expect(browser.locator('#notification-test')).toBeDisabled();await expect(browser.locator('#notification-open-settings')).toBeDisabled();await browser.close();
});
