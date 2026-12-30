import {test,expect} from '@playwright/test';
test.beforeEach(async({page})=>{await page.clock.install()});
async function setup(page:any,colorAvailable=true){await page.addInitScript((colorAvailable:boolean)=>{
 const w=window as any;let next=0;const callbacks=new Map<number,Function>(),listeners=new Map<string,number>();
 const reading={model:'BTFM0001',firmware:'test',appearance:colorAvailable?{model_id:'00003B',color_id:'02'}:null,battery:[72,null,null,null],eq:1,presets:[1,2,3],sampled:Date.now()};
 const initial=[{address:'001122334455',name:'Mate 60 Pro',state:1,preferred:0,auto_connect:1},{address:'001122334466',name:'MatePad Pro',state:0,preferred:0,auto_connect:1},{address:'001122334477',name:'MateBook X',state:0,preferred:0,auto_connect:1},{address:'001122334488',name:'HUAWEI WATCH',state:0,preferred:0,auto_connect:1}];
 let peers=[initial[1],initial[0],...initial.slice(2)];w.writes=[];w.failDelete=false;w.failProbe=false;w.refreshes=0;w.failRefresh=false;w.deleteThenFail=false;w.partial=false;
 w.emitReading=()=>{reading.battery[0]--;callbacks.get(listeners.get('reading')!)?.({payload:{id:'test-studio',result:{Ok:structuredClone(reading)}}})};
 w.__TAURI_INTERNALS__={transformCallback:(f:Function)=>{callbacks.set(++next,f);return next},invoke:async(cmd:string,args:any)=>{
  if(cmd==='preview_mode')return false;if(cmd==='list_devices')return [{id:'test-studio',name:'HUAWEI FreeBuds Studio',kind:'studio',connected:true}];
  if(cmd==='plugin:event|listen'){listeners.set(args.event,args.handler);return 1}
  if(cmd==='lookup_color'){if(!colorAvailable)throw Error('未找到官方配色资源');return '曜石黑'}
  if(cmd==='probe_studio'){if(w.failProbe)throw Error('读取失败');return {reading:structuredClone(reading),anc:{mode:1,level:3},auto_pause:1,dual_enabled:1,peers:structuredClone(peers),peers_error:null,errors:[]}}
  if(cmd==='refresh_studio_connections'){w.refreshes++;if(w.failRefresh)throw Error('临时读取失败');return {dual_enabled:1,dual_error:null,peers:structuredClone(peers),peers_error:null,peers_complete:!w.partial,peers_notice:w.partial?'已更新返回的设备，部分记录未返回':null}}
  if(cmd==='manage_studio_peer'){w.writes.push(args);if(w.failDelete)throw Error('结果未知');if(args.action==='unpair')peers=peers.filter(p=>p.address!==args.address);if(args.action==='preferred')peers.forEach(p=>p.preferred=Number(p.address===args.address));if(args.action==='clear_preferred'){peers.forEach(p=>p.preferred=0);if(w.partial)throw Error('取消优先已发送，但列表回读不完整，自动优先状态待确认；请刷新，不自动重发')}if(w.deleteThenFail)throw Error('回读失败，结果未知');return {peers:structuredClone(peers),complete:!w.partial,notice:w.partial?'列表已刷新，取消配对结果待确认':null}}
  if(cmd==='update_notification')return [];return 1;
 }};
},colorAvailable);}
test('manual priority can be cleared without choosing a replacement or changing auto connect',async({page})=>{
 await setup(page);await page.goto('/');await page.locator('#peer-card-001122334455').click();
 const action=page.locator('#studio-peer-001122334455-preferred');await expect(action).toHaveAttribute('aria-checked','false');await action.click();await expect(action).toHaveAttribute('aria-checked','true');await expect(action).toBeEnabled();await expect(action).toBeFocused();
 await action.click();await expect(action).toHaveAttribute('aria-checked','false');await expect(action).toBeFocused();
 const state=await page.evaluate(()=>({peers:JSON.parse(localStorage.getItem('peer-records')!)['test-studio'].peers,writes:(window as any).writes}));expect(state.peers.every((p:any)=>p.preferred===0&&p.auto_connect===1)).toBe(true);expect(state.writes.map((w:any)=>w.action)).toEqual(['preferred','clear_preferred']);
 await page.keyboard.press('Escape');await expect(page.locator('dialog[open]')).toHaveCount(0);await expect(page.locator('.peer-state').filter({hasText:'优先'})).toHaveCount(0);await page.locator('#peer-card-001122334455').click();await expect(action).toHaveAttribute('aria-checked','false');
});
test('incomplete clear-priority readback stays uncertain and only performs read-only recovery',async({page})=>{
 await setup(page);await page.goto('/');await page.locator('#peer-card-001122334455').click();const action=page.locator('#studio-peer-001122334455-preferred');await action.click();await expect(action).toHaveAttribute('aria-checked','true');await page.evaluate(()=>{(window as any).partial=true});await action.click();
 await expect(page.getByRole('alert')).toContainText('等待列表确认自动选择状态');await expect.poll(()=>page.evaluate(()=>(window as any).refreshes)).toBe(1);expect(await page.evaluate(()=>(window as any).writes.map((w:any)=>w.action))).toEqual(['preferred','clear_preferred']);
});
test('device sheet deletes only after confirmation and keeps last records on failure and reload',async({page})=>{
 await setup(page);await page.goto('/');await expect(page.locator('[data-open-peer]')).toHaveCount(4);
 await page.locator('#peer-card-001122334455').click();await page.locator('#peer-delete').click();await expect(page.getByRole('dialog')).toContainText('需要重新配对');expect(await page.evaluate(()=>(window as any).writes.length)).toBe(0);
 await page.locator('#peer-delete-cancel').click();await page.keyboard.press('Escape');await expect(page.locator('dialog[open]')).toHaveCount(0);await expect(page.locator('#peer-card-001122334455')).toBeFocused();
 await page.evaluate(()=>{(window as any).failDelete=true});await page.locator('#peer-card-001122334455').click();await page.locator('#peer-delete').click();await page.locator('#studio-peer-001122334455-unpair').click();
 await expect(page.getByRole('alert')).toContainText('结果未知');await expect(page.locator('[data-open-peer]')).toHaveCount(4);await expect(page.getByText(/上次记录/)).toBeVisible();
 await page.reload();await expect(page.locator('[data-open-peer]')).toHaveCount(4);await page.evaluate(()=>{(window as any).failProbe=true});await page.clock.fastForward(60001);await page.locator('#peer-card-001122334455').click();await expect(page.locator('#peer-delete')).toBeDisabled();await page.keyboard.press('Escape');await expect(page.locator('dialog[open]')).toHaveCount(0);
 await page.evaluate(()=>{(window as any).failProbe=false});await page.clock.fastForward(60001);await page.locator('#peer-card-001122334455').click();await page.locator('#peer-delete').click();await page.locator('#studio-peer-001122334455-unpair').click();
 await expect(page.locator('[data-open-peer]')).toHaveCount(3);expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('peer-records')!)['test-studio'].peers.length)).toBe(3);expect(await page.evaluate(()=>(window as any).writes.length)).toBe(1);
});
test('battery updates preserve live page nodes, image and open menu',async({page})=>{
 await setup(page);await page.goto('/');await expect(page.locator('.summary-card .product img')).toHaveAttribute('src','/products/00003B-02.png');
 await page.locator('#studio-eq-trigger').click();const nodes=await page.evaluateHandle(()=>[document.querySelector('.shell'),document.querySelector('main'),document.querySelector('.summary-card .product img'),document.querySelector('#studio-eq'),document.querySelector('.select-menu')]);
 await page.evaluate(()=>{for(let i=0;i<5;i++)(window as any).emitReading()});
 expect(await page.evaluate(old=>{const selectors=['.shell','main','.summary-card .product img','#studio-eq','.select-menu'];return old.every((node:any,i:number)=>node===document.querySelector(selectors[i])&&node.isConnected)},nodes)).toBe(true);
 await expect(page.locator('.batteries strong')).toContainText('67');await expect(page.locator('.select-menu')).toBeVisible();
 await page.screenshot({path:'evidence/huawei-dropdown.png'});await page.keyboard.press('Escape');await expect(page.locator('dialog[open]')).toHaveCount(0);
 await page.locator('#peer-card-001122334455').click();await page.screenshot({path:'evidence/huawei-peer-sheet.png'});await page.keyboard.press('Escape');await expect(page.locator('dialog[open]')).toHaveCount(0);
 await page.locator('#desktop-scroll').evaluate(e=>e.scrollTop=0);await page.screenshot({path:'evidence/huawei-device-page.png'});
 await page.setViewportSize({width:740,height:620});expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(740);
});

