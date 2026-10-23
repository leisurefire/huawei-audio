import {attributes,escapeHtml,type Attributes} from './html.ts';

type ControlProps={id?:string;label:string;describedBy?:string;disabled?:boolean;data?:Record<string,string|number>;previewState?:string};
function controlAttributes({id,label,describedBy,disabled,data,previewState}:ControlProps):Attributes {
 return {id,'aria-label':label,'aria-describedby':describedBy,disabled,'data-preview-state':previewState,
  ...Object.fromEntries(Object.entries(data??{}).map(([key,value])=>[`data-${key}`,value]))};
}

export type SelectOption={value:string|number;label:string;disabled?:boolean};
export type SelectProps=ControlProps&{value?:string|number|null;options:readonly SelectOption[]};
export function selectControl(props:SelectProps):string {
 return `<select${attributes(controlAttributes(props))}>${props.options.map(option=>`<option${attributes({value:option.value,selected:props.value!=null&&String(option.value)===String(props.value),disabled:option.disabled})}>${escapeHtml(option.label)}</option>`).join('')}</select>`;
}

export type SwitchProps=ControlProps&{checked:boolean};
export function switchControl(props:SwitchProps):string {
 return `<input type="checkbox" role="switch"${attributes({...controlAttributes(props),checked:props.checked})}>`;
}
