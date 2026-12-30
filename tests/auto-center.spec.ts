import {productArtwork} from '../src/appearance';
import {chooseSelectValue} from './select-helpers';
import {test,expect,type Page} from '@playwright/test';
import {demoStudio} from '../src/studio';
const clip={id:'AABBCCDDEEFF',name:'HUAWEI FreeClip',kind:'freeclip',connected:false};
const studio={id:'112233445566',name:'HUAWEI FreeBuds Studio',kind:'studio',connected:true};
async function setup(page:Page,rows=[clip,studio],panel=true,composition=false){
 await page.clock.install();
 await page.addInitScript(({rows,snapshot,composition})=>{
  const w=window as any;let serial=0;const callbacks=new Map<number,Function>(),listeners=new Map<string,number>();
  w.rows=rows;w.calls=[];w.snapshot=snapshot;w.state={visible:true,edge:'bottom',generation:1};
  w.emit=(name:string,payload:any)=>callbacks.get(listeners.get(name)!)?.({payload});
  w.__TAURI_INTERNALS__={transformCallback:(fn:Function)=>{callbacks.set(++serial,fn);return serial},invoke:async(cmd:string,args:any)=>{
   w.calls.push({cmd,args});
   if(cmd==='preview_mode')return false;
   if(cmd==='center_composition')return composition;
   if(cmd==='plugin:event|listen'){listeners.set(args.event,args.handler);return 1}
   if(cmd==='list_devices')return structuredClone(w.rows);
   if(cmd==='device_events')return {events:[],cursor:0};
   if(cmd==='center_ready')return w.state;
   if(cmd==='probe_studio'){const result=structuredClone({...w.snapshot,reading:{...w.snapshot.reading,sampled:Date.now()}});if(w.holdProbe)await new Promise(resolve=>w.releaseProbe=resolve);if(w.probeFailure)throw Error(w.probeFailure);return result}
   if(cmd==='set_studio'){if(w.holdWrite)await new Promise(resolve=>w.releaseWrite=resolve);if(w.writeFailure){if(w.targetApplied)w.snapshot.anc={mode:args.value,level:args.value===2?2:0};throw Error('声音模式已变化，请重新读取')}w.snapshot.anc={mode:args.value,level:args.value===2?2:0};return {key:args.key,value:args.value,anc:w.snapshot.anc,sampled:Date.now()}}
   if(cmd==='read_studio_setting'){if(w.readFailure){w.readFailure--;throw Error('读取暂时超时')}return {key:args.key,value:args.key==='level'?w.snapshot.anc.level:w.snapshot.anc.mode,anc:w.snapshot.anc,sampled:Date.now()}}
   if(cmd==='update_notification')return [];
   if(cmd==='close_center'){w.emit('center-close',w.state);return}
   if(cmd==='connect_device'){if(w.connectionFails)throw '连接失败';return}
   if(cmd==='read_device')throw '模拟读取失败';
   return 1;
  }};
 },{rows,snapshot:demoStudio(),composition});
 await page.goto(panel?'/?panel=1':'/');
 await expect(page.locator('.shell')).toBeVisible();
}
test('composition host owns outer motion and transparent surface; reopening restores input',async({page})=>{
 await setup(page,undefined,true,true);
 await expect(page.locator('html')).toHaveAttribute('data-composition-center','true');
 expect(await page.locator('#app').evaluate(el=>getComputedStyle(el).backgroundColor)).toBe('rgba(0, 0, 0, 0)');
 expect(await page.locator('.compact').evaluate(el=>getComputedStyle(el).backgroundColor)).toBe('rgba(0, 0, 0, 0)');
 expect(await page.locator('#app').evaluate(el=>el.getAnimations().length)).toBe(0);
 await page.evaluate(()=>(window as any).emit('center-close',(window as any).state));
 await expect(page.locator('#app')).toHaveAttribute('inert','');
 await page.evaluate(()=>(window as any).emit('center-open',{edge:'bottom',generation:2}));
 expect(await page.locator('#app').evaluate(el=>(el as HTMLElement).inert)).toBe(false);
 expect(await page.evaluate(()=>(window as any).calls.some((c:any)=>c.cmd==='finish_center_close'))).toBe(false);
});