test('unavailable color defaults to the smallest Studio color and connected cards precede offline cards',async({page})=>{
 await setup(page,false);await page.goto('/');
 await expect(page.locator('.summary-card .product img')).toHaveAttribute('src','/products/00003B-02.png');
 await expect(page.locator('.info-rows')).toContainText('（默认）');
 await expect(page.locator('[data-open-peer]').first()).toHaveAttribute('data-open-peer','001122334455');
 await expect(page.locator('[data-open-peer]').nth(1)).toHaveAttribute('data-open-peer','001122334466');
 expect(await page.evaluate(()=>(window as any).writes.length)).toBe(0);
});

test('deletion with sparse enumeration refreshes cards and future connection refresh remains available',async({page})=>{
 await setup(page);await page.goto('/');await expect(page.locator('[data-open-peer]')).toHaveCount(4);
 await page.evaluate(()=>{(window as any).partial=true});
 await page.locator('#peer-card-001122334466').click();await page.locator('#peer-delete').click();await page.locator('#studio-peer-001122334466-unpair').click();
 await expect(page.locator('[data-open-peer]')).toHaveCount(3);await expect(page.getByText('列表已刷新，取消配对结果待确认')).toBeVisible();
 await page.clock.fastForward(30001);await expect(page.locator('#refresh-connections')).toHaveCount(0);
 await expect(page.locator('[data-open-peer]')).toHaveCount(3);await expect(page.getByText('已更新返回的设备，部分记录未返回')).toBeVisible();
 expect(await page.evaluate(()=>(window as any).writes.length)).toBe(1);
 await page.evaluate(()=>{(window as any).failRefresh=true;(window as any).failProbe=true});await page.clock.fastForward(30001);await expect(page.getByText(/上次记录/)).toBeVisible();
 await page.evaluate(()=>{(window as any).failRefresh=false;(window as any).failProbe=false});await page.clock.fastForward(60001);await expect(page.getByText(/上次记录/)).toHaveCount(0);await expect(page.locator('[data-open-peer]')).toHaveCount(3);
});
test('uncertain delete schedules one read-only recovery and never repeats the write',async({page})=>{
 await setup(page);await page.goto('/');await expect(page.locator('[data-open-peer]')).toHaveCount(4);
 await page.evaluate(()=>{(window as any).deleteThenFail=true});await page.locator('#peer-card-001122334466').click();await page.locator('#peer-delete').click();await page.locator('#studio-peer-001122334466-unpair').click();
 await expect(page.getByRole('alert')).toContainText('结果未知');await expect(page.locator('[data-open-peer]')).toHaveCount(3);
 expect(await page.evaluate(()=>(window as any).writes.length)).toBe(1);expect(await page.evaluate(()=>(window as any).refreshes)).toBe(1);
});

