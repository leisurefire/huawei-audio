import {chooseSelectValue} from './select-helpers';
import {test,expect,type Page} from '@playwright/test';
import {demoFeatures} from '../src/features';
import {demoStudio} from '../src/studio';
import {demoSupported} from '../src/supported';

async function expectCurrentRings(page:Page){
 const rings=page.locator('.star-ring');expect(await rings.count()).toBeGreaterThan(0);
 for(const ring of await rings.all()){
  await expect(ring).toBeVisible();
  await expect(ring.locator('.star-ring-sample')).toHaveCount(20);
  await expect(ring.locator('.star-ring-trail')).toHaveCount(1);
  const state=await ring.evaluate(e=>{
   const css=getComputedStyle(e),path=e.querySelector('.star-ring-trail')!,mask=path.getAttribute('mask')!.slice(5,-1);
   let ancestorAlpha=1;for(let p=e.parentElement;p;p=p.parentElement)ancestorAlpha*=Number(getComputedStyle(p).opacity);
   return {width:css.width,color:css.color,opacity:css.opacity,dark:matchMedia('(prefers-color-scheme:dark)').matches,primary:!!e.closest('button.primary'),ancestorAlpha,
    maskLocal:document.getElementById(mask)?.closest('svg')===path.closest('svg'),motion:getComputedStyle(path).animationName};
  });
  expect(['20px','36px','72px']).toContain(state.width);expect(state.maskLocal).toBe(true);expect(state.motion).not.toBe('none');
  expect(state.color).toBe(state.dark||state.primary?'rgb(255, 255, 255)':'rgb(102, 102, 102)');
  expect(Number(state.opacity)).toBe(state.primary?.9:state.dark?.6:.9);
  expect(state.ancestorAlpha).toBeGreaterThan(.95);
 }
}

// Hold native responses to observe the real pending UI without a Bluetooth device.
async function setup(page:Page,kind='freeclip',held:string[]=[],panel=false){
 await page.clock.install();
 if(panel)await page.setViewportSize({width:420,height:700});
 await page.addInitScript(({kind,held,features,studio,supported})=>{
  const w=window as any;let serial=0;const callbacks=new Map<number,Function>(),listeners=new Map<string,number>();
  w.holds=new Set(held);w.pending={};w.calls=[];
  const peers=[{address:'001122334455',name:'Test phone',state:0,preferred:0,auto_connect:1}];
  const reading={...studio.reading,model:kind==='studio'?'BTFM0001':'BTFT0017',eq:1,presets:[1,9]};
  const device={id:'fixture',name:'HUAWEI '+kind,kind,connected:true};
  w.disconnect=()=>{device.connected=false;callbacks.get(listeners.get('devices')!)?.({payload:{Ok:[device]}})};
  w.release=(cmd:string,fail=false)=>{w.holds.delete(cmd);w.pending[cmd](fail);delete w.pending[cmd]};
  w.__TAURI_INTERNALS__={transformCallback:(fn:Function)=>{callbacks.set(++serial,fn);return serial},invoke:async(cmd:string,args:any)=>{
   w.calls.push({cmd,args});
   if(w.holds.has(cmd))await new Promise<void>((resolve,reject)=>w.pending[cmd]=(fail:boolean)=>fail?reject('fixture failure'):resolve());
   if(cmd==='plugin:event|listen'){listeners.set(args.event,args.handler);return 1}
   if(cmd==='preview_mode')return false;
   if(cmd==='center_ready')return {visible:true,edge:'right',generation:1};
   if(cmd==='list_devices')return [device];
   if(cmd==='device_events')return {events:[],cursor:0};
   if(cmd==='read_device')return structuredClone(reading);
   if(cmd==='probe_features')return {...structuredClone(features),peers:structuredClone(peers)};
   if(cmd==='probe_studio')return {...structuredClone(studio),reading,peers:structuredClone(peers)};
   if(cmd==='probe_supported')return structuredClone(supported);
   if(cmd==='set_eq'){reading.eq=args.preset;return {eq:reading.eq,presets:reading.presets}}
   if(cmd==='manage_peer'||cmd==='manage_studio_peer'){
    if(args.action==='auto_off')peers[0].auto_connect=0;
    if(args.action==='preferred')peers[0].preferred=1;
    if(args.action==='unpair')peers.length=0;
    return cmd==='manage_peer'?structuredClone(peers):{peers:structuredClone(peers),complete:true,notice:null};
   }
   if(cmd==='refresh_studio_connections')return {peers:structuredClone(peers),peers_complete:true,peers_error:null};
   if(cmd==='refresh_freeclip_connections')return structuredClone(peers);
   if(cmd==='update_notification')return [];
   return 1;
  }};
 },{kind,held,features:demoFeatures(),studio:demoStudio(),supported:demoSupported('buds7')});
 await page.goto('/'+(panel?'?panel=1':''));
}

