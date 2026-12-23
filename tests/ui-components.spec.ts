import {test,expect} from '@playwright/test';

test('repeated enhancement keeps one menu and one change without replacing consumer handlers',async({page})=>{
 await page.goto('/components.html');
 await page.evaluate(async()=>{
  const path='/src/components.ts';const {enhanceControls}=await import(path);
  const select=document.getElementById('select-default') as HTMLSelectElement;
  select.dataset.changes='0';select.onchange=()=>{select.dataset.changes=String(Number(select.dataset.changes)+1)};
  const range=document.querySelector('input[type=range]') as HTMLInputElement;
  range.dataset.inputs='0';range.oninput=()=>{range.dataset.inputs=String(Number(range.dataset.inputs)+1)};
  for(let i=0;i<5;i++)enhanceControls();
 });
 const select=page.locator('#select-default-trigger');await select.focus();await page.keyboard.press('Enter');
 await expect(page.locator('[popover].select-menu')).toHaveCount(1);
 await page.keyboard.press('End');await page.keyboard.press('Enter');
 await expect(page.locator('#select-default')).toHaveValue('音效 10');await expect(page.locator('#select-default')).toHaveAttribute('data-changes','1');
 await expect(page.locator('.select-control .select-control')).toHaveCount(0);
 const range=page.getByLabel('default示例音量',{exact:true});await range.focus();await page.keyboard.press('ArrowRight');
 await expect(range).toHaveAttribute('data-inputs','1');await expect(range).toHaveCSS('--range-fill','61%');
});

test('retained controls sync refreshed options, close stale menus and release detached triggers',async({page})=>{
 await page.goto('/components.html');const select=page.locator('#select-default-trigger');await select.click();
 await page.evaluate(async()=>{
  const path='/src/components.ts';const {enhanceControls}=await import(path);
  const select=document.getElementById('select-default') as HTMLSelectElement;
  select.replaceChildren(new Option('设备新选项','new',true,true));enhanceControls();
 });
 await expect(select).toHaveAttribute('aria-expanded','false');await expect(select).toBeFocused();
 await expect(page.locator('#select-default-trigger .select-value')).toHaveText('设备新选项');
 await select.click();await expect(page.locator('[popover].select-menu [role=option]')).toHaveCount(1);
 await page.evaluate(async()=>{
  document.getElementById('select-default')!.parentElement!.remove();
  const path='/src/components.ts';const {enhanceControls}=await import(path);enhanceControls();
 });
 await expect(page.locator('[popover].select-menu')).toHaveCount(0);
});

test('empty and disabled-only menus never commit or expose an invalid active descendant',async({page})=>{
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await page.goto('/components.html');
 for(const disabledOnly of [false,true]){
  await page.evaluate(async disabledOnly=>{
   const select=document.getElementById('select-default') as HTMLSelectElement;
   select.replaceChildren();select.dataset.changes='0';select.onchange=()=>{select.dataset.changes='1'};
   if(disabledOnly){const option=new Option('不可用','disabled');option.disabled=true;select.append(option)}
   const path='/src/components.ts';const {enhanceControls}=await import(path);enhanceControls();
  },disabledOnly);
  const select=page.locator('#select-default-trigger');await select.focus();await page.keyboard.press('Enter');
  await page.keyboard.press('End');await page.keyboard.press('Enter');
  await expect(select).not.toHaveAttribute('aria-activedescendant',/.+/);
  await expect(page.locator('#select-default')).toHaveAttribute('data-changes','0');await page.keyboard.press('Escape');
 }
 expect(errors).toEqual([]);
});

test('shared setting labels toggle once and switch dimensions match the review and product',async({page})=>{
 await page.clock.install();await page.goto('/components.html');
 const review=page.getByRole('switch',{name:'default连接提醒',exact:true});
 const geometry=await review.evaluate(e=>({width:getComputedStyle(e).width,height:getComputedStyle(e).height}));
 await page.goto('/?demo=1&device=freeclip');await page.clock.fastForward(60001);
 const toggle=page.locator('#feature-auto_pause');await expect(toggle).toBeChecked();
 await page.locator('label[for="feature-auto_pause"] .feature-label').click();await expect(toggle).not.toBeChecked();
 expect(await toggle.evaluate(e=>({width:getComputedStyle(e).width,height:getComputedStyle(e).height}))).toEqual(geometry);
 await page.locator('#settings').click();const pref=page.locator('#notification-pref-connected');
 await expect(pref).toBeChecked();await page.locator('label[for="notification-pref-connected"] .feature-label').click();await expect(pref).not.toBeChecked();
});

test('segment enhancement composes with consumer handlers and skips disabled choices',async({page})=>{
 await page.goto('/components.html');
 await page.evaluate(async()=>{
  const group=document.querySelector('#actions .segmented') as HTMLElement;
  group.id='segment-fixture';group.dataset.keys='0';group.dataset.clicks='0';
  group.onkeydown=()=>{group.dataset.keys=String(Number(group.dataset.keys)+1)};
  group.addEventListener('click',()=>{group.dataset.clicks=String(Number(group.dataset.clicks)+1)});
  const disabled=document.createElement('button');disabled.dataset.segment='';disabled.disabled=true;disabled.textContent='不可用';group.insertBefore(disabled,group.lastElementChild);
  const path='/src/components.ts';const {enhanceControls}=await import(path);
  for(let i=0;i<5;i++)enhanceControls(document.getElementById('actions'));
 });
 const group=page.locator('#segment-fixture');await group.getByRole('button',{name:'输出'}).focus();
 await page.keyboard.press('ArrowRight');await expect(group.getByRole('button',{name:'输入'})).toBeFocused();
 await expect(group).toHaveAttribute('data-keys','1');await expect(group).toHaveAttribute('data-clicks','1');
 await page.keyboard.press('Home');await expect(group.getByRole('button',{name:'输出'})).toBeFocused();
 await expect(group).toHaveAttribute('data-keys','2');await expect(group).toHaveAttribute('data-clicks','2');
});

test('setting labels and Windows picker shortcuts use only the custom menu',async({page})=>{
 await page.goto('/components.html');
 const native=page.locator('#review-sound');
 const trigger=page.locator('#review-sound-trigger');
 await expect(native).toBeHidden();
 await page.locator('label[for="review-sound-trigger"] .line-copy').click();
 await expect(trigger).toBeFocused();
 await expect(trigger).toHaveAttribute('aria-expanded','true');
 await trigger.press('Escape');
 for(const key of ['F4','Alt+ArrowDown']){
  await trigger.press(key);
  await expect(page.locator('[popover].select-menu')).toHaveCount(1);
  await trigger.press('Escape');
  await expect(trigger).toBeFocused();
 }
});
