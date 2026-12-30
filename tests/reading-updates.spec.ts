import {test,expect} from '@playwright/test';
import {demoFeatures} from '../src/features';

test('background samples update only visible values, retain controls and still notify once',async({page})=>{
 await page.addInitScript(features=>{
  const w=window as any;
  const callbacks=new Map<number,Function>(),handlers=new Map<string,number>();
  let seq=0;
  const reading={model:'BTFT0017',firmware:'fixture',battery:[80,80,79,60],charging:false,eq:1,presets:[1,9],sampled:Date.now()};
  w.sample=(patch:object={},id='clip')=>callbacks.get(handlers.get('reading')!)?.({payload:{id,result:{Ok:{...reading,sampled:Date.now(),...patch}}}});
  w.calls=[];
  w.__TAURI_INTERNALS__={
   transformCallback:(f:Function)=>{callbacks.set(++seq,f);return seq},
   invoke:async(cmd:string,a:any)=>{
    w.calls.push({cmd,a});
    if(cmd==='preview_mode')return false;
    if(cmd==='plugin:event|listen'){handlers.set(a.event,a.handler);return 1}
    if(cmd==='list_devices')return ['clip','second'].map(id=>({id,connected:true,name:'HUAWEI FreeClip',kind:'freeclip'}));
    if(cmd==='device_events')return {cursor:0,events:[]};
    if(cmd==='read_device'||cmd==='connection_battery')return structuredClone(reading);
    if(cmd==='probe_features')return structuredClone(features);
    if(cmd==='update_notification')return [];
    if(cmd==='notification_status')return {permissionState:'enabled',permissionReason:'allowed',availability:'available',registeredForThisExecutable:true,preview:false,canTest:true,canOpenSettings:true};
    return false;
   }
  };
 },demoFeatures());
 await page.goto('/');
 await expect(page.locator('#feature-auto_pause')).toBeEnabled();
 await page.locator('#eq-select-trigger').click();
 await expect(page.locator('.select-menu')).toBeVisible();
 const changes=await page.evaluate(()=>{
  const observer=new MutationObserver(()=>{});
  observer.observe(document.querySelector('#app')!,{subtree:true,childList:true,attributes:true,characterData:true});
  const w=window as any;
  w.calls=[];
  for(let i=0;i<10;i++){
   w.sample();
   w.sample({battery:[71+i,70,72,65]},'second');
   window.dispatchEvent(new StorageEvent('storage',{key:'unrelated'}));
  }
  const unchanged=observer.takeRecords().length;
  w.sample({charging:true,battery:[18,18,18,65]});
  const outside=observer.takeRecords().filter(record=>!document.querySelector('.batteries')!.contains(record.target)).length;
  observer.disconnect();
  return {unchanged,outside};
 });
 expect(changes).toEqual({unchanged:0,outside:0});
 await expect(page.locator('.select-menu')).toBeVisible();
 await expect(page.locator('.charging-indicator')).toBeVisible();
 await expect(page.locator('.batteries strong').first()).toContainText('18');
 await page.evaluate(()=>{const w=window as any;w.sample({sampled:1});w.sample({battery:[18,18,18,65],charging:true})});
 await expect(page.locator('.charging-indicator')).toBeVisible();
 expect(await page.evaluate(()=>(window as any).calls.filter((c:any)=>c.cmd==='notify'&&c.a.notice.kind==='low').length)).toBe(1);
 await page.keyboard.press('Escape');
 await page.locator('#settings').click();
 await page.locator('#notification-pref-connected').uncheck();
 await page.evaluate(()=>(window as any).sample({battery:[95,95,90,80]}));
 expect(await page.evaluate(()=>(window as any).calls.some((c:any)=>['set_native_theme','center_appearance'].includes(c.cmd)))).toBe(false);
 await page.locator('#device-page').click();
 await expect(page.locator('.batteries strong').first()).toContainText('95');
});
