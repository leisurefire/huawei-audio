import {test,expect,type Page} from '@playwright/test';
import {readFileSync} from 'node:fs';
const {version}=JSON.parse(readFileSync(new URL('../src-tauri/tauri.conf.json',import.meta.url),'utf8'));

async function setup(page:Page,preview=false){
 await page.addInitScript(preview=>{
  const w=window as any;
  w.startup=false;w.startupCalls=[];w.failStartup=false;w.holdStartup=false;
  w.__TAURI_INTERNALS__={transformCallback:()=>1,invoke:async(command:string,args:any)=>{
   if(command==='preview_mode')return preview;
   if(command==='list_devices')return [];
   if(command==='device_events')return {events:[],cursor:0};
   if(command==='autostart_status')return w.startup;
   if(command==='set_autostart'){
    w.startupCalls.push(args.enabled);
    if(w.failStartup)throw Error('系统拒绝写入');
    if(w.holdStartup)await new Promise(resolve=>w.resolveStartup=resolve);
    w.startup=args.enabled;return w.startup;
   }
   return 1;
  }};
 },preview);
 await page.goto('/');await page.locator('#settings').click();
}

test('startup reads the OS setting, serializes writes, and refreshes external changes',async({page})=>{
 await setup(page);
 const toggle=page.getByRole('switch',{name:'开机自启',exact:true});
 await expect(toggle).toBeEnabled();await expect(toggle).not.toBeChecked();
 await expect(page.getByRole('button',{name:'退出耳畔',exact:true})).toHaveCount(0);
 await page.evaluate(()=>{(window as any).holdStartup=true});await toggle.click();
 await expect(toggle).toBeDisabled();
 await page.evaluate(()=>{const w=window as any;w.holdStartup=false;w.resolveStartup()});
 await expect(toggle).toBeEnabled();await expect(toggle).toBeChecked();
 await toggle.uncheck();await expect(toggle).toBeEnabled();await expect(toggle).not.toBeChecked();
 expect(await page.evaluate(()=>(window as any).startupCalls)).toEqual([true,false]);
 await page.evaluate(()=>{(window as any).startup=true;window.dispatchEvent(new Event('focus'))});
 await expect(toggle).toBeChecked();
});

test('failed writes show unknown state and retry reads actual state without writing again',async({page})=>{
 await setup(page);
 const toggle=page.getByRole('switch',{name:'开机自启',exact:true});
 await expect(toggle).toBeEnabled();await page.evaluate(()=>{(window as any).failStartup=true});
 await toggle.click();await expect(toggle).toBeDisabled();
 await expect(page.locator('section[aria-labelledby="startup-title"] [role=alert]')).toContainText('系统拒绝写入');
 await page.evaluate(()=>{const w=window as any;w.failStartup=false;w.startup=true});
 await page.locator('#startup-retry').click();await expect(toggle).toBeChecked();await expect(toggle).toBeEnabled();
 expect(await page.evaluate(()=>(window as any).startupCalls)).toEqual([true]);
});

test('preview shows the local version and keeps Windows actions unavailable',async({page})=>{
 await setup(page,true);
 await expect(page.getByRole('switch',{name:'开机自启',exact:true})).toBeDisabled();
 await expect(page.locator('.aside-bottom,#center,#quit')).toHaveCount(0);
 await page.locator('#about').click();
 await expect(page.locator('#app-version')).toHaveText(version);
 await expect(page.locator('#check-app-updates')).toBeDisabled();
 await expect(page.locator('#app-updates-status')).toHaveText('可在 Windows 版耳畔中检查更新');
 await expect(page.locator('#open-app-releases')).toHaveCount(0);
 expect(await page.evaluate(()=>(window as any).startupCalls)).toEqual([]);
});