for(const colorScheme of ['light','dark'] as const)test(`native ${colorScheme} surface keeps one clip and no opaque CSS frame during open/close`,async({page})=>{
 await page.emulateMedia({colorScheme});await setup(page,undefined,true,true);
 for(const visible of [true,false,true]){
  await page.evaluate(visible=>{const w=window as any;w.emit(visible?'center-open':'center-close',{edge:'bottom',generation:3})},visible);
  const surfaces=await page.locator('#app,.shell.compact,.compact main').evaluateAll(elements=>elements.map(el=>{const s=getComputedStyle(el);return {background:s.backgroundColor,radius:s.borderRadius,shadow:s.boxShadow}}));
  expect(surfaces.every(s=>s.background==='rgba(0, 0, 0, 0)')).toBe(true);
  expect(surfaces.slice(0,2).every(s=>s.radius==='0px'&&s.shadow==='none')).toBe(true);
 }
});

test('material preference persists and requests solid native fallback',async({page})=>{
 await setup(page,undefined,false);await page.locator('#settings').click();
 await page.locator('#center-material').evaluate(el=>{(el as HTMLSelectElement).value='solid';el.dispatchEvent(new Event('change',{bubbles:true}))});
 await expect.poll(()=>page.evaluate(()=>localStorage.getItem('center-material'))).toBe('solid');
 await expect.poll(()=>page.evaluate(()=>(window as any).calls.some((c:any)=>c.cmd==='center_appearance'&&c.args.solid===true))).toBe(true);
});

test('native drag region covers the action-free header and disappears when it scrolls out',async({page})=>{
 await page.setViewportSize({width:420,height:600});await setup(page,undefined,true,true);await page.clock.runFor(80);
 const region=await page.evaluate(()=>(window as any).calls.filter((c:any)=>c.cmd==='center_drag_regions').at(-1)?.args.regions[0]);
 const header=await page.locator('main>header').boundingBox();
 await expect(page.locator('.header-actions,#device-page,#close')).toHaveCount(0);
 expect(region).toBeTruthy();expect(region[2]).toBeGreaterThan(0);expect(region[0]+region[2]).toBeCloseTo(header!.x+header!.width-8,0);
 await page.locator('main').evaluate(el=>{el.scrollTop=500;el.dispatchEvent(new Event('scroll'))});await page.clock.runFor(80);
 expect(await page.evaluate(()=>(window as any).calls.filter((c:any)=>c.cmd==='center_drag_regions').at(-1)?.args.regions)).toEqual([]);
});