test('noise symbols and selected branding render with no device writes',async({page})=>{
 await setup(page);await page.goto('/');await expect(page.locator('.noise-modes button')).toHaveCount(3);
 await expect(page.locator('#studio-mode-1')).toHaveAttribute('aria-pressed','true');
 await expect(page.locator('#studio-mode-2 path[stroke-dasharray]')).toHaveCount(1);
 await expect(page.locator('.brand-icon')).toHaveJSProperty('naturalWidth',128);
 await page.locator('.noise-control').screenshot({path:'work/runs/20261022T033249Z-color-diagnose-icons/noise-icons.png'});
 expect(await page.evaluate(()=>(window as any).writes.length)).toBe(0);
 await page.setViewportSize({width:900,height:460});
 await page.setContent('<style>body{margin:0;font:14px Segoe UI}.row{display:flex;align-items:center;gap:28px;padding:28px;height:170px;background:#f4f4f6}.dark{background:#202127;color:white}figure{margin:0;text-align:center}figcaption{margin-top:12px}</style>'+['','dark'].map(theme=>'<div class="row '+theme+'">'+[16,24,32,48,64,128].map(size=>'<figure><img src="/app-icon.png" width="'+size+'" height="'+size+'"><figcaption>'+size+' px</figcaption></figure>').join('')+'</div>').join(''));
 await page.locator('img').first().waitFor();await page.evaluate(()=>Promise.all([...document.images].map(i=>i.decode())));await page.screenshot({path:'work/runs/20261022T033249Z-color-diagnose-icons/branding-sizes.png'});
});
