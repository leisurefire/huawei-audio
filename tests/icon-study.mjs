import {chromium} from '@playwright/test';
import {mkdir,access} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {glyph,iconNames} from '../src/icons.ts';
const output=process.argv[2];
if(!output)throw Error('Usage: node tests/icon-study.mjs <run directory with manifest.json>');
const dir=resolve(output);await access(join(dir,'manifest.json'));await mkdir(dir,{recursive:true});
const browser=await chromium.launch({channel:process.env.TEST_BROWSER||'chrome'});
try{const page=await browser.newPage({viewport:{width:1440,height:1000},deviceScaleFactor:1});
 for(const theme of ['light','dark','selected','disabled']){
 await page.setContent(`<style>*{box-sizing:border-box}body{font:14px 'Segoe UI','Microsoft YaHei UI';margin:24px;background:#f3f3f5;color:#17181c}main{display:grid;grid-template-columns:repeat(8,1fr);gap:12px}article{padding:16px 8px;border-radius:12px;background:white;text-align:center}.dark article{background:#25262c;color:#f0f1f5}.selected article{background:#0957f6;color:white}.disabled svg{opacity:.43}.sizes{display:flex;align-items:center;justify-content:center;gap:12px;height:64px}label{font-size:12px;display:block;margin-top:8px}</style><h1>原创 SVG · ${theme}</h1><p>${iconNames.length} 枚图标 · 16 / 20 / 24 / 32px</p><main class="${theme}">${iconNames.map(name=>`<article><div class="sizes">${[16,20,24,32].map(size=>glyph(name).replace('class="ui-icon"',`style="width:${size}px;height:${size}px;flex:none"`)).join('')}</div><label>${name}</label></article>`).join('')}</main>`);
 await page.screenshot({path:join(dir,`icon-study-${theme}.png`),fullPage:true});
 }
}finally{await browser.close()}