test('discovery and initial feature read show a ring only while a request is pending',async({page})=>{
 await setup(page,'freeclip',['list_devices','probe_features']);
 await expect(page.locator('.empty .star-ring--medium')).toBeVisible();
 await expectCurrentRings(page);
 await page.evaluate(()=>(window as any).release('list_devices'));
 await expect(page.getByRole('status').filter({hasText:'正在读取耳机设置'}).locator('.star-ring')).toBeVisible();
 await page.evaluate(()=>(window as any).release('probe_features',true));
 await expect(page.locator('#device-error')).toContainText('fixture failure');
 await expect(page.locator('.star-ring')).toHaveCount(0);
 await expect(page.getByText('尚未读取耳机设置',{exact:true})).toBeVisible();
});

test('extended initial read failure does not leave an endless loading message',async({page})=>{
 await setup(page,'buds7',['probe_supported']);
 await expect(page.locator('#supported-overview .loading-status .star-ring')).toBeVisible();
 await expectCurrentRings(page);
 await page.evaluate(()=>(window as any).release('probe_supported',true));
 await expect(page.locator('.star-ring')).toHaveCount(0);
 await expect(page.locator('#supported-overview')).toContainText('尚未读取设备功能');
});

for(const panel of [false,true])for(const fail of [false,true])test(`EQ loading at the active control: panel=${panel}, failure=${fail}`,async({page},testInfo)=>{
 await setup(page,'freeclip',[],panel);
 await expect(page.locator('.star-ring')).toHaveCount(0);
 // Compare layout height, independent of the native panel's entrance transform.
 const before=panel?await page.locator('[data-eq="9"]').evaluate(e=>(e as HTMLElement).offsetHeight):null;
 await page.evaluate(()=>(window as any).holds.add('set_eq'));
 if(panel)await page.locator('[data-eq="9"]').click();else await chooseSelectValue(page,'eq-select','9');
 const loading=page.locator(panel?'[data-eq="9"] .star-ring':'.setting-line:has(#eq-select) .setting-loading .star-ring');
 await expect(loading).toHaveCount(1);await expect(loading).toBeVisible();
 await page.locator('#app').evaluate(e=>e.getAnimations().forEach(a=>a.finish()));
 await expectCurrentRings(page);
 if(panel){await expect(page.locator('[data-eq="9"] .ui-icon')).toHaveCount(0);expect(await page.locator('[data-eq="9"]').evaluate(e=>(e as HTMLElement).offsetHeight)).toBe(before);}
 if(!fail)await page.locator(panel?'.quick-sound':'.card:has(#eq-select)').screenshot({path:testInfo.outputPath('eq-loading.png')});
 await page.evaluate(fail=>(window as any).release('set_eq',fail),fail);
 await expect(page.locator('.star-ring')).toHaveCount(0);
 if(fail)await expect(page.locator('#device-error')).toContainText('fixture failure');
 else if(!panel)await expect(page.locator('#eq-select')).toHaveValue('9');
});

