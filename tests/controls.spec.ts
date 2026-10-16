import {test,expect} from '@playwright/test';
import {demoFeatures} from '../src/features';
test('readonly gestures and peer capability guards are visible',async({page})=>{
 await page.goto('/?demo=1');await page.getByRole('button',{name:'探测 / 刷新能力'}).click();
 await expect(page.locator('#feature-long_left')).toBeDisabled();await expect(page.locator('#feature-long_left')).toHaveValue('10');await expect(page.locator('#feature-swipe_left')).toBeDisabled();
 await expect(page.locator('#peer-001122334466-preferred')).toBeDisabled();await expect(page.locator('#peer-001122334455-disconnect')).toBeDisabled();
 await page.locator('#peer-001122334455-auto_on').click();await expect(page.locator('#peer-001122334455-auto_off')).toBeEnabled();
 await page.screenshot({path:'evidence/controls-candidate-demo.png',fullPage:true});
});
test('write uncertainty invalidates only affected setting and peer snapshot; readonly refresh recovers',async({page})=>{
 await page.addInitScript(f=>{
  (window as any).__TAURI_INTERNALS__={metadata:{currentWindow:{label:'main'},currentWebview:{label:'main'}},transformCallback:()=>1,unregisterCallback:()=>{},invoke:async(cmd:string)=>{
   if(cmd==='preview_mode')return false;
   if(cmd==='list_devices')return [{id:'fixture',name:'HUAWEI FreeClip',kind:'freeclip',connected:true}];
   if(cmd==='read_device')throw '模拟：基础读取未提供';
   if(cmd==='probe_features')return structuredClone(f);
   if(cmd==='set_feature'||cmd==='manage_peer')throw '模拟：写入后回读失败，结果未知，可能已生效';
   if(cmd==='set_native_theme')return false;
   if(cmd==='notification_status')return {registeredForThisExecutable:false,registration:{errors:[]}};
   return 1;
  }};
 },demoFeatures());
 await page.goto('/');await page.getByRole('button',{name:'探测 / 刷新能力'}).click();
 await page.locator('#feature-double_left').selectOption('2');
 await expect(page.getByRole('alert')).toContainText('结果未知');await expect(page.locator('#feature-double_left')).toBeDisabled();await expect(page.locator('#feature-triple_left')).toBeEnabled();
 await page.getByRole('button',{name:'探测 / 刷新能力'}).click();await expect(page.locator('#feature-double_left')).toBeEnabled();
 await page.locator('#peer-001122334455-auto_on').click();await expect(page.locator('[data-peer]')).toHaveCount(0);await expect(page.getByText(/操作结果未知，请只读刷新/)).toBeVisible();
 await page.getByRole('button',{name:'探测 / 刷新能力'}).click();await expect(page.locator('#peer-001122334455-auto_on')).toBeEnabled();
});
