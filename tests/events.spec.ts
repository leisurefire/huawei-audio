import {test,expect} from '@playwright/test';
test.beforeEach(async({page})=>{await page.clock.install()});
import {demoFeatures} from '../src/features';

test('FreeClip events merge charging and wear, coalesce peer reads, reject stale connections; swipe fails closed',async({page})=>{
 await page.addInitScript(f=>{
  const w=window as any;let callback=0;const callbacks=new Map<number,Function>(),listeners=new Map<string,number>();
  w.connected=true;w.events=[];w.sequence=0;w.peerReads=0;w.writes=[];w.failSwipe=false;w.unknownSwipe=false;
  const devices=()=>[{id:'clip-fixture',name:'HUAWEI FreeClip',kind:'freeclip',connected:w.connected}];
  w.emitDevices=()=>callbacks.get(listeners.get('devices')!)?.({payload:{Ok:devices()}});
  w.publish=(patch:any)=>{w.events.push({sequence:++w.sequence,id:'clip-fixture',model:'BTFT0017',sampled:Date.now(),battery:null,charging:null,anc:null,in_ear:null,peers_changed:false,...patch});callbacks.get(listeners.get('device-events-ready')!)?.({payload:null})};
  w.__TAURI_INTERNALS__={transformCallback:(fn:Function)=>{callbacks.set(++callback,fn);return callback},unregisterCallback:()=>{},invoke:async(cmd:string,args:any)=>{
   if(cmd==='preview_mode')return false;
   if(cmd==='plugin:event|listen'){listeners.set(args.event,args.handler);return 1}
   if(cmd==='list_devices')return devices();
   if(cmd==='device_events')return {cursor:w.sequence,events:args.after===null?[]:w.events.filter((e:any)=>e.sequence>args.after)};
   if(cmd==='read_device')return {model:'BTFT0017',firmware:'fixture',battery:[80,80,79,60],charging:null,eq:9,presets:[1,9],sampled:Date.now()};
   if(cmd==='probe_features'){const result=structuredClone(f);if(w.unknownSwipe){const s=result.settings.find((s:any)=>s.key==='swipe')!;s.value=null;s.options=[];s.error='左右状态不一致'}return result}
   if(cmd==='refresh_freeclip_connections'){w.peerReads++;return [{address:'001122334455',name:'event phone',state:1,preferred:0,auto_connect:1}]}
   if(cmd==='set_feature'){w.writes.push(args);if(w.failSwipe)throw Error('滑动回读不一致，结果未知');return {...f.settings.find((s:any)=>s.key===args.key),value:args.value}}
   if(cmd==='update_notification')return [];
   return 1;
  }};
 },demoFeatures());
 await page.goto('/');await expect(page.locator('#feature-swipe')).toBeEnabled();await expect(page.locator('.charging-status')).toHaveText('充电状态未知');
 await page.locator('#feature-swipe').focus();
 await page.evaluate(()=>{const w=window as any;w.publish({battery:[76,null,null,null],charging:true,in_ear:1});w.publish({peers_changed:true});w.publish({peers_changed:true})});
 await expect(page.locator('.charging-status')).toHaveText('正在充电');await expect(page.locator('.batteries')).toContainText('76');await expect(page.locator('.batteries')).toContainText('79');await expect(page.locator('.wear-status')).toContainText('已佩戴');
 await expect(page.getByText('event phone',{exact:true})).toBeVisible();expect(await page.evaluate(()=>(window as any).peerReads)).toBe(1);await expect(page.locator('#feature-swipe')).toBeFocused();
 expect(await page.evaluate(()=>(window as any).writes)).toEqual([]);
 await page.locator('#feature-swipe').uncheck();await expect(page.locator('#feature-swipe')).not.toBeChecked();
 await page.evaluate(()=>{(window as any).failSwipe=true});await page.locator('#feature-swipe').click();await expect(page.locator('#feature-swipe')).toBeDisabled();await expect(page.getByRole('alert')).toContainText('结果未知');
 expect(await page.evaluate(()=>(window as any).writes.length)).toBe(2);
 await page.evaluate(()=>{(window as any).unknownSwipe=true});await page.clock.fastForward(60001);await expect(page.locator('#feature-swipe')).toBeDisabled();
 // The minute snapshot already includes peers. No separate peer read is due.
 expect(await page.evaluate(()=>(window as any).peerReads)).toBe(1);
 const readsBeforeDisconnect=await page.evaluate(()=>(window as any).peerReads);
 await page.evaluate(()=>{const w=window as any;w.connected=false;w.emitDevices();w.publish({battery:[12,12,12,12],charging:false,in_ear:0,peers_changed:true})});
 await expect(page.locator('.charging-status')).toHaveText('充电状态未知');await expect(page.locator('.wear-status')).toHaveText('佩戴状态待更新');
 await page.clock.runFor(31000);expect(await page.evaluate(()=>(window as any).peerReads)).toBe(readsBeforeDisconnect);await expect(page.locator('.batteries')).not.toContainText('12%');
 await page.evaluate(()=>{const w=window as any;w.connected=true;w.emitDevices();w.publish({sampled:Date.now()-10000,battery:[12,12,12,12],charging:true,in_ear:1})});
 await expect(page.locator('.batteries')).toContainText('80');await page.waitForTimeout(1200);await expect(page.locator('.charging-status')).toHaveText('充电状态未知');
});