for(const kind of ['freeclip','studio'])test(`${kind} peer toggles, unpair and background refresh share loading lifecycle`,async({page},testInfo)=>{
 await setup(page,kind);await page.locator('#peer-card-001122334455').click();
 const cmd=kind==='studio'?'manage_studio_peer':'manage_peer';
 for(const action of ['auto_off','preferred','unpair']){
  await page.evaluate(cmd=>(window as any).holds.add(cmd),cmd);
  if(action==='unpair')await page.locator('#peer-delete').click();
  await page.locator(`#peer-dialog [data-action="${action}"]`).click();
  await expect(page.locator('#peer-dialog .star-ring')).toHaveCount(1);
  await expect(page.locator('#peer-dialog [aria-busy=true]')).toBeDisabled();
  await page.locator('#peer-dialog').evaluate(e=>e.getAnimations().forEach(a=>a.finish()));
  await expectCurrentRings(page);
  if(action==='auto_off')await page.locator('#peer-dialog').screenshot({path:testInfo.outputPath('peer-loading.png')});
  await page.evaluate(cmd=>(window as any).release(cmd),cmd);
  await expect(page.locator('.star-ring')).toHaveCount(0);
 }
 await expect(page.locator('#peer-dialog')).toHaveCount(0);
 const refresh=kind==='studio'?'refresh_studio_connections':'refresh_freeclip_connections';
 await page.evaluate(cmd=>(window as any).holds.add(cmd),refresh);
 await page.clock.runFor(30001);
 await expect(page.locator('#device-connections .star-ring,#studio-connections .star-ring')).toHaveCount(1);
 await expectCurrentRings(page);
 await page.evaluate(cmd=>(window as any).release(cmd),refresh);
 await expect(page.locator('.star-ring')).toHaveCount(0);
});

test('a disconnected device stops displaying pending operation feedback',async({page})=>{
 await setup(page,'freeclip');await page.locator('#peer-card-001122334455').click();
 await page.evaluate(()=>(window as any).holds.add('manage_peer'));
 await page.locator('[data-action="auto_off"]').click();
 await expect(page.locator('#peer-dialog .star-ring')).toHaveCount(1);
 await page.evaluate(()=>(window as any).disconnect());
 await expect(page.locator('.star-ring')).toHaveCount(0);
 await page.evaluate(()=>(window as any).release('manage_peer',true));
 await expect(page.locator('.star-ring')).toHaveCount(0);
});

test('pending redraws retain animated masks and resolve every local SVG reference',async({page})=>{
 await setup(page,'freeclip');await page.locator('#peer-card-001122334455').click();
 await page.evaluate(()=>(window as any).holds.add('manage_peer'));
 await page.locator('[data-action="auto_off"]').click();
 const mask=await page.locator('#peer-dialog mask').elementHandle();
 const sample=await page.locator('#peer-dialog .star-ring-sample').first().elementHandle();
 await page.evaluate(()=>{for(let i=0;i<3;i++)window.dispatchEvent(new StorageEvent('storage'))});
 expect(await page.evaluate(old=>old===document.querySelector('#peer-dialog mask'),mask)).toBe(true);
 expect(await page.evaluate(old=>old===document.querySelector('#peer-dialog .star-ring-sample'),sample)).toBe(true);
 expect(await page.evaluate(()=>{
  const masks=[...document.querySelectorAll('mask')];
  return new Set(masks.map(m=>m.id)).size===masks.length&&[...document.querySelectorAll('.star-ring-trail')].every(path=>{
   const id=path.getAttribute('mask')!.slice(5,-1);
   return document.getElementById(id)?.closest('svg')===path.closest('svg');
  });
 })).toBe(true);
 await page.evaluate(()=>(window as any).release('manage_peer'));
 await expect(page.locator('.star-ring')).toHaveCount(0);
});
