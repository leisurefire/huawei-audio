import {t} from './i18n.ts';
import {selectControl,switchControl,type SelectProps} from './ui/controls.ts';

/** Unknown readings must not silently select the first advertised preset. */
export function numericSelectControl(props:Omit<SelectProps,'value'|'options'>&{
 value:number|null|undefined;
 options:Record<number,string>|{value:number;label:string}[];
}){
 const {value,options}=props;
 if(value==null)return selectControl({...props,value:'',options:[{value:'',label:t('setting_control.3b33079800')}]});
 // Keep the device's preset order in both the desktop picker and Control Center.
 const rows=Array.isArray(options)?options:Object.entries(options).map(([value,label])=>({value:Number(value),label}));
 const known=rows.some(row=>row.value===value);
 return selectControl({...props,value,options:known?rows:[...rows,{value,label:t('setting_control.3e44eb93b8',{p0:value})}]});
}
// Explicit binary semantics: a pair of arbitrary choices is still a menu.
const binaryKeys=new Set(['auto_pause','dual_enabled','dual','low_latency','latency','swipe','head_motion_enabled','noisy_volume']);
export function settingControl(group:string,key:string,label:string,value:number|null|undefined,options:Record<number,string>,disabled:boolean,description?:string){
 const entries=Object.entries(options),binary=binaryKeys.has(key),off=key==='swipe'?255:0,on=key==='swipe'?0:1;
 const known=value===off||value===on;
 const props={id:`${group}-${key}`,label,describedBy:description?`${group}-${key}-description`:undefined,data:{[group]:key},disabled};
 if(binary&&entries.every(([v])=>Number(v)===off||Number(v)===on))return `<span class="switch-control">${known?'':`<span class="muted switch-status">${t('setting_control.3b33079800')}</span>`}${switchControl({...props,data:{...props.data,on,off},checked:value===on,disabled:disabled||!known||entries.length!==2})}</span>`;
 return numericSelectControl({...props,value,options});
}
export function settingValue(control:HTMLSelectElement|HTMLInputElement){return control instanceof HTMLInputElement?Number(control.checked?control.dataset.on:control.dataset.off):Number(control.value)}
