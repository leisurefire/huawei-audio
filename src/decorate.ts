import {enhanceControls} from './components';
import {glyph,type IconName} from './icons';
export function decorate(){
 enhanceControls();
 const buttons:Record<string,IconName>={ 'device-page':'headphones',settings:'settings',center:'control_center',close:'close',scan:'refresh','scan-empty':'refresh',read:'refresh','eq-1':'sliders','eq-9':'voice',dismiss:'close','clear-error':'check','cancel-close':'close',hide:'tray',quit:'power','exit-options':'power','simulate-connect':'bluetooth','simulate-low':'battery','simulate-fail':'warning'};
 for(const [id,name] of Object.entries(buttons)){const b=document.getElementById(id);if(!b)continue;b.innerHTML=b.innerHTML.replace(/[◉⚙↗↻×]/g,'').replace(/&nbsp;/g,'').trim();b.insertAdjacentHTML('afterbegin',glyph(name));if(id==='close')b.classList.add('icon-button');}
 document.querySelector('.brand')?.replaceChildren();const brand=document.querySelector('.brand');if(brand)brand.innerHTML='<img class="brand-icon" src="/app-icon.png" width="28" height="28" alt=""><span>耳畔</span>';
 document.querySelectorAll('.batteries>div>span').forEach((el,i)=>el.insertAdjacentHTML('afterbegin',glyph(i===0?'battery':i===3?'case':'ear')));
 document.querySelectorAll('.device-tabs [data-device]').forEach(el=>el.insertAdjacentHTML('afterbegin',glyph('headphones')));
 document.querySelectorAll('[data-eq]').forEach(el=>{if(!el.querySelector('svg'))el.insertAdjacentHTML('afterbegin',glyph('sliders'))});
 for(const id of ['probe','studio-probe','observe'])document.getElementById(id)?.insertAdjacentHTML('afterbegin',glyph(id==='observe'?'ear':'refresh'));
 document.querySelectorAll<HTMLElement>('[data-glyph]').forEach(el=>el.innerHTML=glyph(el.dataset.glyph as IconName));
 document.querySelectorAll('.pill').forEach(el=>el.insertAdjacentHTML('afterbegin',glyph(el.classList.contains('online')?'bluetooth':'disconnected')));
 document.querySelectorAll('.section-heading h2').forEach(el=>el.insertAdjacentHTML('afterbegin',glyph(el.textContent==='耳机电量'?'battery':'volume')));
 document.querySelectorAll('.metadata h2').forEach(el=>el.insertAdjacentHTML('afterbegin',glyph('info')));
 document.querySelectorAll('.card>h2').forEach(el=>{const key=el.textContent==='外观'?'theme':el.textContent==='设备通知'?'bell':el.textContent==='关于耳畔'?'info':null;if(key)el.insertAdjacentHTML('afterbegin',glyph(key));});
 document.querySelectorAll('.toast strong').forEach(el=>el.insertAdjacentHTML('afterbegin',glyph('bell')));
 document.querySelectorAll('button:disabled').forEach(el=>{if(el.textContent?.includes('降噪模式'))el.insertAdjacentHTML('afterbegin',glyph('anc'))});
 // Plain setting labels use the same icon family as Studio's existing labels.
 const settingIcons:Record<string,IconName>={auto_pause:'wear',dual_enabled:'multipoint',low_latency:'latency',quality:'quality',double_left:'tap',double_right:'tap',triple_left:'tap',triple_right:'tap',long_left:'hold',long_right:'hold',swipe_left:'swipe',swipe_right:'swipe'};
 const labelIcon=(el:Element|null,name:IconName)=>{if(!el||el.querySelector('.ui-icon'))return;const copy=document.createElement('span');copy.innerHTML=el.innerHTML;el.replaceChildren();el.insertAdjacentHTML('afterbegin',glyph(name));el.append(copy);el.classList.add('feature-label')};
 document.querySelectorAll<HTMLSelectElement>('[data-feature]').forEach(select=>labelIcon(select.closest('.feature-row')?.firstElementChild??null,settingIcons[select.dataset.feature!]??'settings'));
 labelIcon(document.querySelector('#eq-select')?.closest('.setting-line')?.querySelector('.line-copy')??null,'sliders');
 labelIcon(document.querySelector('.battery-line>span:first-child'),'battery');
 document.querySelectorAll('.info-rows .setting-line>span:first-child').forEach(el=>labelIcon(el,({'配色':'color','型号':'chip','固件版本':'firmware'} as Record<string,IconName>)[el.textContent??'']??'info'));
 document.querySelectorAll('.sheet-options .feature-row>span:first-child').forEach(el=>labelIcon(el,el.textContent==='优先设备'?'favorite':'auto_connect'));
 document.querySelectorAll<HTMLButtonElement>('.sheet-options button[data-action],.sheet-actions button[data-action]').forEach(el=>{if(!el.querySelector('svg')&&el.getAttribute('role')!=='switch'){const names:Record<string,IconName>={preferred:'favorite',clear_preferred:'auto_connect',connect:'bluetooth',disconnect:'disconnected',unpair:'trash'};if(names[el.dataset.action!])el.insertAdjacentHTML('afterbegin',glyph(names[el.dataset.action!]));}});
 for(const id of ['peer-delete-cancel','clear-notification-error']){const el=document.getElementById(id);if(el&&!el.querySelector('svg'))el.insertAdjacentHTML('afterbegin',glyph('check'));}
 document.querySelectorAll('.error').forEach(el=>el.insertAdjacentHTML('afterbegin',glyph('warning')));
}