test('panel shows connected products only; history needs a real earlier connection and reconnect waits for confirmation',async({page})=>{
 await setup(page);await expect(page.locator('[data-device]')).toHaveCount(0);await expect(page.locator('.device-tile')).toContainText('Studio');
 await expect(page.locator('#catalog-toggle,#quick-theme,#read,#scan,#studio-probe,#device-page,#close')).toHaveCount(0);
 await page.evaluate(()=>{const w=window as any;w.rows=w.rows.map((d:any)=>({...d,connected:false}));w.emit('devices',{Ok:w.rows})});
 await expect(page.locator('[data-reconnect]')).toHaveCount(1);await expect(page.locator('[data-reconnect]')).toContainText('Studio');
 await page.reload();await expect(page.locator('[data-reconnect]')).toHaveCount(0); // Native mock starts connected again.
 await page.evaluate(()=>{const w=window as any;w.rows=[];w.emit('devices',{Ok:[]})});
 await page.locator('[data-reconnect]').click();await expect(page.locator('[data-reconnect]')).toContainText('正在连接');
 expect(await page.evaluate(()=>(window as any).calls.filter((c:any)=>c.cmd==='connect_device').length)).toBe(1);
 await expect(page.locator('[data-device]')).toHaveCount(0);
 await page.evaluate(row=>{const w=window as any;w.rows=[row];w.emit('devices',{Ok:w.rows})},studio);
 await expect(page.locator('[data-reconnect]')).toHaveCount(0);await expect(page.locator('.device-tile')).toContainText('Studio');
});
test('paired-only and empty installations never fabricate a device; failures remain retryable',async({page})=>{
 await setup(page,[clip]);await expect(page.locator('[data-device],[data-reconnect]')).toHaveCount(0);await expect(page.getByText('连接你的设备')).toBeVisible();
 await page.evaluate(row=>{const w=window as any;w.rows=[row];w.emit('devices',{Ok:w.rows})},studio);
 await page.evaluate(()=>{const w=window as any;w.rows=[];w.emit('devices',{Ok:[]});w.connectionFails=true});
 await page.locator('[data-reconnect]').click();await expect(page.locator('#device-error')).toContainText('连接失败');await expect(page.locator('[data-reconnect]')).toBeEnabled();
});
test('old theme overrides migrate to system, colors change with OS, data loads and refreshes automatically',async({page})=>{
 await page.addInitScript(()=>localStorage.setItem('preferences',JSON.stringify({theme:'dark'})));
 await page.emulateMedia({colorScheme:'light'});await setup(page,undefined,false);
 await expect(page.locator('html')).toHaveAttribute('data-theme','system');
 await expect(page.locator('.batteries strong').first()).toContainText('%');
 await expect(page.locator('#read,#scan,#studio-probe,#refresh-connections,#center')).toHaveCount(0);
 const light=await page.locator('html').evaluate(e=>getComputedStyle(e).color);
 await page.emulateMedia({colorScheme:'dark'});expect(await page.locator('html').evaluate(e=>getComputedStyle(e).color)).not.toBe(light);
 const count=await page.evaluate(()=>(window as any).calls.filter((c:any)=>c.cmd==='probe_studio').length);
 await page.clock.fastForward(60001);await expect.poll(()=>page.evaluate(()=>(window as any).calls.filter((c:any)=>c.cmd==='probe_studio').length)).toBeGreaterThan(count);
});
test('four directions share easing, animate exit before hide, and a new open cancels stale dismissal',async({page})=>{
 await setup(page);await page.locator('#app').evaluate(el=>el.getAnimations().forEach(a=>a.finish()));await expect.poll(()=>page.locator('#app').evaluate(el=>el.getAnimations().length)).toBe(0);
 for(const [index,edge] of ['top','bottom','left','right'].entries()){
  await page.evaluate(({edge,generation})=>{const w=window as any;w.state={visible:true,edge,generation};w.emit('center-open',w.state)},{edge,generation:index+2});
  const frames=await page.locator('#app').evaluate(el=>{const a=el.getAnimations()[0];return {frames:(a.effect as KeyframeEffect).getKeyframes(),timing:a.effect!.getTiming()}});
  expect(frames.timing.easing).toBe('cubic-bezier(0, 0, 0, 1)');expect(frames.timing.duration).toBe(250);
  expect(frames.frames[0].transform).toBe('scale(0.8)');expect(frames.frames[0].clipPath).toBeUndefined();
  expect(await page.locator('#app').evaluate(el=>(el as HTMLElement).style.transformOrigin)).toBe(edge==='top'?'center top':edge==='bottom'?'center bottom':edge==='left'?'left center':'right center');
  await page.locator('#app').evaluate(el=>el.getAnimations().forEach(a=>a.finish()));await expect.poll(()=>page.locator('#app').evaluate(el=>el.getAnimations().length)).toBe(0);
  const before=await page.evaluate(()=>(window as any).calls.filter((c:any)=>c.cmd==='finish_center_close').length);
  await page.keyboard.press('Escape');
  const exit=await page.locator('#app').evaluate(el=>el.getAnimations()[0].effect!.getTiming());expect(exit.duration).toBe(167);expect(exit.easing).toBe('cubic-bezier(1, 0, 1, 1)');
  expect(await page.evaluate(()=>(window as any).calls.filter((c:any)=>c.cmd==='finish_center_close').length)).toBe(before);
  await page.locator('#app').evaluate(el=>el.getAnimations().forEach(a=>a.finish()));await expect.poll(()=>page.locator('#app').evaluate(el=>el.getAnimations().length)).toBe(0);await expect(page.locator('#app')).toBeHidden();
 }
 await page.evaluate(()=>{const w=window as any;w.emit('center-open',{edge:'bottom',generation:10});w.emit('center-close',{edge:'bottom',generation:10});w.emit('center-open',{edge:'left',generation:11})});
 await page.locator('#app').evaluate(el=>el.getAnimations().forEach(a=>a.finish()));await expect.poll(()=>page.locator('#app').evaluate(el=>el.getAnimations().length)).toBe(0);await expect(page.locator('#app')).toBeVisible();
 expect(await page.evaluate(()=>(window as any).calls.some((c:any)=>c.cmd==='finish_center_close'&&c.args.generation===10))).toBe(false);
});
test('outside-window close event and reduced motion dismiss immediately; compact layout stays within viewport',async({page},info)=>{
 await page.setViewportSize({width:420,height:650});await page.emulateMedia({reducedMotion:'reduce'});await setup(page);
 for(const colorScheme of ['light','dark'] as const){await page.emulateMedia({colorScheme});await page.screenshot({path:info.outputPath(`center-${colorScheme}.png`)});expect(await page.locator('html').evaluate(e=>e.scrollWidth)).toBeLessThanOrEqual(420)}
 await page.evaluate(()=>(window as any).emit('center-close',(window as any).state));await expect(page.locator('#app')).toBeHidden();
 expect(await page.evaluate(()=>(window as any).calls.filter((c:any)=>c.cmd==='finish_center_close').length)).toBe(1);
});
test('Studio groups settings, leaves noise level blank when off, and moves products into About',async({page},info)=>{
 await page.goto('/?demo=1&device=studio');
 for(const [id,title] of [['studio-sound','声音'],['studio-wearing','佩戴'],['studio-anc-settings','ANC 键循环'],['studio-interaction','触控手势 · 实验性'],['studio-extras','扩展功能 · 实验性']])await expect(page.locator(`#${id}>h2,#${id}>.section-heading>h2,#${id}>.module-subtitle,#${id}>.section-heading>.module-subtitle`)).toHaveText(title);
 await expect(page.locator('#catalog-toggle')).toHaveCount(0);
 await page.locator('#studio-mode-0').click();await expect(page.locator('#studio-level')).toHaveCount(0);await expect(page.locator('#studio-mode-0')).toHaveAttribute('aria-pressed','true');
 await page.locator('#studio-mode-1').click();await chooseSelectValue(page,'studio-level','3');await expect(page.locator('.noise-heading .select-value')).toHaveText('智慧动态');
 await page.locator('#studio-level-trigger').click();const menu=page.locator('.select-menu');await expect(menu).toBeVisible();expect((await menu.boundingBox())!.width).toBeLessThan(220);await page.keyboard.press('Escape');
 await page.locator('#about').click();await expect(page.locator('.catalog-card')).toHaveCount(productArtwork.length);await expect(page.locator('h1')).toHaveText('关于耳畔');await page.screenshot({path:info.outputPath('about.png')});
 await page.locator('#device-page').click();await expect(page.locator('#device-catalog')).toHaveCount(0);
});
test('playing badge follows confirmed peer state and stops for stale records or reduced motion',async({page},info)=>{
 await setup(page,undefined,false);await expect(page.locator('.playing-badge')).toHaveCount(0);
 await page.evaluate(()=>(window as any).snapshot.peers[0].state=9);await page.clock.fastForward(60001);
 await expect(page.locator('.playing-badge')).toHaveCount(1);await expect.poll(()=>page.locator('.playing-badge path').evaluate(e=>e.getAnimations().length)).toBe(1);
 await page.locator('.peer-list').screenshot({path:info.outputPath('playing-device.png')});
 await page.emulateMedia({reducedMotion:'reduce'});await expect.poll(()=>page.locator('.playing-badge path').evaluate(e=>e.getAnimations().length)).toBe(0);
 await page.evaluate(()=>{const w=window as any;w.rows=[];w.emit('devices',{Ok:[]})});await expect(page.locator('.playing-badge')).toHaveCount(0);
});

