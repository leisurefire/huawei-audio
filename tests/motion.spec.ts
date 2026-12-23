import {test,expect} from '@playwright/test';
test.beforeEach(async({page})=>{await page.clock.install()});

test('menu motion keeps keyboard commit single and retires interrupted popovers',async({page})=>{
 await page.goto('/?demo=1&device=freeclip');
 const select=page.locator('#eq-select-trigger');await select.focus();
 await page.keyboard.press('Enter');await page.keyboard.press('Escape');await page.keyboard.press('Enter');
 await expect(page.locator('.select-menu')).toHaveCount(1);
 await page.keyboard.press('End');await page.keyboard.press('Enter');
 await expect(select.locator('..').locator('select')).toHaveValue('9');await expect(select).toBeFocused();
 await expect(page.locator('.select-menu,.select-menu-exit')).toHaveCount(0);
});

test('device sheet motion survives background renders and restores focus on dismissal',async({page})=>{
 await page.goto('/?demo=1&device=freeclip');await page.clock.fastForward(60001);
 const card=page.locator('[data-open-peer]').first();await card.click();
 const dialog=page.locator('#peer-dialog');const node=await dialog.elementHandle();
 await expect.poll(()=>dialog.evaluate(e=>e.getAnimations().length)).toBe(0);
 await page.evaluate(()=>{for(let i=0;i<5;i++)window.dispatchEvent(new StorageEvent('storage'))});
 expect(await page.evaluate(old=>old===document.querySelector('#peer-dialog'),node)).toBe(true);
 expect(await dialog.evaluate(e=>e.getAnimations().length)).toBe(0);
 await page.keyboard.press('Escape');await page.keyboard.press('Escape');
 await expect(dialog).toHaveCount(0);await expect(card).toBeFocused();
});

test('reduced motion removes spatial animations including an in-flight menu',async({page})=>{
 await page.goto('/?demo=1&device=freeclip');await page.clock.fastForward(60001);
 await page.locator('#eq-select-trigger').click();
 await page.emulateMedia({reducedMotion:'reduce'});
 await expect.poll(()=>page.locator('.select-menu').evaluate(e=>e.getAnimations().length)).toBe(0);
 await page.keyboard.press('Escape');await expect(page.locator('.select-menu-exit')).toHaveCount(0);
 await page.locator('[data-open-peer]').first().click();
 expect(await page.locator('#peer-dialog').evaluate(e=>e.getAnimations({subtree:true}).length)).toBe(0);
 await page.keyboard.press('Escape');await expect(page.locator('#peer-dialog')).toHaveCount(0);
});
