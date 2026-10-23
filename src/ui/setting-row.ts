import {glyph,type IconName} from '../icons.ts';
import {attributes,escapeHtml} from './html.ts';

export type SettingRowProps={
 label:string;
 description?:string;
 icon?:IconName;
 /** Trusted markup from a control or another component, never raw device text. */
 content:string;
 layout?:'feature'|'setting';
 className?:string;
 controlId?:string;
 readOnly?:boolean;
 waiting?:boolean;
};

export function settingRow({label,description,icon,content,layout='feature',className,controlId,readOnly=false,waiting=false}:SettingRowProps):string {
 const tag=readOnly?'div':'label';
 const copy=`${escapeHtml(label)}${description?`<small${attributes({class:'setting-description',id:controlId?`${controlId}-description`:undefined})}>${escapeHtml(description)}</small>`:''}`;
 const copyClass=[layout==='setting'?'line-copy':'feature-label',icon&&layout==='setting'?'feature-label':''].filter(Boolean).join(' ');
 return `<${tag}${attributes({class:[layout==='setting'?'setting-line':'feature-row',className].filter(Boolean).join(' '),for:readOnly?undefined:controlId,'data-waiting':waiting?'true':undefined})}><span${attributes({class:copyClass||undefined})}>${icon?glyph(icon):''}${layout==='feature'||icon?`<span>${copy}</span>`:copy}</span>${content}</${tag}>`;
}
