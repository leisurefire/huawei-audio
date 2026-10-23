import {enterSurface,exitSurface} from './motion';
import './motion.css';
// One menu renderer shared by actual settings and the component review page.
let closeMenu:()=>void=()=>{};
let activeSelect:HTMLSelectElement|null=null;
let menuNumber=0;
export function enhanceControls(){
 if(activeSelect&&(!activeSelect.isConnected||activeSelect.disabled))closeMenu();
 document.querySelectorAll<HTMLSelectElement>('select:not([data-enhanced])').forEach(select=>{
  select.dataset.enhanced='true';
  if(!select.hasAttribute('aria-label')){const label=select.labels?.[0]?.cloneNode(true) as HTMLElement|undefined;label?.querySelectorAll('select').forEach(x=>x.remove());if(label?.textContent?.trim())select.setAttribute('aria-label',label.textContent.trim());}
  const wrap=document.createElement('span');wrap.className='select-control';
  select.before(wrap);wrap.append(select);
  const value=document.createElement('span');value.className='select-value';value.setAttribute('aria-hidden','true');wrap.append(value);
  const sync=()=>{value.textContent=select.selectedOptions[0]?.textContent??'';wrap.classList.toggle('is-disabled',select.disabled)};sync();select.addEventListener('change',sync);
  select.setAttribute('aria-haspopup','listbox');select.setAttribute('aria-expanded','false');
  let opened=false,active=select.selectedIndex,menu:HTMLDivElement|null=null;
  const close=()=>{opened=false;select.setAttribute('aria-expanded','false');select.removeAttribute('aria-activedescendant');select.removeAttribute('aria-controls');if(menu){const departing=menu;departing.className='select-menu-exit';departing.removeAttribute('role');departing.removeAttribute('id');departing.setAttribute('aria-hidden','true');departing.querySelectorAll('[id]').forEach(e=>e.removeAttribute('id'));exitSurface(departing)}menu=null;};
  const choose=(index:number)=>{if(select.options[index].disabled)return;select.selectedIndex=index;sync();closeMenu();select.focus();select.dispatchEvent(new Event('change',{bubbles:true}));};
  const highlight=()=>{menu?.querySelectorAll<HTMLElement>('[role=option]').forEach((el,i)=>el.classList.toggle('is-active',i===active));select.setAttribute('aria-activedescendant',`${menu?.id}-${active}`);menu?.children[active]?.scrollIntoView({block:'nearest'});};
  const open=()=>{
   if(select.disabled)return;closeMenu();activeSelect=select;opened=true;active=select.selectedIndex;
   menu=document.createElement('div');menu.className='select-menu';menu.id=`select-menu-${++menuNumber}`;menu.setAttribute('role','listbox');menu.setAttribute('popover','manual');menu.setAttribute('aria-label',(select.getAttribute('aria-label')||'选择')+'选项');
   Array.from(select.options).forEach((o,i)=>{const item=document.createElement('div');item.id=`${menu!.id}-${i}`;item.setAttribute('role','option');item.setAttribute('aria-selected',String(o.selected));item.setAttribute('aria-disabled',String(o.disabled));item.textContent=o.textContent;item.addEventListener('pointerdown',e=>{e.preventDefault();choose(i)});item.addEventListener('pointermove',()=>{if(!o.disabled){active=i;highlight()}});menu!.append(item)});
   document.body.append(menu);menu.showPopover();const place=()=>{if(!menu)return;const rect=wrap.getBoundingClientRect(),width=Math.min(Math.max(rect.width,Math.min(280,Math.max(...Array.from(select.options,o=>o.text.length*14+48),144))),innerWidth-24);menu.style.width=`${width}px`;menu.style.maxHeight=`${Math.min(320,innerHeight-24)}px`;const height=menu.offsetHeight,above=rect.bottom+height+6>innerHeight;menu.dataset.side=above?'above':'below';menu.style.left=`${Math.max(12,Math.min(rect.right-width,innerWidth-width-12))}px`;menu.style.top=`${Math.max(12,Math.min(above?rect.top-height-6:rect.bottom+6,innerHeight-height-12))}px`;};place();
   select.setAttribute('aria-expanded','true');select.setAttribute('aria-controls',menu.id);highlight();enterSurface(menu,'menu');
   const controller=new AbortController();closeMenu=()=>{controller.abort();close();activeSelect=null;closeMenu=()=>{}};
   document.addEventListener('pointerdown',e=>{if(!wrap.contains(e.target as Node)&&!menu?.contains(e.target as Node))closeMenu()},{signal:controller.signal});window.addEventListener('resize',closeMenu,{signal:controller.signal});document.addEventListener('scroll',e=>{if(!menu?.contains(e.target as Node))place()},{capture:true,signal:controller.signal});select.addEventListener('blur',closeMenu,{signal:controller.signal});
  };
  select.addEventListener('pointerdown',e=>{e.preventDefault();select.focus();if(opened)closeMenu();else open()});
  let search='',lastKey=0;
  select.addEventListener('keydown',e=>{
   if(e.key==='Tab'){closeMenu();return}
   if(e.key==='Escape'){if(opened){e.preventDefault();e.stopPropagation();closeMenu()}return}
   if(e.key==='Enter'||e.key===' '){e.preventDefault();if(opened)choose(active);else open();return}
   if(['ArrowDown','ArrowUp','Home','End'].includes(e.key)){e.preventDefault();if(!opened)open();const enabled=Array.from(select.options).map((o,i)=>o.disabled?-1:i).filter(i=>i>=0);if(!enabled.length)return;const pos=enabled.indexOf(active);active=e.key==='Home'?enabled[0]:e.key==='End'?enabled.at(-1)!:enabled[Math.max(0,Math.min(enabled.length-1,pos+(e.key==='ArrowDown'?1:-1)))];highlight();return}
   if(e.key.length===1&&!e.ctrlKey&&!e.altKey&&!e.metaKey){e.preventDefault();if(!opened)open();search=Date.now()-lastKey>700?e.key:search+e.key;lastKey=Date.now();const index=Array.from(select.options).findIndex(o=>!o.disabled&&o.text.toLocaleLowerCase().startsWith(search.toLocaleLowerCase()));if(index>=0){active=index;highlight()}}
  });
 });
 document.querySelectorAll<HTMLInputElement>('input[type=range]').forEach(input=>{const sync=()=>input.style.setProperty('--range-fill',`${100*(Number(input.value)-Number(input.min||0))/(Number(input.max||100)-Number(input.min||0))}%`);sync();input.oninput=sync;});
 document.querySelectorAll<HTMLElement>('.device-tabs,.segmented').forEach(group=>{group.onkeydown=e=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;const items=[...group.querySelectorAll<HTMLButtonElement>('button[data-device],button[data-segment]')].filter(b=>!b.disabled);const i=items.indexOf(document.activeElement as HTMLButtonElement);if(i<0)return;e.preventDefault();const n=e.key==='Home'?0:e.key==='End'?items.length-1:(i+(e.key==='ArrowRight'?1:-1)+items.length)%items.length;items[n].focus();items[n].click();};});
}
