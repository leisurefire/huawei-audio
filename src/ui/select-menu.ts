import {t} from '../i18n.ts';
import {enterSurface,exitSurface} from '../motion.ts';

const bindings=new WeakMap<HTMLSelectElement,{sync:()=>void}>();
let activeSelect:HTMLSelectElement|null=null;
let closeMenu:()=>void=()=>{};
let menuNumber=0;

function isDisabled(option:HTMLOptionElement):boolean {
 return option.disabled||(option.parentElement instanceof HTMLOptGroupElement&&option.parentElement.disabled);
}
function optionSignature(select:HTMLSelectElement):string {
 return JSON.stringify(Array.from(select.options,o=>[o.value,o.text,o.selected,isDisabled(o)]));
}

function anchorVisible(element:HTMLElement):boolean {
 const rect=element.getBoundingClientRect();
 let top=Math.max(0,rect.top),bottom=Math.min(innerHeight,rect.bottom),left=Math.max(0,rect.left),right=Math.min(innerWidth,rect.right);
 for(let parent=element.parentElement;parent;parent=parent.parentElement){
  const style=getComputedStyle(parent),bounds=parent.getBoundingClientRect();
  if(/auto|scroll|hidden|clip/.test(style.overflowY)){const edge=bounds.top+parent.clientTop;top=Math.max(top,edge);bottom=Math.min(bottom,edge+parent.clientHeight)}
  if(/auto|scroll|hidden|clip/.test(style.overflowX)){const edge=bounds.left+parent.clientLeft;left=Math.max(left,edge);right=Math.min(right,edge+parent.clientWidth)}
 }
 return bottom>top&&right>left;
}

