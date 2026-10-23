import {selectControl,switchControl} from './ui/controls.ts';
// Explicit binary semantics: a pair of arbitrary choices is still a menu.
const binaryKeys=new Set(['auto_pause','dual_enabled','dual','low_latency','latency','swipe']);
export function settingControl(group:string,key:string,label:string,value:number|null|undefined,options:Record<number,string>,disabled:boolean,description?:string){
 const entries=Object.entries(options),binary=binaryKeys.has(key),off=key==='swipe'?255:0,on=key==='swipe'?0:1;
 const known=value===off||value===on;
 const props={id:`${group}-${key}`,label,describedBy:description?`${group}-${key}-description`:undefined,data:{[group]:key},disabled};
 if(binary&&entries.every(([v])=>Number(v)===off||Number(v)===on))return `<span class="switch-control">${known?'':'<span class="muted switch-status">未读取</span>'}${switchControl({...props,data:{...props.data,on,off},checked:value===on,disabled:disabled||!known||entries.length!==2})}</span>`;
 return selectControl({...props,value:value??'',options:value==null?[{value:'',label:'未读取'}]:Object.entries({...options,...(value in options?{}:{[value]:`设备值 ${value}（未识别）`})}).map(([value,label])=>({value,label}))});
}
export function settingValue(control:HTMLSelectElement|HTMLInputElement){return control instanceof HTMLInputElement?Number(control.checked?control.dataset.on:control.dataset.off):Number(control.value)}