test('switches use binary semantics, navigation feedback is bounded and selection survives refresh',async({page},info)=>{
 await page.goto('/?demo=1&device=studio');
 const wear=page.getByRole('switch',{name:'摘下自动暂停'});await expect(wear).toBeChecked();await wear.focus();await page.keyboard.press('Space');await expect(wear).not.toBeChecked();await expect(wear).toBeFocused();
 await expect(page.locator('#studio-dual_enabled')).toHaveAttribute('role','switch');await expect(page.locator('#studio-eq')).toHaveJSProperty('tagName','SELECT');
 await page.locator('.sidebar-devices .nav.active').click();await page.locator('.sidebar-devices .nav.active').hover();
 const bounds=await page.locator('.sidebar-devices .nav.active').evaluate(e=>{const s=getComputedStyle(e,'::after');return {top:s.top,bottom:s.bottom,left:s.left,right:s.right}});expect(bounds).toEqual({top:'0px',bottom:'0px',left:'0px',right:'0px'});
 await page.evaluate(()=>window.dispatchEvent(new StorageEvent('storage')));await expect(page.locator('.nav.active')).toHaveCount(1);await expect(page.locator('.sidebar-devices .nav.active')).toHaveAttribute('aria-current','page');
 await page.locator('aside').screenshot({path:info.outputPath('sidebar-selected.png')});
 await page.locator('#studio-wearing').scrollIntoViewIfNeeded();await page.screenshot({path:info.outputPath('studio-switches.png')});
 await page.goto('/?demo=1&device=freeclip');await expect(page.locator('#feature-swipe')).toHaveAttribute('role','switch');await expect(page.locator('#feature-quality')).toHaveJSProperty('tagName','SELECT');
 await page.locator('#feature-swipe').uncheck();await expect(page.locator('#feature-swipe')).not.toBeChecked();
});