/** Idempotent enhancement; call after reconciliation to sync retained controls. */
export function enhanceSelects(root:ParentNode=document):void {
 if(activeSelect&&(!activeSelect.isConnected||activeSelect.disabled))closeMenu();
 root.querySelectorAll<HTMLSelectElement>('select').forEach(select=>{
  const binding=bindings.get(select);
  if(binding){binding.sync();return;}
  select.dataset.enhanced='true';
  if(!select.hasAttribute('aria-label')){
   const label=select.labels?.[0]?.cloneNode(true) as HTMLElement|undefined;
   label?.querySelectorAll('select').forEach(node=>node.remove());
   if(label?.textContent?.trim())select.setAttribute('aria-label',label.textContent.trim());
  }
  const wrap=document.createElement('span');wrap.className='select-control';
  const trigger=document.createElement('button');
  trigger.type='button';trigger.className='select-trigger';trigger.setAttribute('role','combobox');
  select.before(wrap);wrap.append(trigger,select);
  const value=document.createElement('span');value.className='select-value';
  trigger.append(value);
  let opened=false,active=-1,menu:HTMLDivElement|null=null,signature='';
  let search='',lastKey=0;
  const sync=()=>{
   if(trigger.disabled!==select.disabled)trigger.disabled=select.disabled;
   if(select.id){
    if(trigger.id!==select.id+'-trigger')trigger.id=select.id+'-trigger';
    for(const label of Array.from(select.labels??[]))if(label.htmlFor===select.id)label.htmlFor=trigger.id;
   }
   for(const attr of ['aria-label','aria-describedby','aria-labelledby']){
    const text=select.getAttribute(attr);
    if(text===trigger.getAttribute(attr))continue;
    if(text)trigger.setAttribute(attr,text);else trigger.removeAttribute(attr);
   }
   const caption=select.selectedOptions[0]?.textContent??'';
   if(value.textContent!==caption)value.textContent=caption;
   if(wrap.title!==caption)wrap.title=caption;
   wrap.classList.toggle('is-disabled',select.disabled);
   // Refreshed options must not leave actionable stale menu items behind.
   if(opened&&(select.disabled||signature!==optionSignature(select)))closeMenu();
  };
  const highlight=(keyboard=true)=>{
   if(menu)menu.dataset.input=keyboard?'keyboard':'pointer';
   menu?.querySelectorAll<HTMLElement>('[role=option]').forEach((el,index)=>el.classList.toggle('is-active',index===active));
   if(menu&&active>=0){trigger.setAttribute('aria-activedescendant',`${menu.id}-${active}`);menu.children[active]?.scrollIntoView({block:'nearest'})}
   else trigger.removeAttribute('aria-activedescendant');
  };
  const choose=(index:number)=>{
   const option=select.options[index];
   if(select.disabled||!option||isDisabled(option))return;
   select.selectedIndex=index;closeMenu();sync();trigger.focus();
   select.dispatchEvent(new Event('change',{bubbles:true}));
  };
  const open=(keyboard=true)=>{
   if(select.disabled)return;
   closeMenu();activeSelect=select;opened=true;search='';lastKey=0;
   active=select.selectedIndex;
   if(active<0||isDisabled(select.options[active]))active=Array.from(select.options).findIndex(o=>!isDisabled(o));
   signature=optionSignature(select);
   menu=document.createElement('div');menu.className='select-menu';menu.id=`select-menu-${++menuNumber}`;
   menu.setAttribute('role','listbox');menu.setAttribute('popover','manual');
   menu.setAttribute('aria-label',(select.getAttribute('aria-label')||t('select_menu.c11330b852'))+t('select_menu.bb7486f441'));
   Array.from(select.options).forEach((option,index)=>{
    const item=document.createElement('div');item.id=`${menu!.id}-${index}`;
    item.setAttribute('role','option');item.setAttribute('aria-selected',String(option.selected));
    item.setAttribute('aria-disabled',String(isDisabled(option)));item.textContent=option.textContent;
    item.addEventListener('pointerdown',event=>{if(event.button!==0)return;event.preventDefault()});
    item.addEventListener('click',()=>choose(index));
    item.addEventListener('pointermove',()=>{if(!isDisabled(option)){active=index;highlight(false)}});
    menu!.append(item);
   });
   document.body.append(menu);menu.showPopover();
   const place=()=>{
    if(!menu)return;
    const rect=wrap.getBoundingClientRect();
    // Measure the rendered text, then fit the menu to the space on one side.
    // A long list must scroll instead of covering its own trigger.
    menu.removeAttribute('data-scrollable');
    const limit=Math.max(0,innerWidth-24);
    menu.style.minWidth=`${Math.min(Math.max(rect.width,select.closest('.noise-heading')?160:224),limit)}px`;
    menu.style.maxWidth=`${Math.min(Math.max(rect.width,320),limit)}px`;
    menu.style.width='max-content';menu.style.maxHeight='320px';
    const below=Math.max(0,innerHeight-rect.bottom-20),aboveSpace=Math.max(0,rect.top-20);
    const above=menu.offsetHeight>below&&aboveSpace>below;
    menu.style.maxHeight=`${Math.min(320,above?aboveSpace:below)}px`;
    // Reserve symmetric rails only when this placement actually needs scrolling.
    menu.toggleAttribute('data-scrollable',menu.scrollHeight>menu.clientHeight);
    const width=menu.offsetWidth,height=menu.offsetHeight;
    menu.dataset.side=above?'above':'below';
    menu.style.left=`${Math.max(12,Math.min(rect.left,innerWidth-width-12))}px`;
    menu.style.top=`${Math.max(12,Math.min(above?rect.top-height-8:rect.bottom+8,innerHeight-height-12))}px`;
   };
   place();trigger.setAttribute('aria-expanded','true');trigger.setAttribute('aria-controls',menu.id);
   highlight(keyboard);enterSurface(menu,'menu');
   const controller=new AbortController();
   closeMenu=()=>{
    controller.abort();opened=false;
    trigger.setAttribute('aria-expanded','false');trigger.removeAttribute('aria-activedescendant');trigger.removeAttribute('aria-controls');
    if(menu){
     const departing=menu;departing.className='select-menu-exit';departing.removeAttribute('role');
     departing.removeAttribute('id');departing.setAttribute('aria-hidden','true');
     departing.querySelectorAll('[id]').forEach(element=>element.removeAttribute('id'));exitSurface(departing);
    }
    menu=null;activeSelect=null;closeMenu=()=>{};
   };
   document.addEventListener('pointerdown',event=>{if(!wrap.contains(event.target as Node)&&!menu?.contains(event.target as Node))closeMenu()},{signal:controller.signal});
   window.addEventListener('resize',closeMenu,{signal:controller.signal});
   document.addEventListener('scroll',event=>{
    if(menu?.contains(event.target as Node))return;
    if(anchorVisible(wrap))place();else closeMenu();
   },{capture:true,signal:controller.signal});
   trigger.addEventListener('blur',closeMenu,{signal:controller.signal});
  };
  bindings.set(select,{sync});sync();select.addEventListener('change',sync);
  trigger.setAttribute('aria-haspopup','listbox');trigger.setAttribute('aria-expanded','false');
  trigger.addEventListener('click',event=>{if(opened)closeMenu();else open(event.detail===0)});
  trigger.addEventListener('keydown',event=>{
   if(select.disabled)return;
   if(event.key==='F4'||(event.altKey&&['ArrowDown','ArrowUp'].includes(event.key))){
    event.preventDefault();if(opened)closeMenu();else open();return;
   }
   if(event.key==='Tab'){closeMenu();return;}
   if(event.key==='Escape'){if(opened){event.preventDefault();event.stopPropagation();closeMenu()}return;}
   if(event.key==='Enter'||event.key===' '){event.preventDefault();if(opened)choose(active);else open();return;}
   if(['ArrowDown','ArrowUp','Home','End'].includes(event.key)){
    event.preventDefault();if(!opened)open();
    const enabled=Array.from(select.options).map((option,index)=>isDisabled(option)?-1:index).filter(index=>index>=0);
    if(!enabled.length)return;
    const position=enabled.indexOf(active);
    active=event.key==='Home'?enabled[0]:event.key==='End'?enabled.at(-1)!:enabled[Math.max(0,Math.min(enabled.length-1,position+(event.key==='ArrowDown'?1:-1)))];
    highlight();return;
   }
   if(event.key.length===1&&!event.ctrlKey&&!event.altKey&&!event.metaKey){
    event.preventDefault();if(!opened)open();
    search=Date.now()-lastKey>700?event.key:search+event.key;lastKey=Date.now();
    const index=Array.from(select.options).findIndex(option=>!isDisabled(option)&&option.text.toLocaleLowerCase().startsWith(search.toLocaleLowerCase()));
    if(index>=0){active=index;highlight()}
   }
  });
 });
}