test('Studio valid mode events update controls, preserve focused input, and never cause writes',async({page})=>{
 await page.addInitScript(()=>{
  const w=window as any;w.events=[];w.sequence=0;w.writes=[];w.peerReads=0;
  let nextCallback=0;const callbacks=new Map<number,Function>(),listeners=new Map<string,number>();
  w.emitPeers=(sampled:number,name:string)=>callbacks.get(listeners.get('peer_snapshot')!)?.({payload:{id:'studio-fixture',sampled,connections:{dual_enabled:1,peers:[{address:'001122334455',name,state:1,preferred:0,auto_connect:1}],peers_error:null,peers_complete:true}}});
  w.publish=(patch:any)=>{w.events.push({sequence:++w.sequence,id:'studio-fixture',model:'BTFM0001',sampled:Date.now(),battery:null,charging:null,anc:null,in_ear:null,peers_changed:false,...patch});callbacks.get(listeners.get('device-events-ready')!)?.({payload:null})};
  const reading=()=>({model:'BTFM0001',firmware:'fixture',battery:[72,null,null,null],charging:false,eq:1,presets:[1,2,3],sampled:Date.now()});
  w.__TAURI_INTERNALS__={transformCallback:(fn:Function)=>{callbacks.set(++nextCallback,fn);return nextCallback},unregisterCallback:()=>{},invoke:async(cmd:string,args:any)=>{
   if(cmd==='plugin:event|listen'){listeners.set(args.event,args.handler);return 1}
   if(cmd==='preview_mode')return false;
   if(cmd==='list_devices')return [{id:'studio-fixture',name:'HUAWEI FreeBuds Studio',kind:'studio',connected:true}];
   if(cmd==='device_events')return {cursor:w.sequence,events:args.after===null?[]:w.events.filter((e:any)=>e.sequence>args.after)};
   if(cmd==='probe_studio')return {reading:reading(),anc:{mode:1,level:0},anc_sampled:Date.now(),auto_pause:1,dual_enabled:1,peers:[],peers_error:null,errors:[]};
   if(cmd==='refresh_studio_connections'){w.peerReads++;return {dual_enabled:1,peers:[],peers_error:null,peers_complete:true}}
   if(cmd.startsWith('set_')&&!['set_native_theme','set_display_language'].includes(cmd))w.writes.push({cmd,args});
   if(cmd==='update_notification')return [];
   return 1;
  }};
 });
 await page.goto('/');await expect(page.locator('#studio-mode-1')).toHaveAttribute('aria-pressed','true');await expect(page.locator('.charging-status')).toHaveText('未在充电');
 const eq=page.getByRole('combobox',{name:'音效',exact:true});await eq.focus();await expect(eq).toBeFocused();await page.evaluate(()=>{const w=window as any;w.publish({anc:{mode:2,level:1},battery:[68,null,null,null],charging:true});w.publish({peers_changed:true});w.publish({peers_changed:true})});
 await expect(page.locator('#studio-mode-2')).toHaveAttribute('aria-pressed','true');await expect(page.locator('#studio-level')).toHaveValue('1');await expect(page.locator('.charging-status')).toHaveText('正在充电');await expect(page.locator('.batteries')).toContainText('68');await expect(eq).toBeFocused();
 expect(await page.evaluate(()=>(window as any).peerReads)).toBe(1);
 await page.evaluate(()=>{const w=window as any;w.publish({anc:{mode:2,level:3}});w.publish({sampled:Date.now()-10000,anc:{mode:1,level:0}});w.publish({model:'BTFT0017',anc:{mode:1,level:0}})});
 await page.waitForTimeout(1200);await expect(page.locator('#studio-mode-2')).toHaveAttribute('aria-pressed','true');await expect(page.locator('#studio-level')).toHaveValue('1');expect(await page.evaluate(()=>(window as any).writes)).toEqual([]);
 await page.evaluate(()=>(window as any).emitPeers(Date.now(),'跨窗口手机'));await expect(page.getByText('跨窗口手机',{exact:true})).toBeVisible();
 await page.evaluate(()=>(window as any).emitPeers(Date.now()-10000,'过期手机'));await expect(page.getByText('跨窗口手机',{exact:true})).toBeVisible();await expect(page.getByText('过期手机',{exact:true})).toHaveCount(0);
});
