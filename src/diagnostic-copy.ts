import messages from './locales/native-diagnostics.json' with {type:'json'};
import zh from './locales/zh-CN.json' with {type:'json'};
import en from './locales/en.json' with {type:'json'};
import {currentLocale} from './i18n.ts';
const escapePattern=(s:string)=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
// Normalize positional Rust placeholders while retaining named UI parameters.
const positional=(s:string)=>{let i=0;return s.replace(/\{[^{}]*\}/g,()=>`{arg${i++}}`)};
const pairs=[...messages.map(({source,translation})=>({zh:positional(source),en:positional(translation)})),
 ...Object.entries(zh).map(([key,value])=>({zh:value,en:en[key as keyof typeof en]}))];
const patterns=pairs.flatMap(pair=>[pair.zh,pair.en].map(source=>{
 const parts=source.split(/(\{\w+\})/g),slots=parts.filter((_,i)=>i%2).map(s=>s.slice(1,-1));
 return {...pair,slots,pattern:new RegExp('^'+parts.map((s,i)=>i%2?'([\\s\\S]*?)':escapePattern(s)).join('')+'$'),weight:source.replace(/\{\w+\}/g,'').length};
})).sort((a,b)=>b.weight-a.weight);
/** Relocalize retained app feedback at render time, without changing raw state or unknown OS details. */
export function localizeDiagnostic(value:string|null|undefined,depth=0):string{
 if(!value||depth>6)return value??'';
 for(const {pattern,slots,...copy} of patterns){
  const match=value.match(pattern);if(!match)continue;
  const params=Object.fromEntries(slots.map((name,i)=>[name,match[i+1]]));
  return copy[currentLocale()==='en'?'en':'zh'].replace(/\{(\w+)\}/g,(slot,name)=>Object.hasOwn(params,name)?localizeDiagnostic(params[name],depth+1):slot);
 }
 return value;
}
