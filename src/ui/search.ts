/** Treat width, spacing and hyphen variants alike in names and settings. */
export function searchKey(value:string){
 return value.normalize('NFKC').toLowerCase().replace(/[\s\p{Dash_Punctuation}'’()]+/gu,'');
}

export function focusSearch(input:HTMLInputElement|null){
 if(!input)return;
 input.focus({preventScroll:true});
 input.select();
}

export function handleSearchKeys(event:KeyboardEvent,focus:()=>void){
 if(event.defaultPrevented||event.isComposing||document.querySelector('dialog[open],.select-menu'))return;
 if(event.key==='Escape'&&event.target instanceof HTMLInputElement&&event.target.type==='search'&&event.target.value){
  event.preventDefault();
  event.target.value='';
  event.target.dispatchEvent(new Event('input',{bubbles:true}));
 }else if((event.ctrlKey||event.metaKey)&&!event.altKey&&!event.shiftKey&&event.key.toLowerCase()==='f'){
  event.preventDefault();
  focus();
 }
}
