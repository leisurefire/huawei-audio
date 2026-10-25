import {test,expect} from '@playwright/test';

test('sidebar switches real device pages and keeps one selected destination',async({page})=>{
 await page.goto('/?demo=1&device=freeclip');
 await expect(page.locator('#nav-sound,#nav-gesture,#nav-connect,.device-picker')).toHaveCount(0);
 await page.locator('#settings').click();
 const studio=page.locator('.sidebar-devices [data-device]').filter({hasText:'FreeBuds Studio'});
 await studio.click();await expect(studio).toBeFocused();
 await expect(studio).toHaveAttribute('aria-current','page');
 await expect(page.locator('.nav.active')).toHaveCount(1);
 await expect(page.locator('.summary-card h2')).toContainText('FreeBuds Studio');
 await expect(page.locator('#module-sound #studio-mode')).toBeVisible();
 await page.evaluate(()=>window.dispatchEvent(new StorageEvent('storage')));
 await expect(studio).toHaveAttribute('aria-current','page');
 await page.locator('#about').click();await expect(page.locator('#about')).toHaveAttribute('aria-current','page');
 await expect(page.locator('.sidebar-devices .active')).toHaveCount(0);
});

test('device search preserves the overview and exposes an empty result',async({page})=>{
 await page.goto('/?demo=1&device=studio');
 await page.locator('#setting-search').fill('噪声');
 await expect(page.locator('.summary-card')).toBeVisible();
 await expect(page.locator('.noise-control')).toBeVisible();
 await expect(page.locator('#module-interaction')).toBeHidden();
 await page.locator('#setting-search').fill('不存在的设置');
 await expect(page.locator('#setting-search-empty')).toBeVisible();
 await page.locator('#setting-search').fill('');
 await expect(page.locator('#setting-search-empty')).toBeHidden();
 await expect(page.locator('#module-interaction')).toBeVisible();
});
