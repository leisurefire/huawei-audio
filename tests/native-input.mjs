import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {spawn,spawnSync} from 'node:child_process';import {writeFile,mkdir,readFile} from 'node:fs/promises';import {chromium} from '@playwright/test';
const out=process.env.TEST_OUTPUT_DIR||'evidence/frame-before';await mkdir(out,{recursive:true});let app,browser;const results=[];const delay=ms=>new Promise(r=>setTimeout(r,ms));
try{app=spawn(process.env.TEST_EXE,['--ui-preview'],{windowsHide:true,env:{...process.env,WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS:'--remote-debugging-port=9334',WEBVIEW2_USER_DATA_FOLDER:resolve(out,'webview-profile')}});for(let i=0;i<60;i++){try{browser=await chromium.connectOverCDP('http://127.0.0.1:9334');break}catch{await delay(300)}}if(!browser)throw Error('No preview');let p;for(let i=0;i<60;i++){p=browser.contexts().flatMap(c=>c.pages()).find(p=>p.url().includes('tauri.localhost')&&!p.url().includes('?'));if(p)break;await delay(200)}if(!p)throw Error('Main preview missing');await p.getByRole('heading',{name:'我的设备',exact:true}).waitFor();
const native=(action,point)=>{
 const args=['-NoProfile','-File','tests/native-input.ps1','-AppProcessId',String(app.pid),'-Action',action];
 if(point)args.push('-ClientX',String(point.x),'-ClientY',String(point.y));
 const r=spawnSync(process.env.TEST_POWERSHELL,args,{windowsHide:true,encoding:'utf8'});
 if(r.status)throw Error(r.stderr||r.stdout);if(r.stdout.trim())results.push(JSON.parse(r.stdout));
};
const clickControl=async(selector)=>{
 const point=await p.locator(selector).evaluate(e=>{const r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}});
 native('click',point);await delay(150);
};
for(const action of ['restore','minimize','restore','maxcycle','restore','drag','resize','close']){
 if(action!=='restore')await p.evaluate(()=>window.__TAURI_INTERNALS__.invoke('show_window',{label:'main'}));
 if(action==='drag'){
  const dom=await p.evaluate(()=>{const e=document.elementFromPoint(200,20);return {point:{x:200,y:20},dpr:devicePixelRatio,viewport:{width:innerWidth,height:innerHeight},element:e?.outerHTML.slice(0,350),dragRegion:e?.closest('[data-tauri-drag-region]')?.outerHTML.slice(0,250)??null,brandRect:document.querySelector('.brand')?.getBoundingClientRect().toJSON(),searchRect:document.querySelector('#setting-search')?.getBoundingClientRect().toJSON()}});
  results.push({action:'drag-dom',...dom});
  if(!dom.dragRegion)throw Error('Original caption whitespace is not a DOM drag region');
 }
 native(action);await delay(300);
 if(action==='drag'){
  await clickControl('#setting-search');
  if(!await p.locator('#setting-search').evaluate(e=>document.activeElement===e))throw Error('Native click did not focus the search control');
  await p.keyboard.type('延迟');
  if(await p.locator('#setting-search').inputValue()!=='延迟')throw Error('Search control cannot receive keyboard input');
  await p.keyboard.press('Control+A');await p.keyboard.press('Backspace');
  await clickControl('#settings');await p.getByRole('heading',{name:'偏好设置',exact:true}).waitFor();
  await clickControl('#device-page');await p.getByRole('heading',{name:'我的设备',exact:true}).waitFor();
  results.push({action:'controls-interactive',searchNativeFocus:true,searchKeyboard:true,settingsNativeClick:true,devicesNativeClick:true});
 }
}
const hidden=await p.evaluate(()=>window.__TAURI_INTERNALS__.invoke('plugin:window|is_visible',{label:'main'}).then(v=>!v));const closeDialog=await p.getByRole('button',{name:'取消',exact:true}).isVisible();results.push({hidden,closeDialog,processAlive:app.exitCode===null});
if(process.env.EXPECT_PASS==='1'){const actions=n=>results.filter(r=>r.action===n);if(!actions('minimize')[0]?.minimized||!actions('maxcycle')[0]?.passed||!hidden||closeDialog||app.exitCode!==null)throw Error('Caption button state regression');for(const n of ['drag','resize']){const r=actions(n)[0];if(n==='drag'?r.after.L===r.before.L:r.after.Rt-r.after.L===r.before.Rt-r.before.L)throw Error(n+' did not move');}results.push({passed:true});}
await p.evaluate(()=>window.__TAURI_INTERNALS__.invoke('show_window',{label:'main'}));await p.screenshot({path:out+'/after-clicks.png'});
}catch(e){results.push({error:String(e)});process.exitCode=1}finally{if(app&&app.exitCode===null)app.kill();await writeFile(out+'/input.json',JSON.stringify(results,null,2));await writeFile(out+'/binary.json',JSON.stringify({exe:process.env.TEST_EXE,sha256:createHash('sha256').update(await readFile(process.env.TEST_EXE)).digest('hex')}));console.log(JSON.stringify(results))}
