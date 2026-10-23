const enhanced=new WeakSet<HTMLElement>();
export function enhanceSegments(root:ParentNode=document):void {
 root.querySelectorAll<HTMLElement>('.device-tabs,.segmented').forEach(group=>{
  if(enhanced.has(group))return;
  group.addEventListener('keydown',event=>{
   if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
   const items=[...group.querySelectorAll<HTMLButtonElement>('button[data-device],button[data-segment]')]
    .filter(button=>!button.disabled&&button.closest('.device-tabs,.segmented')===group);
   const index=items.indexOf(document.activeElement as HTMLButtonElement);
   if(index<0)return;
   event.preventDefault();
   const next=event.key==='Home'?0:event.key==='End'?items.length-1:(index+(event.key==='ArrowRight'?1:-1)+items.length)%items.length;
   items[next].focus();items[next].click();
  });
  enhanced.add(group);
 });
}
