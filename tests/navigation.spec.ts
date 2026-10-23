import {test,expect} from '@playwright/test';

for(const [kind,target] of [['freeclip','#eq-select'],['studio','#studio-mode'],['buds7','#supported-sound']]){
 test(`${kind}: sound navigation places its card below the sticky title and preserves keyboard focus`,async({page})=>{
  await page.clock.install();await page.goto(`/?demo=1&device=${kind}`);await page.clock.fastForward(60001);
  const nav=page.locator('#nav-sound');await nav.click();
  await expect(nav).toBeFocused();await expect(nav).toHaveAttribute('aria-current','page');
  await expect(page.locator('main>header h1')).toHaveText('声音与音效');
  const position=await page.locator(target).evaluate(element=>({
   top:element.closest('.card')!.getBoundingClientRect().top,
   headerBottom:document.querySelector('main>header')!.getBoundingClientRect().bottom,
  }));
  expect(position.top).toBeGreaterThanOrEqual(position.headerBottom);
  expect(position.top-position.headerBottom).toBeLessThanOrEqual(32);
 });
}
