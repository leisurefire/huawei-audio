import {chooseSelectValue} from './select-helpers';
import {test,expect} from '@playwright/test';
import {deviceProfiles,batterySlots,isExtended} from '../src/catalog';
import {demoSupported} from '../src/supported';
test.beforeEach(async({page})=>{await page.clock.install()});

test('every extended model has a discoverable explicit demo without legacy controls',async({page})=>{
 test.setTimeout(120000);await page.setViewportSize({width:740,height:680});
 for(const p of deviceProfiles.filter(p=>isExtended(p.kind))){
  await page.goto('/?demo=1&device='+p.kind);await expect(page.locator('.device-summary h2')).toHaveText(p.names[0]);await expect(page.locator('#supported-probe')).toHaveCount(0);
  await expect(page.locator('#probe,#studio-probe,#eq-select')).toHaveCount(0);await expect(page.locator('.batteries>div')).toHaveCount(batterySlots(p.kind).length);
  const snapshot=demoSupported(p.kind);
  if(!snapshot.identity_verified){
   await expect(page.locator('#supported-overview')).toContainText('只读');
   await expect(page.locator('.supported-group :is(input,select):enabled')).toHaveCount(0);
  }else if(snapshot.states.length||snapshot.controls.length){
   await expect(page.locator('#supported-overview')).toHaveCount(0);
  }
  await expect(page.locator('#device-catalog')).toBeHidden();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(740);
 }
});
test('empty page exposes a collapsed compatibility catalog',async({page})=>{
 await page.goto('/');await expect(page.locator('#catalog-toggle')).toHaveCount(0);await page.locator('#about').click();await expect(page.locator('#device-catalog')).toBeVisible();await expect(page.locator('#device-catalog')).toContainText('FreeBuds 7');await expect(page.locator('#device-catalog')).toContainText('Eyewear（EVI-CG010）');await expect(page.locator('#device-catalog')).toContainText('HONOR Earbuds 2 SE');await page.locator('#catalog-toggle').click();await expect(page.locator('#device-catalog')).toBeHidden();await expect(page.locator('#catalog-toggle')).toBeFocused();
});
test('device selector stays on the device page and the center has no manual refresh',async({page})=>{
 for(const panel of [false,true]){await page.setViewportSize({width:panel?420:740,height:650});await page.goto('/?demo=1&device=buds7i'+(panel?'&panel=1':''));await expect(page.locator('#scan')).toHaveCount(0);await expect(page.locator('[data-device]')).toHaveCount(panel?0:deviceProfiles.length);expect(await page.locator('html').evaluate(e=>e.scrollWidth)).toBeLessThanOrEqual(panel?420:740)}
});

