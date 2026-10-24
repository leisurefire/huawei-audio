import {glyph,type IconName} from '../icons.ts';

/** Reusable status decoration; text carries meaning, icons stay decorative. */
export function enhanceFeedback(root:ParentNode=document):void {
 root.querySelectorAll<HTMLElement>('.banner,.error,.notification-permission>strong').forEach(element=>{
  const tone=element.dataset.tone??element.closest('[data-tone]')?.getAttribute('data-tone')??(element.classList.contains('error')?'error':'warning');
  const name:IconName=tone==='success'?'check':tone==='warning'||tone==='error'?'warning':'info';
  let icon=element.querySelector<HTMLElement>(':scope>.feedback-icon');
  if(!icon){icon=document.createElement('span');icon.className='feedback-icon';icon.setAttribute('aria-hidden','true');element.prepend(icon)}
  if(icon.dataset.icon!==name){icon.innerHTML=glyph(name);icon.dataset.icon=name}
 });
}