test('scroll rails keep content widths and alignment stable on desktop and compact layouts',async({page})=>{
 for(const panel of [false,true]){
  await page.setViewportSize({width:panel?420:740,height:620});await page.goto('/?demo=1&device=studio'+(panel?'&panel=1':''));
  const measure=()=>page.locator('main').evaluate(e=>({client:e.clientWidth,scroll:e.scrollWidth,header:e.querySelector('header')!.getBoundingClientRect().toJSON()}));
  const before=await measure();expect(before.scroll).toBe(before.client);
  await page.locator('main').evaluate(e=>{e.querySelectorAll('.device-content,.device-picker,.demo-controls,footer').forEach(n=>(n as HTMLElement).style.display='none')});
  const after=await measure();expect(after.client).toBe(before.client);expect(after.header.x).toBe(before.header.x);expect(after.header.width).toBe(before.header.width);
  expect(await page.locator('html').evaluate(e=>e.scrollWidth)).toBe(panel?420:740);
 }
});

test('playing peers precede connected and offline peers without claiming stale playback',async({page})=>{
 await setup(page,undefined,false);
 await page.evaluate(()=>{const w=window as any;w.snapshot.peers=[1,0,9,9,1].map((state:number,i:number)=>({address:'00112233445'+i,name:'设备'+i,state,preferred:0,auto_connect:1}))});await page.clock.fastForward(60001);
 await expect(page.locator('.peer-tile strong')).toHaveText(['设备2','设备3','设备0','设备4','设备1']);await expect(page.locator('.playing-badge')).toHaveCount(2);
});

