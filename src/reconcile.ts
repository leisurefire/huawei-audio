// Keep live nodes (focus, images, scroll containers and open controls) whenever possible.
function key(n:Node){if(!(n instanceof Element))return '';return n.getAttribute('data-reconcile-key')||n.id||n.getAttribute('data-device')||n.getAttribute('data-sort-device')||n.getAttribute('data-reconnect')||n.getAttribute('data-open-peer')||(['MAIN','ASIDE','HEADER','FOOTER'].includes(n.tagName)?n.tagName:'')||['shell','device-content','device-tabs','summary-card','info-rows','banner','error','toast'].find(c=>n.classList.contains(c))||(n.classList.contains('card')?'card-'+n.querySelector('h2')?.textContent:'')||''}
export function reconcile(parent:Element,next:Element){
 const desired=Array.from(next.childNodes);let cursor:ChildNode|null=parent.firstChild;
 for(const fresh of desired){
  let old=cursor;
  const identity=key(fresh);
  if(identity){
   const matches=(n:Node)=>key(n)===identity||(fresh instanceof HTMLSelectElement&&n instanceof Element&&n.classList.contains('select-control')&&n.querySelector('select')?.id===identity);
   // Most lists keep their order. Only search unconsumed siblings on a move.
   while(old&&!matches(old))old=old.nextSibling;
   if(!old){parent.insertBefore(fresh.cloneNode(true),cursor);continue}
   if(old!==cursor)parent.insertBefore(old,cursor);
  }
  if(!old){parent.append(fresh.cloneNode(true));continue}
  if(old instanceof Element&&old.classList.contains('select-control')&&fresh instanceof HTMLSelectElement){
   const select=old.querySelector('select')!;patch(select,fresh);const value=old.querySelector('.select-value');if(value&&value.textContent!==select.selectedOptions[0]?.textContent)value.textContent=select.selectedOptions[0]?.textContent??'';old.classList.toggle('is-disabled',select.disabled);
  }else if(old.nodeType===fresh.nodeType&&(!(old instanceof Element)||old.tagName===(fresh as Element).tagName)&&(!identity||key(old)===identity))patch(old,fresh);
  else {const replacement=fresh.cloneNode(true);parent.replaceChild(replacement,old);old=replacement as ChildNode}
  cursor=old.nextSibling;
 }
 while(cursor){const next=cursor.nextSibling;cursor.remove();cursor=next}
}
export function patch(old:Node,fresh:Node){
 if(old instanceof Element&&fresh instanceof Element){
  const control=old instanceof HTMLSelectElement;
  for(const attr of Array.from(old.attributes)){if(attr.name==='open'&&(old instanceof HTMLDialogElement||old instanceof HTMLDetailsElement))continue;if(control&&['data-enhanced','aria-haspopup','aria-expanded','aria-controls','aria-activedescendant'].includes(attr.name))continue;if(!fresh.hasAttribute(attr.name))old.removeAttribute(attr.name)}
  for(const attr of Array.from(fresh.attributes))if(old.getAttribute(attr.name)!==attr.value)old.setAttribute(attr.name,attr.value);
  if(!old.isEqualNode(fresh))reconcile(old,fresh);
  if(old instanceof HTMLSelectElement&&fresh instanceof HTMLSelectElement)old.value=fresh.value;
  if(old instanceof HTMLInputElement&&fresh instanceof HTMLInputElement&&old.type==='checkbox')old.checked=fresh.checked;
 }else if(old.nodeValue!==fresh.nodeValue)old.nodeValue=fresh.nodeValue;
}
