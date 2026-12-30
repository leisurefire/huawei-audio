import {test,expect,type Page} from '@playwright/test';
import {deviceProfiles} from '../src/catalog';
import {productArtwork} from '../src/appearance';

async function setup(page:Page,mode:'main'|'panel'|'preview'='main',muted=false){
 await page.addInitScript(({rows,mode,muted})=>{
  const w=window as any;let serial=0;const callbacks=new Map<number,Function>(),listeners=new Map<string,number>();
  w.notices=[];w.devices=rows.flatMap(p=>p.names.map((name:string)=>({id:name,name,kind:p.kind,connected:true})));
  localStorage.setItem('preferences',JSON.stringify({connected:!muted,disconnected:false,low:false}));
  w.emit=(payload:any)=>callbacks.get(listeners.get('devices')!)?.({payload});
  w.__TAURI_INTERNALS__={transformCallback:(fn:Function)=>{callbacks.set(++serial,fn);return serial},invoke:async(cmd:string,args:any)=>{
   if(cmd==='preview_mode')return mode==='preview';if(cmd==='center_ready')return {visible:true,edge:'bottom',generation:1};
   if(cmd==='plugin:event|listen'){listeners.set(args.event,args.handler);return 1}
   if(cmd==='list_devices')return structuredClone(w.devices);
   if(cmd==='device_events')return {events:[],cursor:0};
   if(cmd==='notify'){w.notices.push(structuredClone(args.notice));return 'submitted-to-windows'}
   if(cmd==='probe_studio'||cmd==='read_device'||cmd==='probe_supported'||cmd==='probe_features')throw '模拟设备不读取真实硬件';
   if(cmd==='update_notification')return [];return 1;
  }};
 },{rows:deviceProfiles,mode,muted});
 await page.goto(mode==='panel'?'/?panel=1':'/');
}

test('every matching connected catalog name notifies on startup and each reconnect, never on repeated scans or failures',async({page})=>{
 await setup(page);const count=deviceProfiles.reduce((n,p)=>n+p.names.length,0);
 await expect.poll(()=>page.evaluate(()=>(window as any).notices.length)).toBe(count);
 const first=await page.evaluate(()=>(window as any).notices);
 expect(new Set(first.map((n:any)=>n.device_name)).size).toBe(count);
 await page.evaluate(()=>{const w=window as any;w.emit({Ok:w.devices});w.emit({Err:'模拟枚举错误'})});
 await expect(page.locator('#scan-error')).toBeVisible();expect(await page.evaluate(()=>(window as any).notices.length)).toBe(count);
 await page.evaluate(()=>{const w=window as any;w.emit({Ok:w.devices.map((d:any)=>({...d,connected:false}))})});
 await expect(page.locator('#scan-error')).toHaveCount(0);expect(await page.evaluate(()=>(window as any).notices.length)).toBe(count);
 await page.evaluate(()=>{const w=window as any;w.emit({Ok:w.devices})});
 await expect.poll(()=>page.evaluate(()=>(window as any).notices.length)).toBe(count*2);
 const all=await page.evaluate(()=>(window as any).notices);
 for(let i=0;i<count;i++){expect(all[i].kind).toBe('connected');expect(all[i+count].event_id).not.toBe(all[i].event_id)}
 expect(all.find((n:any)=>n.device_kind==='eyewear2').title).toBe('眼镜已连接');
});

test('muted connection preferences, secondary window and preview do not send startup system notifications',async({page})=>{
 for(const [mode,muted] of [['main',true],['panel',false],['preview',false]] as const){
  await setup(page,mode,muted);await expect(page.locator('#catalog-toggle')).toHaveCount(0);
  expect(await page.evaluate(()=>(window as any).notices.length)).toBe(0);
 }
});

test('product gallery covers every product with default artwork and only opens actual discovered devices',async({page})=>{
 await page.setViewportSize({width:740,height:720});await setup(page);await page.locator('#about').click();
 await expect(page.locator('.catalog-card')).toHaveCount(productArtwork.length);
 for(const product of productArtwork){
  // EVI-CG010 has an explicit display name instead of a misleading generation label.
  const exact=page.locator(`[data-product-name="${product.names[0]}"]`);
  await expect(exact.locator('.catalog-status')).toHaveText('已连接');
  await expect(exact.locator('[data-artwork-kind]')).toHaveAttribute('data-artwork-kind',product.kind);
  const minimum=Object.keys(product.colors).sort((a,b)=>parseInt(a,16)-parseInt(b,16))[0];
  if(minimum)await expect(exact.locator('img')).toHaveAttribute('src',product.colors[minimum].image);
  else if(product.fallback)await expect(exact.locator('img')).toHaveAttribute('src',product.fallback.image);
  else await expect(exact.locator('.product-symbol')).toHaveCount(1);
 }
 const labels=await page.locator('.catalog-card').evaluateAll(cards=>cards.map(card=>({
  name:card.querySelector('strong')?.textContent,
  action:card.querySelector('[data-catalog-device]')?.getAttribute('aria-label'),
 })));
 for(const {name,action} of labels)expect(action).toBe('查看 '+name);
 const target=page.locator('[data-product-name="HUAWEI Eyewear 2"]');
 await target.getByRole('button',{name:'查看 HUAWEI Eyewear 2',exact:true}).click();
 await expect(page.locator('[data-device="HUAWEI Eyewear 2"]')).toHaveAttribute('aria-current','page');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(740);
 await page.evaluate(()=>{const w=window as any;w.emit({Ok:[]})});
 await page.locator('#about').click();await expect(page.locator('[data-catalog-device]')).toHaveCount(0);await expect(page.locator('.catalog-status').first()).toHaveText('尚未发现');
});

test('gallery cards remain legible in light main and dark compact views without layout overflow',async({page},info)=>{
 for(const dark of [false,true]){const panel=false;await page.emulateMedia({colorScheme:dark?'dark':'light'});
  await page.setViewportSize({width:panel?420:740,height:760});
  await page.goto(panel?'/?panel=1':'/');
  if(panel){await page.evaluate(()=>{localStorage.setItem('preferences',JSON.stringify({theme:'dark'}))});await page.reload()}
  await page.locator('#about').click();await page.locator('#device-catalog').scrollIntoViewIfNeeded();
  for(const name of ['HUAWEI FreeClip','HUAWEI FreeBuds Studio']){
   const card=page.locator(`[data-product-name="${name}"]`);await card.scrollIntoViewIfNeeded();
   await expect.poll(()=>card.locator('img').evaluate((img:HTMLImageElement)=>img.complete&&img.naturalWidth>0)).toBe(true);
   expect((await card.locator('.product').boundingBox())!.height).toBe(104);
   expect(await card.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
  }
  await page.locator('#catalog-toggle').scrollIntoViewIfNeeded();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(panel?420:740);
  await page.screenshot({path:info.outputPath(dark?'gallery-dark-main.png':'gallery-light-main.png')});
 }
});