test('single battery lives in the summary, preserves unknown and zero, and charging uses a bolt',async({page},info)=>{
 await page.setViewportSize({width:420,height:650});await page.emulateMedia({reducedMotion:'reduce'});await setup(page);
 await expect(page.locator('.device-tile .battery-ring')).toHaveCount(1);await expect(page.locator('.quick-battery')).toHaveCount(0);
 for(const value of [88,0,100,null]){
  await page.evaluate(value=>{const w=window as any;w.snapshot.reading.battery[0]=value;w.snapshot.reading.charging=true},value);await page.clock.fastForward(60001);
  await expect(page.locator('.battery-ring strong')).toHaveText(value===null?'—':`${value}%`);await expect(page.locator('.charging-indicator')).toBeVisible();
  await expect(page.locator('.battery-progress')).toHaveAttribute('stroke-dasharray',`${value??0} 100`);
 }
 await page.evaluate(()=>{const w=window as any;w.snapshot.reading.battery[0]=88});await page.clock.fastForward(60001);
 const ring=(await page.locator('.battery-ring').boundingBox())!,tile=(await page.locator('.device-tile').boundingBox())!;expect(ring.x).toBeGreaterThan(tile.x+tile.width/2);expect(ring.x+ring.width).toBeLessThan(tile.x+tile.width);
 for(const colorScheme of ['light','dark'] as const){await page.emulateMedia({colorScheme});await page.screenshot({path:info.outputPath(`polished-${colorScheme}.png`)});}
 await expect(page.getByText('设备报告值，盒电量可能滞后')).toHaveCount(0);
});

test('multi-pack products retain individual batteries without a redundant device switcher',async({page})=>{
 await page.goto('/?demo=1&device=freeclip&panel=1');await expect(page.locator('.battery-ring')).toHaveCount(0);await expect(page.locator('.quick-battery .batteries>div')).toHaveCount(4);await expect(page.locator('.device-picker')).toHaveCount(0);
});

test('center follows the device-page choice but never shows a disconnected selection',async({page})=>{
 const second={...studio,id:'223344556677',name:'第二副 FreeBuds Studio'};await setup(page,[studio,second]);
 await page.evaluate(id=>{localStorage.setItem('selected-audio-product',id);window.dispatchEvent(new StorageEvent('storage'))},second.id);
 await expect(page.locator('.device-tile')).toContainText('第二副');await expect(page.locator('.device-picker')).toHaveCount(0);
 await page.evaluate(()=>{const w=window as any;w.rows[1].connected=false;w.emit('devices',{Ok:w.rows})});
 await expect(page.locator('.device-tile')).not.toContainText('第二副');await expect(page.locator('.device-tile')).toContainText('FreeBuds Studio');
});

test('section headings and setting rows stay consistent within each surface',async({page},info)=>{
 for(const panel of [false,true]){
  await page.setViewportSize({width:panel?420:1080,height:780});await page.goto('/?demo=1&device=studio'+(panel?'&panel=1':''));
  const metrics=await page.locator('#studio-wearing,#studio-connections').evaluateAll((cards,panel)=>cards.map(card=>{const title=panel?card.querySelector('h2')!:card.closest('.device-module')!.querySelector('.module-title')!,row=card.querySelector('.feature-row')!,label=row.querySelector('.feature-label')!,value=row.lastElementChild!;const s=getComputedStyle(title),r=getComputedStyle(row);return {titleX:title.getBoundingClientRect().x,rowX:row.getBoundingClientRect().x,labelX:label.getBoundingClientRect().x,font:s.fontSize,weight:s.fontWeight,color:s.color,line:s.lineHeight,rowFont:r.fontSize,rowLine:r.lineHeight,right:value.getBoundingClientRect().right}}),panel);
  for(const m of metrics.slice(1))expect(m).toEqual(metrics[0]);
  if(!panel){
   await expect(page.locator('#module-interaction>.module-title')).toBeVisible();
   await expect(page.locator('#studio-interaction')).toHaveCount(1);
   await expect(page.locator('#studio-wearing>.module-subtitle')).toBeHidden();
   await expect(page.locator('#studio-connections .module-subtitle')).toBeHidden();
  }
  await page.locator('#studio-wearing').scrollIntoViewIfNeeded();await page.screenshot({path:info.outputPath(`typography-${panel?'center':'main'}.png`)});
 }
});

