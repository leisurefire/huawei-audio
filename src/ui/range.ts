const enhanced=new WeakSet<HTMLInputElement>();
export function enhanceRanges(root:ParentNode=document):void {
 root.querySelectorAll<HTMLInputElement>('input[type=range]').forEach(input=>{
  const sync=()=>{
   const min=Number(input.min||0),max=Number(input.max||100),span=max-min;
   const fill=span>0?Math.max(0,Math.min(100,100*(Number(input.value)-min)/span)):0;
   input.style.setProperty('--range-fill',`${fill}%`);
  };
  sync();
  if(!enhanced.has(input)){input.addEventListener('input',sync);enhanced.add(input)}
 });
}
