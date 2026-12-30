import {test,expect,type Page} from '@playwright/test';

const clip={id:'AABBCCDDEEFF',name:'HUAWEI FreeClip',kind:'freeclip',connected:false};
async function setup(page:Page,paired=false){
 await page.clock.install();
 await page.addInitScript(({clip,paired})=>{
  const w=window as any,callbacks=new Map<number,Function>(),handlers=new Map<string,number>();
  let seq=0;
  w.rows=paired?[clip]:[];w.commands=[];
  w.publish=(rows:unknown[])=>{w.rows=rows;callbacks.get(handlers.get('devices')!)?.({payload:{Ok:rows}})};
  w.__TAURI_INTERNALS__={
   transformCallback:(f:Function)=>{callbacks.set(++seq,f);return seq},
   invoke:async(cmd:string,args:any)=>{
    if(cmd==='preview_mode')return false;
    if(cmd==='plugin:event|listen'){handlers.set(args.event,args.handler);return 1}
    if(cmd==='list_devices')return structuredClone(w.rows);
    if(cmd==='device_events')return {cursor:0,events:[]};
    if(cmd==='diagnostic_status')return {enabled:false,directory:'Test',bytes:0,maxBytes:3145728,lastError:null};
    if(cmd==='check_app_update'){
     w.commands.push(cmd);
     return new Promise((resolve,reject)=>{w.release=resolve;w.fail=reject});
    }
    if(cmd==='connect_device'){w.commands.push([cmd,args.id]);return}
    if(cmd==='open_bluetooth_settings'||cmd==='open_app_releases'){
     w.commands.push(cmd);if(w.blocked)throw 'open-failed';return;
    }
    if(cmd==='read_device')throw 'test device';
    if(cmd==='update_notification')return [];
    return false;
   }
  };
 },{clip,paired});
 await page.goto('/');
 await expect(page.locator('.empty-devices,.device-summary')).toBeVisible();
}

test('local diagnostic details stay open during status and release checks',async({page})=>{
 await setup(page);
 await page.locator('#about').click();
 const details=page.locator('#diagnostics-details');
 await expect(details.locator('.diagnostic-path')).toBeHidden();
 await details.locator('summary').click();
 await expect(details).toContainText('3 MiB');
 await page.locator('#diagnostics-refresh').click();
 await expect(details.locator('.diagnostic-path')).toHaveText('Test');
 await page.locator('#check-app-updates').click();
 await page.locator('#catalog-search').fill('freeclip');
 await page.evaluate(()=>(window as any).release('v0.1.0'));
 await expect(page.locator('#check-app-updates')).toBeEnabled();
 await expect(page.locator('#catalog-search')).toBeFocused();
 await expect(page.locator('#catalog-search')).toHaveValue('freeclip');
 await expect(details.locator('.diagnostic-path')).toBeVisible();
});

test('updates require an explicit click, keep one request and offer a release link after errors',async({page})=>{
 await setup(page);
 await page.locator('#about').click();
 const check=page.locator('#check-app-updates'),status=page.locator('#app-updates-status');
 expect(await page.evaluate(()=>(window as any).commands)).toEqual([]);
 await check.click();await expect(check).toBeDisabled();await expect(check).toHaveAttribute('aria-busy','true');
 await page.evaluate(()=>(window as any).release('v13.0.0'));
 await expect(status).toHaveText('发现新版本 13.0.0');await expect(check).toBeEnabled();
 await page.locator('#open-app-releases').click();
 await check.click();await page.evaluate(()=>(window as any).fail('network'));
 await expect(status).toContainText('检查更新失败');
 await page.evaluate(()=>{(window as any).blocked=true});
 await page.locator('#open-app-releases').click();await expect(page.getByRole('alert')).toContainText('github.com/leisurefire/huawei-audio/releases');
 await check.click();await page.locator('#device-page').click();
 await page.evaluate(()=>(window as any).fail('limited'));
 await expect(page.locator('#app-updates-status')).toHaveCount(0);
 await page.locator('#about').click();await expect(status).toContainText('请求较多');
 expect(await page.evaluate(()=>(window as any).commands)).toEqual(['check_app_update','open_app_releases','check_app_update','open_app_releases','check_app_update']);
});

test('start with Windows pairing, then allow one reconnect and wait for device confirmation',async({page})=>{
 await setup(page);
 await page.locator('#open-bluetooth').click();
 await page.evaluate(d=>(window as any).publish([d]),clip);
 await expect(page.locator('#connect-product')).toHaveCount(0);
 await expect(page.locator('#open-bluetooth')).toBeVisible();
 await page.evaluate(d=>(window as any).publish([{...d,connected:true}]),clip);
 await expect(page.locator('#open-bluetooth')).toHaveCount(0);
 await page.evaluate(d=>(window as any).publish([d]),clip);
 const connect=page.locator('#connect-product');
 await connect.click();await expect(connect).toBeDisabled();await expect(connect).toHaveAttribute('aria-busy','true');
 await page.clock.fastForward(20001);
 await expect(page.locator('#device-error')).toContainText('连接 HUAWEI FreeClip 超时');
 await expect(connect).toBeEnabled();await connect.click();
 await page.evaluate(d=>(window as any).publish([{...d,connected:true}]),clip);
 await expect(connect).toHaveCount(0);await expect(page.locator('.device-summary')).toContainText('已连接');
 expect(await page.evaluate(()=>(window as any).commands)).toEqual(['open_bluetooth_settings',['connect_device',clip.id],['connect_device',clip.id]]);
});
