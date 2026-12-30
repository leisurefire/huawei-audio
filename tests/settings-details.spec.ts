import {test,expect} from '@playwright/test';

test('auto pause labels toggle the matching device control and preferences describe notifications',async({page})=>{
 await page.clock.install();
 for(const [kind,id] of [['freeclip','feature-auto_pause'],['studio','studio-auto_pause'],['buds7','supported-auto_pause']]){
  await page.goto(`/?demo=1&device=${kind}`);await page.clock.fastForward(60001);
  const toggle=page.locator('#'+id);
  await expect(toggle).toHaveAccessibleName('摘下自动暂停');
  await expect(toggle).toBeChecked();
  await page.locator(`label[for="${id}"] .feature-label`).click();
  await expect(toggle).not.toBeChecked();
 }
 await page.locator('#settings').click();
 await expect(page.locator('#notification-pref-low')).toHaveAccessibleDescription('耳机或充电盒电量不高于 20% 时提醒');
 await expect(page.locator('#general-settings .preference-item')).toHaveCount(3);
});

test('preference and about navigation start at the top after a long device page',async({page})=>{
 await page.clock.install();await page.goto('/?demo=1&device=freeclip');await page.clock.fastForward(60001);
 const scroller=page.locator('#desktop-scroll');
 const deviceStyle=await page.locator('.device-module .setting-description').first().evaluate(e=>({size:getComputedStyle(e).fontSize,line:getComputedStyle(e).lineHeight}));
 await scroller.evaluate(e=>e.scrollTop=e.scrollHeight);
 expect(await scroller.evaluate(e=>e.scrollTop)).toBeGreaterThan(0);
 await page.locator('#settings').click();
 await expect(scroller).toHaveJSProperty('scrollTop',0);
 await expect(page.locator('h1')).toHaveText('偏好设置');
 expect(await page.locator('#notification-pref-low-description').evaluate(e=>({size:getComputedStyle(e).fontSize,line:getComputedStyle(e).lineHeight}))).toEqual(deviceStyle);
 await scroller.evaluate(e=>e.scrollTop=e.scrollHeight);
 await page.locator('#about').click();await expect(scroller).toHaveJSProperty('scrollTop',0);
 await expect(page.locator('h1')).toHaveText('关于耳畔');
 await scroller.evaluate(e=>e.scrollTop=e.scrollHeight);
 await page.locator('#device-page').click();await expect(scroller).toHaveJSProperty('scrollTop',0);
 await expect(page.locator('h1')).toHaveText('我的设备');
});

test('unread peer switches retain their trailing alignment and cannot be toggled',async({page})=>{
 await page.clock.install();await page.goto('/?demo=1&device=freeclip');await page.clock.fastForward(60001);
 await page.locator('#peer-card-001122334466').click();
 const switches=page.getByRole('dialog').getByRole('switch');await expect(switches).toHaveCount(2);
 for(const toggle of await switches.all()){
  await expect(toggle).toBeDisabled();
  const bounds=await toggle.evaluate(e=>({right:e.getBoundingClientRect().right,rowRight:e.closest('.feature-row')!.getBoundingClientRect().right}));
  expect(Math.abs(bounds.right-bounds.rowRight)).toBeLessThanOrEqual(1);
 }
 await expect(page.locator('.sheet-options .switch-status')).toHaveText(['未读取','未读取']);
});
