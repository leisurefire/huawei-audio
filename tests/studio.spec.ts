import {chooseSelectValue} from './select-helpers';
import {test,expect} from '@playwright/test';
test.beforeEach(async({page})=>{await page.clock.install()});
test('native Studio controls apply once without confirmation and recover from failed readback',async({page})=>{
 await page.addInitScript(()=>{
  const w=window as any;
  let callbackId=0;const callbacks=new Map<number,Function>(),listeners=new Map<string,number>();
  const reading={model:'BTFM0001',firmware:'test',battery:[72,null,null,null],eq:1,presets:[1,2,3],sampled:Date.now()};
  let snapshot={reading,anc:{mode:1,level:0},auto_pause:1,dual_enabled:1,peers:[{address:'001122334455',name:'test phone',state:0,preferred:0,auto_connect:1}],peers_error:null,errors:[]};
  w.studioWrites=[];w.failWrite=false;w.confirmCalls=0;w.probeCount=0;
  window.confirm=()=>{w.confirmCalls++;return false};
  w.emitBattery=()=>callbacks.get(listeners.get('reading')!)?.({payload:{id:'studio-test',result:{Ok:{...reading,battery:[81,null,null,null],eq:null,presets:[],sampled:Date.now()}}}});
  w.__TAURI_INTERNALS__={transformCallback:(f:Function)=>{callbacks.set(++callbackId,f);return callbackId},invoke:async(command:string,args:any)=>{
   if(command==='plugin:event|listen'){listeners.set(args.event,args.handler);return 1}
   if(command==='preview_mode')return false;
   if(command==='list_devices')return [{id:'studio-test',name:'HUAWEI FreeBuds Studio',kind:'studio',connected:true}];
   if(command==='read_device')return reading;
   if(command==='probe_studio'){w.probeCount++;return structuredClone(snapshot);}
   if(command==='read_studio_setting')throw Error('测试：只读同步仍超时');
   if(command==='set_studio'){
    if(args.key==='eq')w.emitBattery();
    w.studioWrites.push(args);await new Promise(r=>setTimeout(r,80));
    if(w.failWrite)throw Error('设备回读不匹配，未确认成功；不自动回滚或重发');
    if(args.key==='mode')snapshot.anc={mode:args.value,level:args.value===2?2:0};
    if(args.key==='level')snapshot.anc.level=args.value;
    if(args.key==='auto_pause')snapshot.auto_pause=args.value;
    if(args.key==='eq')snapshot.reading.eq=args.value;
    if(args.key==='dual_enabled')snapshot.dual_enabled=args.value;
    return {key:args.key,value:args.value,anc:['mode','level'].includes(args.key)?structuredClone(snapshot.anc):null};
   }
   if(command==='update_notification')return [];
   return 1;
  }};
 });
 await page.goto('/');await expect(page.locator('#studio-mode-2')).toBeEnabled();expect(await page.evaluate(()=>(window as any).probeCount)).toBe(1);await page.evaluate(()=>{for(let i=0;i<5;i++)window.dispatchEvent(new StorageEvent('storage'))});expect(await page.evaluate(()=>(window as any).probeCount)).toBe(1);
 await page.locator('#studio-mode-2').focus();await page.locator('#studio-mode-2').click();
 await expect(page.locator('#studio-mode-2')).toBeEnabled();await expect(page.locator('#studio-mode-2')).toHaveAttribute('aria-pressed','true');await expect(page.locator('#studio-mode-2')).toBeFocused();
 await chooseSelectValue(page,'studio-level','1');await expect(page.locator('#studio-level')).toBeEnabled();await expect(page.locator('#studio-level')).toHaveValue('1');
 await page.locator('#studio-auto_pause').uncheck();await expect(page.locator('#studio-auto_pause')).toBeEnabled();await expect(page.locator('#studio-auto_pause')).not.toBeChecked();
 expect(await page.evaluate(()=>(window as any).confirmCalls)).toBe(0);
 expect(await page.evaluate(()=>(window as any).studioWrites)).toMatchObject([
  {key:'mode',value:2,expected:1,expectedMode:1},{key:'level',value:1,expected:2,expectedMode:2},{key:'auto_pause',value:0,expected:1,expectedMode:2}
 ]);
 await page.locator('#studio-auto_pause').uncheck();
 expect(await page.evaluate(()=>(window as any).studioWrites.length)).toBe(3);
 expect(await page.evaluate(()=>(window as any).probeCount)).toBe(1);
 await expect(page.locator('.batteries')).toContainText('72');await expect(page.getByText('test phone',{exact:true})).toBeVisible();
 await page.evaluate(()=>{(window as any).failWrite=true});await page.locator('#studio-mode-1').click();
 await expect(page.locator('#studio-setting-error')).toContainText('稍后自动更新');await expect(page.locator('#studio-mode-2')).toBeDisabled();
 await expect(page.locator('#studio-eq')).toBeEnabled();await expect(page.locator('#studio-auto_pause')).not.toBeChecked();await expect(page.locator('#studio-dual_enabled')).toBeEnabled();
 await expect(page.locator('.batteries')).toContainText('72');await expect(page.getByText('test phone',{exact:true})).toBeVisible();
 expect(await page.evaluate(()=>(window as any).studioWrites.length)).toBe(4);
 await page.clock.fastForward(60001);await expect(page.locator('#studio-mode-2')).toHaveAttribute('aria-pressed','true');await expect(page.locator('#studio-mode-2')).toBeEnabled();
 expect(await page.evaluate(()=>(window as any).studioWrites.length)).toBe(4);
 await page.evaluate(()=>{(window as any).failWrite=false});
 await chooseSelectValue(page,'studio-eq','2');await expect(page.locator('#studio-eq')).toBeEnabled();await expect(page.locator('#studio-eq')).toHaveValue('2');
 await expect(page.locator('.batteries')).toContainText('81');
 await page.locator('#studio-dual_enabled').uncheck();await expect(page.locator('#studio-dual_enabled')).toBeEnabled();await expect(page.locator('#studio-dual_enabled')).not.toBeChecked();
 expect((await page.evaluate(()=>(window as any).studioWrites)).slice(-2)).toMatchObject([{key:'eq',expected:1,value:2},{key:'dual_enabled',expected:1,value:0}]);
 expect(await page.evaluate(()=>(window as any).confirmCalls)).toBe(0);
 expect(await page.evaluate(()=>(window as any).probeCount)).toBe(2);
 await expect(page.locator('#studio-mode-2')).toHaveAttribute('aria-pressed','true');await expect(page.locator('#studio-auto_pause')).not.toBeChecked();
 await expect(page.locator('.batteries')).toContainText('81');
});
test('Studio uses independent battery, EQ presets and multipoint controls',async({page})=>{
 await page.goto('/?demo=1&device=freeclip');await page.getByRole('button',{name:'FreeBuds Studio',exact:false}).click();await expect(page.locator('#studio-mode-2')).toBeDisabled();
 await page.getByRole('button',{name:'模拟连接 / 断开'}).click();await page.getByRole('button',{name:'关闭通知'}).click();await page.clock.fastForward(60001);
 await expect(page.locator('.batteries > div')).toHaveCount(1);await expect(page.locator('#eq-select')).toHaveCount(0);await expect(page.locator('#studio-eq')).toBeEnabled();await expect(page.locator('#studio-eq option')).toHaveCount(3);await expect(page.locator('[data-feature]')).toHaveCount(0);
 await page.locator('#studio-mode-2').click();await expect(page.locator('#studio-level option')).toHaveCount(2);await chooseSelectValue(page,'studio-level','1');await expect(page.locator('#studio-level')).toHaveValue('1');
 await expect(page.getByRole('button',{name:'观察 8 秒'})).toHaveCount(0);await page.screenshot({path:'evidence/studio-demo.png',fullPage:true});
});

