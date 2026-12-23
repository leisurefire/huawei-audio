import {t} from './i18n.ts';
import {enhanceControls} from './components';
import {glyph,type IconName} from './icons';
export function decorate(){
 enhanceControls();
 const buttons:Record<string,IconName>={ 'device-page':'headphones',settings:'settings',about:'info',center:'control_center',close:'close',scan:'refresh','scan-empty':'refresh',read:'refresh','eq-1':'sliders','eq-9':'voice',dismiss:'close','clear-error':'check','cancel-close':'close',hide:'tray',quit:'power','exit-options':'power','simulate-connect':'bluetooth','simulate-low':'battery','simulate-fail':'warning'};
 for(const [id,name] of Object.entries(buttons)){const b=document.getElementById(id);if(!b)continue;const clean=b.innerHTML.replace(/[◉⚙↗↻×]/g,'').replace(/&nbsp;/g,'').trim();if(clean!==b.innerHTML)b.innerHTML=clean;if(!b.querySelector('.star-ring,:scope > .ui-icon'))b.insertAdjacentHTML('afterbegin',glyph(name));if(id==='close')b.classList.add('icon-button');}
 const brand=document.querySelector('.brand');if(brand&&!brand.querySelector('.brand-icon'))brand.innerHTML=`<img class="brand-icon" src="/brand-icon.png" width="32" height="32" alt=""><span>${t('decorate.e06ddf8080')}</span>`;
 document.querySelectorAll('.batteries>div>span').forEach((el,i)=>el.insertAdjacentHTML('afterbegin',glyph(i===0?'battery':i===3?'case':'ear')));
 document.querySelectorAll('[data-eq]').forEach(el=>{if(!el.querySelector('svg'))el.insertAdjacentHTML('afterbegin',glyph('sliders'))});
 for(const id of ['probe','studio-probe','observe'])document.getElementById(id)?.insertAdjacentHTML('afterbegin',glyph(id==='observe'?'ear':'refresh'));
 document.querySelectorAll<HTMLElement>('[data-glyph]').forEach(el=>el.innerHTML=glyph(el.dataset.glyph as IconName));
 document.querySelectorAll('.section-heading h2').forEach(el=>el.insertAdjacentHTML('afterbegin',glyph(el.textContent===t('decorate.9e95122c91')?'battery':'volume')));
 document.querySelectorAll('.card>h2').forEach(el=>{const key=el.textContent===t('decorate.86a63f23a0')?'theme':el.textContent===t('decorate.f48f870e1f')?'bell':el.textContent===t('decorate.c946c05ffe')?'info':null;if(key)el.insertAdjacentHTML('afterbegin',glyph(key));});
 document.querySelectorAll('.toast strong').forEach(el=>el.insertAdjacentHTML('afterbegin',glyph('bell')));
 document.querySelectorAll('button:disabled').forEach(el=>{if(el.textContent?.includes(t('decorate.49d4725c9e')))el.insertAdjacentHTML('afterbegin',glyph('anc'))});
 // Plain setting labels use the same icon family as Studio's existing labels.
 const labelIcon=(el:Element|null,name:IconName)=>{if(!el||el.querySelector('.ui-icon'))return;const copy=document.createElement('span');copy.innerHTML=el.innerHTML;el.replaceChildren();el.insertAdjacentHTML('afterbegin',glyph(name));el.append(copy);el.classList.add('feature-label')};
 labelIcon(document.querySelector('#eq-select')?.closest('.setting-line')?.querySelector('.line-copy')??null,'sliders');
 labelIcon(document.querySelector('.battery-line>span:first-child'),'battery');
 document.querySelectorAll('.info-rows .setting-line>span:first-child').forEach(el=>labelIcon(el,({[t('decorate.2ae75e1681')]:'color',[t('decorate.322408c53b')]:'chip',[t('decorate.e5b17aa7b4')]:'firmware'} as Record<string,IconName>)[el.textContent??'']??'info'));
 document.querySelectorAll('.sheet-options .feature-row>span:first-child').forEach(el=>labelIcon(el,el.textContent===t('decorate.0eafc1012c')?'favorite':'auto_connect'));
 document.querySelectorAll<HTMLButtonElement>('.sheet-options button[data-action],.sheet-actions button[data-action]').forEach(el=>{if(!el.querySelector('svg,.star-ring')&&el.getAttribute('role')!=='switch'){const names:Record<string,IconName>={preferred:'favorite',clear_preferred:'auto_connect',connect:'bluetooth',disconnect:'disconnected',unpair:'trash'};if(names[el.dataset.action!])el.insertAdjacentHTML('afterbegin',glyph(names[el.dataset.action!]));}});
 for(const id of ['peer-delete-cancel','clear-notification-error']){const el=document.getElementById(id);if(el&&!el.querySelector('svg'))el.insertAdjacentHTML('afterbegin',glyph('check'));}
}
