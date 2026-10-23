import {test,expect,type Page} from '@playwright/test';
async function setup(page:Page){
 await page.clock.install();await page.addInitScript(()=>{
  const w=window as any;let serial=0;const callbacks=new Map<number,Function>(),listeners=new Map<string,number>();
  w.calls=[];w.pending=[];w.rows=[{id:'test-studio',name:'HUAWEI FreeBuds Studio',kind:'studio',connected:true}];
  localStorage.setItem('preferences',JSON.stringify({connected:true,disconnected:false,low:false}));
  w.emit=()=>callbacks.get(listeners.get('devices')!)?.({payload:{Ok:structuredClone(w.rows)}});
  w.__TAURI_INTERNALS__={transformCallback:(f:Function)=>{callbacks.set(++serial,f);return serial},invoke:async(cmd:string,args:any)=>{
   w.calls.push({cmd,args});if(cmd==='preview_mode')return false;
   if(cmd==='plugin:event|listen'){listeners.set(args.event,args.handler);return 1}
   if(cmd==='list_devices')return structuredClone(w.rows);if(cmd==='device_events')return {events:[],cursor:0};
   if(cmd==='connection_battery')return await new Promise((resolve,reject)=>w.pending.push({resolve,reject}));
   if(cmd==='probe_studio')throw 'fixture: settings unavailable';if(cmd==='update_notification')return [];return 1;
  }};
 });await page.goto('/');await expect.poll(()=>page.evaluate(()=>(window as any).pending.length)).toBe(1);
}
const notices=(page:Page)=>page.evaluate(()=>(window as any).calls.filter((c:any)=>c.cmd==='notify'));
test('connection waits for shared battery before sending a single pictured notification',async({page})=>{
 await setup(page);expect(await notices(page)).toHaveLength(0);
 await page.evaluate(()=>{const w=window as any;w.pending[0].resolve({battery:[88,null,null,null],sampled:Date.now(),appearance:{model_id:'00003B',color_id:'02'}})});
 await expect.poll(async()=> (await notices(page)).length).toBe(1);
 const n=(await notices(page))[0].args.notice;expect(n.battery).toEqual([88,null,null,null]);expect(n.appearance.color_id).toBe('02');expect(n.device_kind).toBe('studio');
 await page.evaluate(()=>(window as any).emit());expect(await notices(page)).toHaveLength(1);
});
test('battery failure and timeout still notify once without fabricated percentage',async({page})=>{
 await setup(page);await page.evaluate(()=>(window as any).pending[0].reject('timeout'));
 await expect.poll(async()=> (await notices(page)).length).toBe(1);expect((await notices(page))[0].args.notice.battery).toEqual([]);
 await page.evaluate(()=>{const w=window as any;w.rows[0].connected=false;w.emit();w.rows[0].connected=true;w.emit()});
 await expect.poll(()=>page.evaluate(()=>(window as any).pending.length)).toBe(2);await page.clock.fastForward(12001);
 await expect.poll(async()=> (await notices(page)).length).toBe(2);expect((await notices(page))[1].args.notice.battery).toEqual([]);
 await page.evaluate(()=>(window as any).pending[1].resolve({battery:[90],sampled:Date.now()}));expect(await notices(page)).toHaveLength(2);
});
test('disconnect and rapid reconnect cancel old notification while accepting the new event',async({page})=>{
 await setup(page);await page.evaluate(()=>{const w=window as any;w.rows[0].connected=false;w.emit();w.rows[0].connected=true;w.emit()});
 await expect.poll(()=>page.evaluate(()=>(window as any).pending.length)).toBe(2);
 await page.evaluate(()=>{const w=window as any;w.pending[0].resolve({battery:[5],sampled:Date.now()});w.pending[1].resolve({battery:[80],sampled:Date.now()})});
 await expect.poll(async()=> (await notices(page)).length).toBe(1);expect((await notices(page))[0].args.notice.battery).toEqual([80]);
});
