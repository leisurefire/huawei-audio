import {test,expect} from '@playwright/test';

test('a menu closes without committing when its trigger scrolls out of its container',async({page})=>{
 await page.clock.install();await page.emulateMedia({reducedMotion:'reduce'});
 await page.setViewportSize({width:740,height:620});await page.goto('/?demo=1&device=freeclip');await page.clock.fastForward(60001);
 const select=page.locator('#eq-select-trigger');await select.click();await page.keyboard.press('End');
 await page.locator('#desktop-scroll').evaluate(e=>e.scrollTop=e.scrollHeight);
 await expect(page.locator('.select-menu')).toHaveCount(0);await expect(select).toHaveAttribute('aria-expanded','false');
 await expect(select.locator('..').locator('select')).toHaveValue('1');
 await select.click();await expect(page.locator('.select-menu')).toBeVisible();await page.keyboard.press('Escape');
 await expect(select).toBeFocused();
});

for(const theme of ['light','dark'] as const){
 test(`${theme}: long menus fit above and below their trigger in a narrow window`,async({page})=>{
  await page.setViewportSize({width:360,height:420});
  await page.emulateMedia({reducedMotion:'reduce',colorScheme:theme});
  await page.goto('/components.html');await page.locator('#'+theme).click();
  await page.evaluate(async()=>{
   const host=document.createElement('div');host.id='menu-fixture';
   host.style.cssText='position:fixed;bottom:20px;right:16px;width:180px;z-index:20';
   const select=document.createElement('select');select.id='long-select';select.setAttribute('aria-label','长选项');
   for(let i=0;i<16;i++)select.add(new Option(i===0?'默认':`选项 ${i}：用于验证较长设备名称在窄窗口中的完整显示`,String(i)));
   host.append(select);document.body.replaceChildren(host);
   const path='/src/components.ts';const {enhanceControls}=await import(path);enhanceControls();
  });
  const select=page.locator('#long-select-trigger'),menu=page.locator('.select-menu');
  for(const side of ['above','below']){
   await select.focus();await page.keyboard.press('Enter');
   await expect(menu).toHaveAttribute('data-side',side);
   const trigger=await select.boundingBox(),bounds=await menu.boundingBox();
   expect(bounds!.x).toBeGreaterThanOrEqual(12);expect(bounds!.x+bounds!.width).toBeLessThanOrEqual(348);
   expect(bounds!.y).toBeGreaterThanOrEqual(12);expect(bounds!.y+bounds!.height).toBeLessThanOrEqual(408);
   if(side==='above')expect(bounds!.y+bounds!.height).toBeLessThan(trigger!.y);
   else expect(bounds!.y).toBeGreaterThan(trigger!.y+trigger!.height);
   expect(await menu.evaluate(e=>e.scrollWidth<=e.clientWidth)).toBe(true);
   await page.keyboard.press('ArrowDown');
   await expect(menu.locator('[aria-selected=true]')).toHaveText('默认');
   await expect(menu.locator('.is-active')).toContainText('选项 1：');
   const colors=await menu.evaluate(e=>({selected:getComputedStyle(e.querySelector('[aria-selected=true]')!).backgroundColor,active:getComputedStyle(e.querySelector('.is-active')!).backgroundColor}));
   expect(colors.selected).not.toBe(colors.active);
   await page.keyboard.press('End');await expect(menu.locator('.is-active')).toContainText('选项 15：');
   expect(await menu.evaluate(e=>e.scrollTop)).toBeGreaterThan(0);
   await page.keyboard.press('Escape');await expect(select.locator('..').locator('select')).toHaveValue('0');await expect(select).toBeFocused();
   await page.locator('#menu-fixture').evaluate(e=>{e.style.bottom='auto';e.style.top='20px'});
  }
 });
}
