import type {DeviceOrderMove,DevicePlacement} from './device-order.ts';

type MoveHandler=(move:DeviceOrderMove)=>void;
type Target={element:HTMLElement;id:string;placement:DevicePlacement};
type Drag={source:HTMLElement;id:string;pointerId:number;startX:number;startY:number;x:number;y:number;active:boolean;signature:string;target:Target|null;controller:AbortController;frame:number};
type Binding={update:(onMove:MoveHandler)=>void;dispose:()=>void};
const bindings=new WeakMap<HTMLElement,Binding>();
const selector='[data-sort-device]';

/** Pointer sorting intentionally does not use native HTML drag/drop, which the
 * desktop host reserves for file drops. Rebind after reconciliation; an intact
 * gesture is retained, while a changed/removed device list cancels safely. */
export function bindDeviceReorder(container:HTMLElement,onMove:MoveHandler):()=>void {
 const existing=bindings.get(container);
 if(existing){existing.update(onMove);return existing.dispose;}
 const document=container.ownerDocument,view=document.defaultView!;
 const lifetime=new AbortController();
 let handler=onMove,drag:Drag|null=null;
 let clearClickGuard=()=>{};

 const items=()=>{
  const seen=new Set<string>();
  return [...container.querySelectorAll<HTMLElement>(selector)].filter(item=>{
   const id=item.dataset.sortDevice;
   if(!id||seen.has(id)||item.hidden||item.matches(':disabled')||!item.getClientRects().length)return false;
   seen.add(id);return true;
  });
 };
 const signature=()=>JSON.stringify(items().map(item=>item.dataset.sortDevice));
 const itemFrom=(event:Event)=>event.target instanceof Element?event.target.closest<HTMLElement>(selector):null;
 const valid=(current:Drag)=>container.isConnected&&current.source.isConnected&&container.contains(current.source)
  &&current.source.dataset.sortDevice===current.id&&!current.source.matches(':disabled')&&signature()===current.signature;
 const clearPaint=()=>{
  container.classList.remove('is-sorting');
  container.querySelectorAll('.is-sort-source,.is-sort-target-before,.is-sort-target-after').forEach(item=>item.classList.remove('is-sort-source','is-sort-target-before','is-sort-target-after'));
 };
 const paint=()=>{
  clearPaint();
  if(!drag?.active)return;
  container.classList.add('is-sorting');drag.source.classList.add('is-sort-source');
  drag.target?.element.classList.add('is-sort-target-'+drag.target.placement);
 };

 // The mouse release following a drag must never become a device-selection or
 // reconnect click, even when the drop callback reconciles/replaces the list.
 // A fresh press clears this guard, so the next deliberate click works normally.
 const guardClick=()=>{
  clearClickGuard();
  const swallow=(event:MouseEvent)=>{
   if(event.detail===0)return;
   event.preventDefault();event.stopImmediatePropagation();clearClickGuard();
  };
  const nextPress=()=>clearClickGuard();
  clearClickGuard=()=>{
   document.removeEventListener('click',swallow,true);
   document.removeEventListener('pointerdown',nextPress,true);
   clearClickGuard=()=>{};
  };
  document.addEventListener('click',swallow,true);
  document.addEventListener('pointerdown',nextPress,true);
 };
 const finish=(commit:boolean)=>{
  const current=drag;if(!current)return;
  const move=commit&&current.active&&valid(current)&&current.target
   ?{movedId:current.id,targetId:current.target.id,placement:current.target.placement}:null;
  drag=null;current.controller.abort();view.cancelAnimationFrame(current.frame);clearPaint();
  if(current.source.hasPointerCapture(current.pointerId))current.source.releasePointerCapture(current.pointerId);
  if(move)handler(move);
 };
 const scrollParent=()=>{
  for(let element:HTMLElement|null=container;element;element=element.parentElement){
   if(element.scrollHeight>element.clientHeight&&/(auto|scroll)/.test(view.getComputedStyle(element).overflowY))return element;
  }
  return null;
 };
 const updateTarget=()=>{
  if(!drag?.active)return;
  const bounds=container.getBoundingClientRect(),sourceBounds=drag.source.getBoundingClientRect();
  const scrollBounds=scrollParent()?.getBoundingClientRect();
  const top=Math.max(0,bounds.top,scrollBounds?.top??0),bottom=Math.min(view.innerHeight,bounds.bottom,scrollBounds?.bottom??view.innerHeight);
  let target:Target|null=null;
  if(drag.x>=bounds.left-20&&drag.x<=bounds.right+20&&drag.y>=top-20&&drag.y<=bottom+20&&!(drag.y>=sourceBounds.top&&drag.y<=sourceBounds.bottom)){
   for(const item of items()){
    if(item===drag.source)continue;
    const rect=item.getBoundingClientRect();
    target={element:item,id:item.dataset.sortDevice!,placement:drag.y<rect.top+rect.height/2?'before':'after'};
    if(target.placement==='before')break;
   }
  }
  const changed=drag.target?.element!==target?.element||drag.target?.placement!==target?.placement;
  drag.target=target;if(changed)paint();
 };
 const tick=()=>{
  if(!drag?.active)return;
  if(!valid(drag)){finish(false);return;}
  const scroll=scrollParent();
  if(scroll){
   const rect=scroll.getBoundingClientRect(),top=Math.max(0,rect.top),bottom=Math.min(view.innerHeight,rect.bottom),edge=36;
   if(drag.x>=rect.left&&drag.x<=rect.right&&drag.y>=top-24&&drag.y<=bottom+24){
    const speed=drag.y<top+edge?-Math.min(14,(top+edge-drag.y)/3):drag.y>bottom-edge?Math.min(14,(drag.y-bottom+edge)/3):0;
    if(speed){scroll.scrollTop+=speed;updateTarget();}
   }
  }
  drag.frame=view.requestAnimationFrame(tick);
 };

 container.addEventListener('pointerdown',event=>{
  if(event.button!==0||!event.isPrimary||event.pointerType!=='mouse')return;
  const source=itemFrom(event),rows=items();
  if(!source||!rows.includes(source)||rows.length<2)return;
  finish(false);
  const controller=new AbortController();
  drag={source,id:source.dataset.sortDevice!,pointerId:event.pointerId,startX:event.clientX,startY:event.clientY,x:event.clientX,y:event.clientY,active:false,signature:signature(),target:null,controller,frame:0};
  const options={capture:true,signal:controller.signal};
  document.addEventListener('pointermove',move=>{
   if(!drag||move.pointerId!==drag.pointerId)return;
   if(!valid(drag)){finish(false);return;}
   drag.x=move.clientX;drag.y=move.clientY;
   if(!drag.active&&Math.hypot(drag.x-drag.startX,drag.y-drag.startY)>6){
    drag.active=true;guardClick();paint();
    try{drag.source.setPointerCapture(drag.pointerId);}catch{/* Document listeners still receive the gesture. */}
    drag.frame=view.requestAnimationFrame(tick);
   }
   if(drag.active){move.preventDefault();updateTarget();}
  },{...options,passive:false});
  document.addEventListener('pointerup',up=>{
   if(!drag||up.pointerId!==drag.pointerId)return;
   if(drag.active){up.preventDefault();drag.x=up.clientX;drag.y=up.clientY;updateTarget();}
   finish(true);
  },options);
  document.addEventListener('pointercancel',cancel=>{if(cancel.pointerId===drag?.pointerId)finish(false);},options);
  document.addEventListener('lostpointercapture',lost=>{if(lost.pointerId===drag?.pointerId)finish(false);},options);
  document.addEventListener('keydown',key=>{if(key.key==='Escape'&&drag){key.preventDefault();finish(false);}},options);
  view.addEventListener('blur',()=>finish(false),{signal:controller.signal});
 },{signal:lifetime.signal});
 container.addEventListener('dragstart',event=>{if(itemFrom(event))event.preventDefault();},{signal:lifetime.signal});
 container.addEventListener('keydown',event=>{
  if(!event.altKey||event.ctrlKey||event.metaKey||event.shiftKey||!['ArrowUp','ArrowDown'].includes(event.key))return;
  const source=itemFrom(event),rows=items(),index=source?rows.indexOf(source):-1;
  if(index<0)return;
  event.preventDefault();finish(false);
  const next=index+(event.key==='ArrowUp'?-1:1),target=rows[next];
  if(target)handler({movedId:source!.dataset.sortDevice!,targetId:target.dataset.sortDevice!,placement:event.key==='ArrowUp'?'before':'after'});
 },{signal:lifetime.signal});
 const binding:Binding={
  update(next){handler=next;if(drag){if(!valid(drag))finish(false);else paint();}},
  dispose(){finish(false);clearClickGuard();lifetime.abort();bindings.delete(container);},
 };
 bindings.set(container,binding);
 return binding.dispose;
}
