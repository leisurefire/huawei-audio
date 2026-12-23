import {test,expect} from '@playwright/test';

for(const theme of ['light','dark'] as const)test(`shared loading, feedback and menu states: ${theme}`,async({page},info)=>{
 await page.emulateMedia({colorScheme:theme});
 await page.setViewportSize({width:1440,height:1100});
 await page.goto('/components.html');await page.locator('#'+theme).click();
 const tokens=await page.evaluate(()=>{
  const s=getComputedStyle(document.documentElement);
  return ['--text','--loading-color','--loading-opacity','--alert','--critical','--floating-surface'].map(k=>s.getPropertyValue(k).trim());
 });
 await page.evaluate(()=>document.documentElement.dataset.theme='system');
 expect(await page.evaluate(()=>{const s=getComputedStyle(document.documentElement);return ['--text','--loading-color','--loading-opacity','--alert','--critical','--floating-surface'].map(k=>s.getPropertyValue(k).trim())})).toEqual(tokens);
 const rings=page.locator('#loading .star-ring');expect(await rings.count()).toBe(4);
 for(const ring of await rings.all()){
  const state=await ring.evaluate(e=>{
   const css=getComputedStyle(e),track=getComputedStyle(e.querySelector('.star-ring-track')!),path=e.querySelector('.star-ring-trail')!;
   return {size:css.width,stroke:track.strokeWidth,fg:css.color,alpha:css.opacity,samples:e.querySelectorAll('.star-ring-sample').length,primary:!!e.closest('button.primary'),parentAlpha:e.closest('button')?getComputedStyle(e.closest('button')!).opacity:'1',path:getComputedStyle(path).d};
  });
  expect(state.samples).toBe(20);expect(state.path).toContain('path(');expect(state.parentAlpha).toBe('1');
  expect(state.stroke).toBe(({'20px':'1.31px','36px':'1.83px','72px':'2.6px'} as Record<string,string>)[state.size]);
  expect(state.fg).toBe(state.primary||theme==='dark'?'rgb(255, 255, 255)':'rgb(102, 102, 102)');
 }
 await page.locator('#loading').screenshot({path:info.outputPath(`loading-${theme}.png`)});
 const warning=page.locator('#content .banner[data-tone=warning]');
 const error=page.locator('#content .error');
 await expect(warning.locator('.feedback-icon')).toHaveCount(1);await expect(error.locator('.feedback-icon')).toHaveCount(1);
 expect(await warning.locator('.feedback-icon').evaluate(e=>getComputedStyle(e).color)).toBe(theme==='dark'?'rgb(219, 107, 66)':'rgb(237, 111, 33)');
 expect(await error.locator('.feedback-icon').evaluate(e=>getComputedStyle(e).color)).toBe(theme==='dark'?'rgb(217, 72, 56)':'rgb(232, 64, 38)');
 await page.locator('#content').screenshot({path:info.outputPath(`feedback-${theme}.png`)});
 const select=page.locator('#review-sound-trigger');await select.click();
 const menu=page.locator('[popover].select-menu');await expect(menu).toBeVisible();
 await menu.evaluate(e=>e.getAnimations().forEach(a=>a.finish()));
 const bounds=await menu.boundingBox(),anchor=await select.boundingBox();
 expect(bounds!.x).toBeCloseTo(anchor!.x,0);expect(bounds!.width).toBeGreaterThanOrEqual(224);
 expect(bounds!.y).toBeCloseTo(anchor!.y+anchor!.height+8,0);
 await menu.getByRole('option',{name:'清晰人声',exact:true}).hover();
 await expect(menu).toHaveAttribute('data-input','pointer');
 expect(await menu.locator('.is-active').evaluate(e=>getComputedStyle(e).outlineStyle)).toBe('none');
 await page.keyboard.press('Home');await expect(menu).toHaveAttribute('data-input','keyboard');
 expect(await menu.locator('.is-active').evaluate(e=>getComputedStyle(e).outlineStyle)).toBe('solid');
 await menu.screenshot({path:info.outputPath(`menu-${theme}.png`)});
 await page.keyboard.press('Escape');await expect(select).toBeFocused();
});
