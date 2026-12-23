import {chooseSelectValue} from './select-helpers';
import {test,expect} from '@playwright/test';
test.beforeEach(async({page})=>{await page.clock.install()});
import {demoFeatures} from '../src/features';
test('FreeClip priority can return to automatic selection',async({page})=>{
 await page.goto('/?demo=1&device=freeclip');await page.clock.fastForward(60001);await page.locator('#peer-card-001122334455').click();const action=page.locator('#peer-001122334455-preferred');await action.click();await expect(action).toHaveAttribute('aria-checked','true');await expect(action).toBeFocused();await action.click();await expect(action).toHaveAttribute('aria-checked','false');await expect(page.locator('#peer-001122334455-auto_on')).toBeEnabled();await page.keyboard.press('Escape');await expect(page.locator('.peer-state').filter({hasText:'优先'})).toHaveCount(0);
});
test('readonly gestures and peer capability guards are visible',async({page})=>{
 await page.goto('/?demo=1&device=freeclip');await page.clock.fastForward(60001);
 await expect(page.locator('#feature-long_left')).toBeDisabled();await expect(page.locator('#feature-long_left')).toHaveValue('10');await expect(page.locator('#feature-swipe')).toBeEnabled();await expect(page.locator('#feature-swipe_left')).toHaveCount(0);await page.locator('#feature-swipe').uncheck();await expect(page.locator('#feature-swipe')).not.toBeChecked();
 await page.locator('#peer-card-001122334466').click();await expect(page.locator('#peer-001122334466-preferred')).toBeDisabled();await page.keyboard.press('Escape');await page.locator('#peer-card-001122334455').click();await expect(page.locator('#peer-001122334455-connect')).toBeEnabled();
 await page.locator('#peer-001122334455-auto_on').click();await expect(page.locator('#peer-001122334455-auto_off')).toBeEnabled();
 await page.screenshot({path:'evidence/controls-candidate-demo.png',fullPage:true});
});
test('write uncertainty invalidates only affected setting and peer snapshot; readonly refresh recovers',async({page})=>{
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await page.addInitScript(f=>{
  (window as any).commands=[];
  (window as any).__TAURI_INTERNALS__={metadata:{currentWindow:{label:'main'},currentWebview:{label:'main'}},transformCallback:()=>1,unregisterCallback:()=>{},invoke:async(cmd:string,args:any)=>{
   (window as any).commands.push({cmd,args,time:Date.now()});
   if(cmd==='preview_mode')return false;
   if(cmd==='list_devices')return [{id:'fixture',name:'HUAWEI FreeClip',kind:'freeclip',connected:true}];
   if(cmd==='read_device')return {model:'BTFT0017',firmware:'test',battery:[80,80,80,80],presets:[1,9],eq:1,sampled:Date.now()};
   if(cmd==='probe_features')return structuredClone(f);
   if(cmd==='refresh_freeclip_connections')return structuredClone(f.peers);
   if(cmd==='device_events')return {cursor:0,events:[]};
   if(cmd==='connection_battery')return null;
   if(cmd==='update_notification')return [];
   if(cmd==='set_feature'||cmd==='manage_peer')throw '模拟：写入后回读失败，结果未知，可能已生效';
   if(cmd==='set_native_theme')return false;
   if(cmd==='notification_status')return {registeredForThisExecutable:false,registration:{errors:[]}};
   return 1;
  }};
 },demoFeatures());
 await page.goto('/');await expect(page.locator('#feature-double_left')).toBeEnabled();await page.clock.fastForward(60001);
 await chooseSelectValue(page,'feature-double_left','2');
 await expect(page.getByRole('alert')).toContainText('结果未知');await expect(page.locator('#feature-double_left')).toBeDisabled();await expect(page.locator('#feature-triple_left')).toBeEnabled();
 await page.clock.fastForward(60001);await expect(page.locator('#feature-double_left')).toBeEnabled();
 await page.locator('#peer-card-001122334455').click();await page.locator('#peer-001122334455-auto_on').click();await expect(page.locator('#peer-001122334455-auto_on')).toBeDisabled();await expect(page.getByRole('dialog')).toContainText('上次记录');await page.keyboard.press('Escape');await expect(page.locator('dialog[open]')).toHaveCount(0);
 await page.clock.fastForward(60001);await page.locator('#peer-card-001122334455').click();await expect(page.locator('#peer-001122334455-auto_on')).toBeEnabled();
 expect(await page.evaluate(()=>(window as any).commands.filter((call:any)=>call.cmd==='set_feature').map((call:any)=>call.args))).toEqual([{id:'fixture',key:'double_left',value:2}]);
 expect(await page.evaluate(()=>(window as any).commands.filter((call:any)=>call.cmd==='manage_peer').map((call:any)=>call.args))).toEqual([{id:'fixture',address:'001122334455',action:'auto_on'}]);
 expect(errors).toEqual([]);
});
