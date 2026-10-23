// Explicit binary semantics: a pair of arbitrary choices is still a menu.
const binaryKeys=new Set(['auto_pause','dual_enabled','dual','low_latency','latency','swipe']);
const escape=(value:unknown)=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
export function settingControl(group:string,key:string,label:string,value:number|null|undefined,options:Record<number,string>,disabled:boolean){
 const entries=Object.entries(options),binary=binaryKeys.has(key),off=key==='swipe'?255:0,on=key==='swipe'?0:1;
 const known=value===off||value===on;
 const attrs=`id="${escape(group)}-${escape(key)}" data-${escape(group)}="${escape(key)}" aria-label="${escape(label)}"`;
 if(binary&&entries.every(([v])=>Number(v)===off||Number(v)===on))return `<span class="switch-control">${known?'':'<span class="muted switch-status">未读取</span>'}<input type="checkbox" role="switch" ${attrs} data-on="${on}" data-off="${off}" ${value===on?'checked':''} ${disabled||!known||entries.length!==2?'disabled':''}></span>`;
 return `<select ${attrs} ${disabled?'disabled':''}>${value==null?'<option>未读取</option>':Object.entries({...options,...(value in options?{}:{[value]:`设备值 ${value}（未识别）`})}).map(([v,l])=>`<option value="${v}" ${Number(v)===value?'selected':''}>${escape(l)}</option>`).join('')}</select>`;
}
export function settingValue(control:HTMLSelectElement|HTMLInputElement){return control instanceof HTMLInputElement?Number(control.checked?control.dataset.on:control.dataset.off):Number(control.value)}
