export type Edge='top'|'bottom'|'left'|'right';
export const centerEasing='cubic-bezier(0,0,0,1)';
export const centerExitEasing='cubic-bezier(1,0,1,1)';
// The complete surface scales proportionally around its tray-facing edge.
// No folding/cropping: text, corners and the surface always move together.
// Video reference: the sound panel grows visibly from the status-bar anchor.
// 0.8 is a desktop adaptation of the sampled opening, not an official token.
export function foldedFrame():Keyframe{return {opacity:0,transform:'scale(.8)'}}
const expanded:Keyframe={opacity:1,transform:'scale(1)'};
export function createCenterMotion(element:HTMLElement,onHidden:(generation:number)=>void){
 let animation:Animation|undefined,epoch=0,generation=-1,closing=false;
 const reduced=matchMedia('(prefers-reduced-motion: reduce)');
 function animate(edge:Edge,hide:boolean,next:number){
  if(next<generation||next===generation&&hide===closing)return;
  generation=next;closing=hide;const token=++epoch;
  const style=getComputedStyle(element),from=animation?{opacity:style.opacity,transform:style.transform}:hide?expanded:foldedFrame();
  animation?.cancel();element.style.transformOrigin=edge==='top'?'center top':edge==='bottom'?'center bottom':edge==='left'?'left center':'right center';
  element.inert=hide;element.style.visibility='visible';
  const finish=()=>{if(token!==epoch)return;if(hide){element.style.visibility='hidden';onHidden(next)}else element.style.visibility='visible';animation?.cancel();animation=undefined;};
  if(reduced.matches){finish();return}
  animation=element.animate([from,hide?foldedFrame():expanded],{duration:hide?167:250,easing:hide?centerExitEasing:centerEasing,fill:'both'});
  void animation.finished.then(finish,()=>{});
 }
 reduced.addEventListener('change',()=>{if(reduced.matches)animation?.finish()});
 return {open:(edge:Edge,next:number)=>animate(edge,false,next),close:(edge:Edge,next:number)=>animate(edge,true,next)};
}
