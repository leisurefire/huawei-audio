import {test,expect} from '@playwright/test';

for(const kind of ['freeclip','studio'])test(`${kind}: confirmation preserves safe keyboard focus through background updates`,async({page})=>{
 await page.clock.install();await page.emulateMedia({reducedMotion:'reduce'});
 await page.goto(`/?demo=1&device=${kind}`);await page.clock.fastForward(60001);
 const card=page.locator('[data-open-peer]').first();await card.click();
 await page.locator('#peer-delete').focus();await page.keyboard.press('Enter');
 await expect(page.locator('#peer-delete-cancel')).toBeFocused();
 await expect(page.getByRole('dialog')).toHaveAccessibleDescription('取消配对后，需要重新配对才能连接。');
 await page.evaluate(()=>window.dispatchEvent(new StorageEvent('storage')));
 await expect(page.locator('#peer-delete-cancel')).toBeFocused();
 await page.keyboard.press('Enter');await expect(page.locator('#peer-delete')).toBeFocused();
 await expect(page.getByRole('dialog')).not.toHaveAttribute('aria-describedby',/.+/);
 await page.keyboard.press('Escape');await expect(card).toBeFocused();
 await expect(page.locator('[data-open-peer]')).toHaveCount(kind==='freeclip'?2:1);
});

for(const theme of ['light','dark'] as const)test(`${theme}: a short window retains the sheet heading while its body scrolls`,async({page})=>{
 await page.clock.install();await page.emulateMedia({colorScheme:theme,reducedMotion:'reduce'});
 await page.setViewportSize({width:420,height:360});
 await page.goto('/?demo=1&device=studio&panel=1');await page.clock.fastForward(60001);
 await page.locator('[data-open-peer]').first().click();
 const name='长名称电脑 · '+('完整设备名称与音频设备 '.repeat(12));
 await page.locator('#peer-title').evaluate((e,name)=>{e.textContent=name;e.setAttribute('title',name)},name);
 await expect(page.getByRole('dialog')).toHaveAccessibleName(name);
 const box=await page.getByRole('dialog').boundingBox();
 expect(box!.x).toBeGreaterThanOrEqual(12);expect(box!.x+box!.width).toBeLessThanOrEqual(408);
 expect(box!.y).toBeGreaterThanOrEqual(12);expect(box!.y+box!.height).toBeLessThanOrEqual(348);
 const closeBefore=await page.locator('#peer-close').boundingBox();
 await page.locator('.sheet-body').evaluate(e=>e.scrollTop=e.scrollHeight);
 expect(await page.locator('.sheet-body').evaluate(e=>e.scrollTop)).toBeGreaterThan(0);
 expect(await page.locator('#peer-close').boundingBox()).toEqual(closeBefore);
 const actions=await page.locator('#peer-delete').boundingBox();expect(actions!.y+actions!.height).toBeLessThanOrEqual(box!.y+box!.height);
 await page.locator('#peer-delete').click();await expect(page.locator('#peer-delete-cancel')).toBeFocused();
 await page.keyboard.press('Enter');await expect(page.locator('#peer-delete')).toBeFocused();
 const returnedAction=await page.locator('#peer-delete').boundingBox();
 expect(returnedAction!.y+returnedAction!.height).toBeLessThanOrEqual(348);
 await page.keyboard.press('Escape');await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('dark theme uses readable destructive text and updates an open dialog without rebuilding it',async({page})=>{
 await page.clock.install();await page.emulateMedia({colorScheme:'light',reducedMotion:'reduce'});
 await page.goto('/?demo=1&device=studio');await page.clock.fastForward(60001);
 await page.locator('[data-open-peer]').first().click();const node=await page.getByRole('dialog').elementHandle();
 const lightColor=await page.locator('#peer-delete').evaluate(e=>getComputedStyle(e).color);
 await page.emulateMedia({colorScheme:'dark'});
 expect(await page.evaluate(old=>old===document.getElementById('peer-dialog'),node)).toBe(true);
 const darkColor=await page.locator('#peer-delete').evaluate(e=>getComputedStyle(e).color);expect(darkColor).not.toBe(lightColor);
 const contrast=await page.locator('#peer-delete').evaluate(e=>{
  const parse=(s:string)=>{const values=s.match(/[\d.]+/g)!.map(Number);return [...values.slice(0,3),values[3]??1]};
  const blend=(a:number[],b:number[])=>a.slice(0,3).map((v,i)=>v*a[3]+b[i]*(1-a[3]));
  let bg=[255,255,255];const ancestors:Element[]=[];for(let p:Element|null=e;p;p=p.parentElement)ancestors.unshift(p);
  for(const p of ancestors)bg=blend(parse(getComputedStyle(p).backgroundColor),bg);
  const fg=blend(parse(getComputedStyle(e).color),bg);
  const luminance=(rgb:number[])=>rgb.map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((n,v,i)=>n+v*[.2126,.7152,.0722][i],0);
  const a=luminance(fg),b=luminance(bg);return (Math.max(a,b)+.05)/(Math.min(a,b)+.05);
 });
 expect(contrast).toBeGreaterThanOrEqual(4.5);
 await page.emulateMedia({colorScheme:'light'});await expect(page.locator('#peer-delete')).toHaveCSS('color',lightColor);
 await expect(page.locator('#peer-close')).toBeFocused();
});