test('initial capability failure is not retried by rendering; manual refresh and reconnect read again',async({page})=>{
 await page.addInitScript(()=>{
  const w=window as any;let next=0;const callbacks=new Map<number,Function>();const listeners=new Map<string,number>();
  w.connected=true;w.failProbe=true;w.probes=0;
  const devices=()=>[{id:'studio',name:'HUAWEI FreeBuds Studio',kind:'studio',connected:w.connected}];
  w.emitDevices=()=>callbacks.get(listeners.get('devices')!)?.({payload:{Ok:devices()}});
  w.__TAURI_INTERNALS__={transformCallback:(f:Function)=>{callbacks.set(++next,f);return next},invoke:async(cmd:string,args:any)=>{
   if(cmd==='preview_mode')return false;if(cmd==='list_devices')return devices();
   if(cmd==='plugin:event|listen'){listeners.set(args.event,args.handler);return 1}
   if(cmd==='probe_studio'){w.probes++;if(w.failProbe)throw Error('测试：首次读取失败');return {reading:{model:'BTFM0001',firmware:'test',battery:[75,null,null,null],eq:1,presets:[1,2,3],sampled:Date.now()},anc:{mode:1,level:3},auto_pause:1,errors:[]}}
   if(cmd==='update_notification')return [];return 1;
  }};
 });
 await page.goto('/');await expect(page.getByRole('alert')).toContainText('首次读取失败');
 await page.evaluate(()=>{for(let i=0;i<5;i++)window.dispatchEvent(new StorageEvent('storage'));(window as any).emitDevices()});
 expect(await page.evaluate(()=>(window as any).probes)).toBe(1);
 await page.evaluate(()=>{(window as any).failProbe=false});await page.clock.fastForward(60001);await expect(page.locator('#studio-mode-2')).toBeEnabled();
 expect(await page.evaluate(()=>(window as any).probes)).toBe(2);
 await page.evaluate(()=>{const w=window as any;w.connected=false;w.emitDevices()});await expect(page.locator('#studio-mode-2')).toBeDisabled();
 await page.evaluate(()=>{const w=window as any;w.connected=true;w.emitDevices()});await expect(page.locator('#studio-mode-2')).toBeEnabled();
 expect(await page.evaluate(()=>(window as any).probes)).toBe(3);
});
