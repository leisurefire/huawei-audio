// Short spatial feedback, adapted from HarmonyOS motion guidance for desktop.
// Only explicit opening/closing starts an animation; data reconciliation does not.
const reduceMotion=matchMedia('(prefers-reduced-motion: reduce)');
const running=new Set<Animation>();
const closing=new WeakSet<HTMLElement>();
const easing='cubic-bezier(.2,0,0,1)';
function play(element:HTMLElement,frames:Keyframe[],duration:number,done=()=>{}){
 if(reduceMotion.matches){done();return}
 const animation=element.animate(frames,{duration,easing});running.add(animation);
 const finish=()=>{running.delete(animation);done()};
 void animation.finished.then(finish,finish);
}
reduceMotion.addEventListener('change',event=>{if(event.matches)for(const animation of running)animation.finish()});
export function enterSurface(element:HTMLElement,kind:'menu'|'sheet'){
 const offset=kind==='sheet'?16:element.dataset.side==='above'?6:-6;
 play(element,[{opacity:0,transform:`translateY(${offset}px) scale(.98)`},{opacity:1,transform:'translateY(0) scale(1)'}],kind==='sheet'?220:160);
}
export function exitSurface(element:HTMLElement,done=()=>element.remove()){
 if(closing.has(element))return;closing.add(element);element.inert=true;
 const current=getComputedStyle(element),opacity=current.opacity,transform=current.transform;
 // Cancel an interrupted entrance before starting dismissal.
 for(const animation of element.getAnimations())animation.cancel();
 element.classList.add('motion-exiting');
 play(element,[{opacity,transform},{opacity:0,transform:'translateY(6px) scale(.98)'}],120,()=>{closing.delete(element);done()});
}