test('extended native entry automatically reads capabilities; write uncertainty invalidates affected group',async({page})=>{
 await page.addInitScript(s=>{
  const w=window as any;w.calls=[];w.failWrite=false;w.reads=0;
  w.__TAURI_INTERNALS__={metadata:{currentWindow:{label:'main'},currentWebview:{label:'main'}},transformCallback:()=>1,unregisterCallback:()=>{},invoke:async(cmd:string,args:any)=>{
   w.calls.push({cmd,args});if(cmd==='preview_mode')return false;if(cmd==='list_devices')return [{id:'fixture',name:'HUAWEI FreeBuds 7',kind:'buds7',connected:true}];
   if(cmd==='read_device')return {...structuredClone(s.reading),battery:++w.reads===1?[82,82,79,65]:[60,60,60,60],eq:null,presets:[],sampled:Date.now()};if(cmd==='probe_supported')return {...structuredClone(s),reading:{...s.reading,battery:++w.reads===1?[82,82,79,65]:[60,60,60,60]}};
   if(cmd==='set_supported'){if(w.failWrite)throw '写入后回读失败，结果未知';return {state:{key:'eq',fields:{2:[args.value],3:[5,9]},error:null},controls:[{key:'eq',value:args.value,options:[5,9]}],sampled:Date.now()};}
   if(cmd==='update_notification')throw '模拟：通知更新失败';if(cmd==='set_native_theme')return false;return 1;
  }};
 },demoSupported('buds7'));
 await page.goto('/');await expect(page.locator('.info-rows')).toContainText('演示固件');
 let calls=await page.evaluate(()=>(window as any).calls);expect(calls.filter((c:any)=>c.cmd==='probe_supported')).toHaveLength(1);expect(calls.some((c:any)=>['probe_features','probe_studio'].includes(c.cmd))).toBe(false);
 await expect(page.locator('#supported-eq')).toHaveValue('5');await page.clock.fastForward(60001);await expect(page.locator('.batteries>div').first().locator('strong')).toHaveText('60%');await page.locator('#supported-eq-trigger').focus();await page.keyboard.press('Enter');await page.keyboard.press('ArrowDown');await page.keyboard.press('Enter');await expect(page.locator('#supported-eq')).toHaveValue('9');await expect(page.locator('#supported-eq-trigger')).toBeFocused();await expect(page.locator('.batteries>div').first().locator('strong')).toHaveText('60%');
 calls=await page.evaluate(()=>(window as any).calls);const write=calls.find((c:any)=>c.cmd==='set_supported');expect(write.args).toMatchObject({id:'fixture',key:'eq',value:9,expected:5});expect(calls.some((c:any)=>['set_eq','set_feature','set_studio','probe_features','probe_studio'].includes(c.cmd))).toBe(false);
 await page.evaluate(()=>(window as any).failWrite=true);await chooseSelectValue(page,'supported-eq','5');await expect(page.locator('#device-error')).toContainText('结果未知');await expect(page.locator('#supported-eq')).toHaveCount(0);await expect(page.locator('#supported-double_left')).toBeEnabled();await expect(page.locator('.batteries>div').first().locator('strong')).toHaveText('60%');
 await page.clock.fastForward(60001);await expect(page.locator('#supported-eq')).toBeEnabled();await expect(page.locator('#supported-eq')).toHaveValue('5');
});
test('notification battery slots use the notified device rather than the selected device',async({page})=>{
 await page.addInitScript(()=>{
  const w=window as any;w.callbacks={};w.listeners={};let serial=0;
  w.__TAURI_INTERNALS__={metadata:{currentWindow:{label:'notice'},currentWebview:{label:'notice'}},transformCallback:(fn:any)=>{w.callbacks[++serial]=fn;return serial},unregisterCallback:()=>{},invoke:async(cmd:string,args:any)=>{if(cmd==='preview_mode')return false;if(cmd==='plugin:event|listen'){w.listeners[args.event]=args.handler;return 1}if(cmd==='set_native_theme')return false;return 1}};
  w.emit=(event:string,payload:any)=>w.callbacks[w.listeners[event]]({event,id:1,payload});
 });
 await page.goto('/?notice=1');await expect.poll(()=>page.evaluate(()=>!!(window as any).listeners.notice)).toBe(true);
 await page.evaluate(()=>{const w=window as any;w.emit('devices',{Ok:[{id:'clip',name:'HUAWEI FreeClip',kind:'freeclip',connected:true},{id:'glasses',name:'HUAWEI Eyewear 2',kind:'eyewear2',connected:true}]});w.emit('notice',{kind:'connected',title:'已连接',detail:'HUAWEI Eyewear 2',device_id:'glasses',device_kind:'eyewear2'});});
 await expect(page.locator('.batteries>div')).toHaveCount(3);await expect(page.locator('.batteries')).toContainText('左镜腿');await expect(page.locator('.batteries')).not.toContainText('充电盒');await expect(page.locator('.product')).toHaveAttribute('aria-label',/Eyewear 2/);
});
test('extended peers are read only and compact glasses never show case or legacy settings',async({page})=>{
 await page.goto('/?demo=1&device=buds7i');await page.locator('#peer-card-001122334455').click();await expect(page.getByRole('dialog')).toContainText('在系统蓝牙设置中管理此设备的连接');await expect(page.locator('[data-peer],[data-studio-peer],#peer-delete')).toHaveCount(0);await page.keyboard.press('Escape');await expect(page.locator('#peer-card-001122334455')).toBeFocused();
 await page.emulateMedia({colorScheme:'dark'});await page.setViewportSize({width:420,height:650});await page.addInitScript(()=>localStorage.setItem('preferences',JSON.stringify({theme:'dark'})));await page.goto('/?demo=1&panel=1&device=eyewear2');await expect(page.locator('.batteries')).toContainText('左镜腿');await expect(page.locator('.batteries')).not.toContainText('充电盒');await expect(page.locator('#supported-swipe')).toHaveCount(0);await expect(page.locator('#supported-double_left')).toBeEnabled();expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(420);await expect(page.locator('html')).toHaveAttribute('data-theme','system');
});
