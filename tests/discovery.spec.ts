import {test,expect,type Page} from '@playwright/test';
test.beforeEach(async({page})=>{await page.clock.install()});

async function setup(page:Page,empty=false){
 await page.addInitScript((empty)=>{
  const w=window as any;let callback=0;const callbacks=new Map<number,Function>(),listeners=new Map<string,number>();
  const devices=empty?[]:[{id:'test-studio',name:'HUAWEI FreeBuds Studio',kind:'studio',connected:true}];
  w.failScan=empty;w.failRead=false;w.calls=[];w.holdScan=false;
  w.emitDevices=(failed:boolean)=>callbacks.get(listeners.get('devices')!)?.({payload:failed?{Err:'检测失败（259）'}:{Ok:devices}});
  w.__TAURI_INTERNALS__={transformCallback:(fn:Function)=>{callbacks.set(++callback,fn);return callback},invoke:async(cmd:string,args:any)=>{
   w.calls.push(cmd);
   if(cmd==='preview_mode')return false;
   if(cmd==='plugin:event|listen'){listeners.set(args.event,args.handler);return 1}
   if(cmd==='device_events')return {events:[],cursor:0};
   if(cmd==='list_devices'){if(w.holdScan)await new Promise(resolve=>{w.releaseScan=resolve});if(w.failScan)throw Error('检测失败（259）');return devices}
   if(cmd==='probe_studio'){
    if(w.failRead)throw Error('耳机读取失败');
    return {reading:{model:'BTFM0001',firmware:'test',battery:[72,null,null,null],eq:null,presets:[],sampled:Date.now()},anc:null,auto_pause:null,dual_enabled:null,peers:[],errors:[]};
   }
   if(cmd==='update_notification')return [];return 1;
  }};
 },empty);
 await page.goto('/');
}

test('automatic successful enumeration clears adapter errors without manual controls',async({page})=>{
 await setup(page,true);await expect(page.locator('#scan-error')).toContainText('259');await expect(page.locator('#retry-scan,#scan,#scan-empty')).toHaveCount(0);
 await page.evaluate(()=>(window as any).emitDevices(false));await expect(page.locator('#scan-error')).toHaveCount(0);await expect(page.getByText('等待你的音频设备')).toBeVisible();
});
test('enumeration failures preserve existing products and do not trigger reads',async({page})=>{
 await setup(page);await expect(page.locator('.batteries strong').first()).toHaveText('72%');
 const reads=await page.evaluate(()=>(window as any).calls.filter((x:string)=>x==='probe_studio').length);
 await page.evaluate(()=>(window as any).emitDevices(true));await expect(page.locator('#scan-error')).toContainText('259');await expect(page.locator('[data-device="test-studio"]')).toBeVisible();
 expect(await page.evaluate(()=>(window as any).calls.filter((x:string)=>x==='probe_studio').length)).toBe(reads);
 await page.evaluate(()=>(window as any).emitDevices(false));await expect(page.locator('#scan-error')).toHaveCount(0);
});
test('periodic discovery recovery preserves unrelated device operation error',async({page})=>{
 await setup(page);await expect(page.locator('.batteries strong').first()).toHaveText('72%');
 await page.evaluate(()=>(window as any).failRead=true);await page.clock.fastForward(60001);await expect(page.locator('#device-error')).toContainText('耳机读取失败');
 await page.evaluate(()=>(window as any).emitDevices(true));await expect(page.locator('#scan-error')).toBeVisible();await page.evaluate(()=>(window as any).emitDevices(false));await expect(page.locator('#scan-error')).toHaveCount(0);await expect(page.locator('#device-error')).toContainText('耳机读取失败');
});
