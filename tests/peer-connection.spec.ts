import {test,expect,type Page} from '@playwright/test';
async function setup(page:Page,kind:string,mode:string){
 await page.clock.install();
 await page.addInitScript(({kind,mode})=>{
  const w=window as any;let serial=0;const callbacks=new Map<number,Function>(),listeners=new Map<string,number>();
  w.calls=[];w.phoneConnected=false;w.freshReads=0;
  const devices=()=>[{id:'fixture',name:kind==='studio'?'HUAWEI FreeBuds Studio':'HUAWEI FreeClip',kind,connected:true}];
  w.disconnect=()=>callbacks.get(listeners.get('devices')!)?.({payload:{Ok:devices().map(d=>({...d,connected:false}))}});
  const peers=()=>[{address:'001122334455',name:'Test phone',state:w.phoneConnected?1:0,preferred:0,auto_connect:1}];
  const reading={model:kind==='studio'?'BTFM0001':'BTFT0017',firmware:'fixture',appearance:null,battery:[72,72,72,80],eq:1,presets:[1,2,3],sampled:Date.now()};
  w.__TAURI_INTERNALS__={transformCallback:(fn:Function)=>{callbacks.set(++serial,fn);return serial},invoke:async(cmd:string,args:any)=>{
   w.calls.push({cmd,args});
   if(cmd==='plugin:event|listen'){listeners.set(args.event,args.handler);return 1}
   if(cmd==='preview_mode')return false;
   if(cmd==='list_devices')return devices();
   if(cmd==='device_events')return {events:[],cursor:0};
   if(cmd==='read_device'||cmd==='read_battery')return structuredClone(reading);
   if(cmd==='probe_studio')return {reading,anc:{mode:1,level:3},auto_pause:1,dual_enabled:1,peers:peers(),peers_error:null,errors:[]};
   if(cmd==='probe_features')return {settings:[],peers:peers(),peers_error:null};
   if(cmd==='manage_studio_peer'||cmd==='manage_peer')throw mode==='deferred'?'EARPAN_IO_DEFERRED':'设备列表回读未确认目标状态';
   if(cmd==='refresh_studio_connections'||cmd==='refresh_freeclip_connections'){
    if(args.fresh){w.freshReads++;if(mode==='delayed'&&w.freshReads===2)w.phoneConnected=true;if(mode==='transient'){if(w.freshReads===1)throw '临时通道失败';w.phoneConnected=true}}
    return cmd==='refresh_studio_connections'?{dual_enabled:1,dual_error:null,peers:peers(),peers_error:null,peers_complete:true,peers_notice:null}:peers();
   }
   if(cmd==='lookup_color')throw 'fixture';
   if(cmd==='update_notification')return [];return 1;
  }};
 },{kind,mode});
 await page.goto('/');await page.locator('#peer-card-001122334455').click();
 await page.locator(kind==='studio'?'#studio-peer-001122334455-connect':'#peer-001122334455-connect').click();
}
for(const kind of ['studio','freeclip']){
 for(const mode of ['delayed','transient'])test(`${kind}: ${mode} connection confirms inside open sheet without replay`,async({page})=>{
  await setup(page,kind,mode);
  await expect(page.getByRole('button',{name:'正在确认连接…'})).toBeDisabled();await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.locator('#peer-dialog .star-ring')).toHaveCount(1);
  await page.clock.runFor(4000);
  await expect(page.locator('.peer-sheet-status')).toContainText('已连接');await expect(page.getByRole('button',{name:'断开连接',exact:true})).toBeEnabled();
  await expect(page.locator('#peer-dialog .star-ring')).toHaveCount(0);
  await expect(page.getByRole('alert')).toHaveCount(0);
  expect(await page.evaluate(()=>(window as any).freshReads)).toBe(2);
  expect(await page.evaluate(()=>(window as any).calls.filter((c:any)=>c.cmd.startsWith('manage_')).length)).toBe(1);
 });
 test(`${kind}: bounded timeout followed by late success clears only the matching failure`,async({page})=>{
  await setup(page,kind,'timeout');await page.clock.runFor(10000);
  await expect(page.getByRole('alert')).toContainText('请检查目标设备的蓝牙开关');expect(await page.evaluate(()=>(window as any).freshReads)).toBe(3);
  await page.evaluate(()=>{(window as any).phoneConnected=true});await page.clock.runFor(21000);
  await expect(page.locator('.peer-sheet-status')).toContainText('已连接');await expect(page.getByRole('alert')).toHaveCount(0);
  expect(await page.evaluate(()=>(window as any).freshReads)).toBe(3);
  expect(await page.evaluate(()=>(window as any).calls.filter((c:any)=>c.cmd.startsWith('manage_')).length)).toBe(1);
 });
 test(`${kind}: disconnected headphone cancels pending reads`,async({page})=>{
  await setup(page,kind,'timeout');await page.evaluate(()=>(window as any).disconnect());await page.clock.runFor(10000);
  expect(await page.evaluate(()=>(window as any).freshReads)).toBe(0);await expect(page.getByRole('alert')).toHaveCount(0);
 });
 test(`${kind}: a deferred write does not start connection verification`,async({page})=>{
  await setup(page,kind,'deferred');await page.clock.runFor(10000);
  expect(await page.evaluate(()=>(window as any).freshReads)).toBe(0);await expect(page.getByRole('alert')).toContainText('设备忙，请稍后重试');
 });
}