test('first ANC conflict syncs in place without repeating writes or graying unrelated settings',async({page})=>{
 await setup(page,undefined,false);await expect(page.locator('#studio-mode-2')).toBeEnabled();
 await page.evaluate(()=>{const w=window as any;w.holdWrite=true;w.writeFailure=true});await page.locator('#studio-mode-2').click();
 await expect(page.locator('.noise-control')).toHaveAttribute('aria-busy','true');await expect(page.locator('#studio-auto_pause')).toHaveCSS('opacity','1');await expect(page.locator('#studio-eq').locator('..')).toHaveCSS('opacity','1');
 await page.evaluate(()=>(window as any).releaseWrite());await expect(page.locator('#studio-mode-1')).toBeEnabled();await expect(page.locator('#studio-mode-1')).toHaveAttribute('aria-pressed','true');await expect(page.locator('#studio-setting-error')).toContainText('已同步设备状态');await expect(page.locator('#device-error')).toHaveCount(0);
 expect(await page.evaluate(()=>(window as any).calls.filter((c:any)=>c.cmd==='set_studio').length)).toBe(1);
 expect(await page.evaluate(()=>(window as any).calls.filter((c:any)=>c.cmd==='probe_studio').length)).toBe(1);
 await page.evaluate(()=>{const w=window as any;w.holdWrite=false;w.targetApplied=true});await page.locator('#studio-mode-2').click();await expect(page.locator('#studio-mode-2')).toHaveAttribute('aria-pressed','true');await expect(page.locator('#studio-setting-error')).toHaveCount(0);
 await page.evaluate(()=>{const w=window as any;w.readFailure=1});await page.locator('#studio-mode-1').click();await expect(page.locator('#studio-setting-error')).toContainText('稍后自动更新');await page.clock.fastForward(2501);await expect(page.locator('#studio-mode-1')).toBeEnabled();await expect(page.locator('#studio-mode-1')).toHaveAttribute('aria-pressed','true');await expect(page.locator('#studio-setting-error')).toHaveCount(0);
 expect(await page.evaluate(()=>(window as any).calls.filter((c:any)=>c.cmd==='set_studio').length)).toBe(3);
});

test('background refresh keeps controls available, accepts a user change and cannot overwrite its result',async({page})=>{
 await setup(page,undefined,false);await expect(page.locator('#studio-mode-2')).toBeEnabled();
 await page.evaluate(()=>(window as any).holdProbe=true);await page.clock.fastForward(60001);
 await expect.poll(()=>page.evaluate(()=>typeof (window as any).releaseProbe)).toBe('function');
 await expect(page.locator('#studio-mode-2')).toBeEnabled();await expect(page.locator('#studio-eq')).toBeEnabled();await expect(page.locator('.shell')).toHaveAttribute('data-busy','false');
 await page.locator('#studio-mode-2').click();await expect(page.locator('#studio-mode-2')).toHaveAttribute('aria-pressed','true');
 await page.evaluate(()=>(window as any).releaseProbe());await expect(page.locator('#studio-mode-2')).toHaveAttribute('aria-pressed','true');
 expect(await page.evaluate(()=>(window as any).calls.filter((c:any)=>c.cmd==='set_studio').length)).toBe(1);
});

test('busy/deferred reads retain known settings and first-load contention recovers automatically',async({page})=>{
 await setup(page,undefined,false);await expect(page.locator('#studio-mode-2')).toBeEnabled();
 await page.evaluate(()=>(window as any).probeFailure='设备操作正在进行');await page.clock.fastForward(60001);
 await expect(page.locator('#studio-mode-2')).toBeEnabled();await expect(page.locator('#device-error')).toHaveCount(0);await expect(page.locator('.battery-ring strong')).toHaveText('72%');
 await page.evaluate(()=>{const w=window as any;w.rows[1].connected=false;w.emit('devices',{Ok:w.rows});w.rows[1].connected=true;w.emit('devices',{Ok:w.rows})});
 await expect(page.locator('#studio-mode-2')).toBeDisabled();await expect(page.locator('#device-error')).toHaveCount(0);
 await page.evaluate(()=>(window as any).probeFailure='');await page.clock.fastForward(2501);await expect(page.locator('#studio-mode-2')).toBeEnabled();
 expect(await page.evaluate(()=>(window as any).calls.filter((c:any)=>c.cmd==='set_studio').length)).toBe(0);
});
