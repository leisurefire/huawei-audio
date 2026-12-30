import {expect,test} from '@playwright/test';
import {demoSupported} from '../src/supported';
import {demoStudio} from '../src/studio';
import {chooseSelectValue} from './select-helpers';

test('the low battery threshold follows its switch and persists across reloads',async({page})=>{
 await page.goto('/?demo=1&device=freeclip');
 await page.locator('#settings').click();
 const toggle=page.locator('#notification-pref-low');
 const picker=page.locator('#low-threshold-trigger');
 await expect(picker).toContainText('20%');
 await chooseSelectValue(page,'low-threshold','15');
 await expect(toggle).toHaveAccessibleDescription(/15%/);
 await toggle.uncheck();
 await expect(picker).toBeDisabled();
 await page.reload();
 await page.locator('#settings').click();
 await expect(toggle).not.toBeChecked();
 await expect(picker).toBeDisabled();
 await expect(picker).toContainText('15%');
 await toggle.check();
 await expect(picker).toBeEnabled();
 await expect(toggle).toHaveAccessibleDescription(/15%/);
});

for(const kind of ['studio','buds7'] as const){
 test(kind+': full device probes use the configured threshold and notify once',async({page})=>{
  const snapshot=kind==='studio'?demoStudio():demoSupported(kind);
  await page.addInitScript(({kind,snapshot})=>{
   localStorage.setItem('preferences',JSON.stringify({low:true,connected:false,lowThreshold:25}));
   const w=window as any;
   w.notices=[];
   w.__TAURI_INTERNALS__={transformCallback:()=>1,invoke:async(cmd:string,args:any)=>{
    if(cmd==='preview_mode')return false;
    if(cmd==='list_devices')return [{id:'sample',kind,name:kind==='studio'?'HUAWEI FreeBuds Studio':'HUAWEI FreeBuds 7',connected:true}];
    if(cmd==='device_events')return {cursor:0,events:[]};
    if(cmd==='probe_studio'||cmd==='probe_supported')return {...snapshot,reading:{...snapshot.reading,battery:[25,null,null,null],sampled:Date.now()}};
    if(cmd==='notify')w.notices.push(args.notice);
    if(cmd==='update_notification')return [];
    return 1;
   }};
  },{kind,snapshot});
  await page.goto('/');
  await expect.poll(()=>page.evaluate(()=>(window as any).notices)).toEqual([expect.objectContaining({
   kind:'low',device_id:'sample',battery:[25,null,null,null],
  })]);
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await expect(page.locator('.summary-card')).toContainText('25%');
  expect(await page.evaluate(()=>(window as any).notices)).toHaveLength(1);
 });
}
