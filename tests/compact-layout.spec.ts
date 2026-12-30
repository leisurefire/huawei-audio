import {test,expect} from '@playwright/test';

test.use({locale:'en'});

test('English presets follow device order and keep icons aligned in Control Center',async({page},info)=>{
 await page.goto('/?demo=1&device=freeclip');
 const order=await page.locator('#eq-select option').evaluateAll(rows=>rows.map(row=>(row as HTMLOptionElement).value));
 expect(order).toEqual(['1','10','3','9']);
 await page.setViewportSize({width:420,height:640});
 await page.goto('/?demo=1&device=freeclip&panel=1');
 const controls=page.locator('.eq-options button');
 await expect(controls).toHaveCount(4);
 expect(await controls.evaluateAll(items=>items.map(item=>item.getAttribute('data-eq')))).toEqual(order);
 await expect(controls.nth(1)).toHaveAccessibleName('Preset 10');
 const heights=await controls.locator('svg').evaluateAll(icons=>icons.map(i=>i.getBoundingClientRect().top));
 expect(Math.max(...heights)-Math.min(...heights)).toBeLessThan(1);
 await controls.nth(1).click();
 await expect(controls.nth(1)).toHaveAttribute('aria-pressed','true');
 expect(await page.locator('main').evaluate(el=>el.scrollWidth-el.clientWidth)).toBe(0);
 await page.screenshot({path:info.outputPath('control-center-en.png')});
});

test('the empty library opens a focused, usable product search at minimum window size',async({page})=>{
 await page.setViewportSize({width:740,height:620});
 await page.goto('/');
 await page.evaluate(()=>document.documentElement.dataset.nativeFrame='true');
 await page.locator('#browse-products').click();
 await expect(page.locator('#catalog-search')).toBeFocused();
 await expect(page.locator('#catalog-search')).toBeInViewport({ratio:1});
 await page.locator('#settings').click();
 const input=page.locator('#setting-search');
 await expect(input).toHaveAttribute('aria-keyshortcuts','Control+f');
 const box=(await input.boundingBox())!;
 expect(box.width).toBeGreaterThan(120);
 expect(box.x+box.width).toBeLessThanOrEqual(740-138);
 expect(await page.evaluate(()=>document.documentElement.scrollHeight)).toBe(620);
});
