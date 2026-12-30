import messages from './locales/native-diagnostics.json' with {type:'json'};
import zh from './locales/zh-CN.json' with {type:'json'};
import en from './locales/en.json' with {type:'json'};
import {currentLocale} from './i18n.ts';
const escapePattern=(s:string)=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
// Normalize positional Rust placeholders while retaining named UI parameters.
const positional=(s:string)=>{let i=0;return s.replace(/\{[^{}]*\}/g,()=>`{arg${i++}}`)};
type Copy={zh:string;en:string};
type Template=Copy&{prefix:string;slots:string[];pattern:RegExp;weight:number};

function buildIndex(){
 const exact=new Map<string,Copy>();
 const templates:Template[]=[];
 function add(pair:Copy,raw?:string){
  for(const source of new Set(raw?[raw,pair.zh,pair.en]:[pair.zh,pair.en])){
   if(!source.includes('{')){
    if(!exact.has(source))exact.set(source,pair);
    continue;
   }
   const parts=source.split(/(\{\w+\})/g);
   const slots=parts.filter((_,i)=>i%2).map(s=>s.slice(1,-1));
   const pattern=new RegExp('^'+parts.map((s,i)=>i%2?'([\\s\\S]*?)':escapePattern(s)).join('')+'$');
   templates.push({...pair,slots,pattern,prefix:parts[0],weight:source.replace(/\{\w+\}/g,'').length});
  }
 }
 // Native strings remain intact as lookup keys. Display text can be shorter
 // and can still be translated again after the user changes language.
 for(const {source,display,translation} of messages){
  add({zh:positional(display??source),en:positional(translation)},positional(source));
 }
 for(const [key,value] of Object.entries(zh))add({zh:value,en:en[key as keyof typeof en]});
 templates.sort((a,b)=>b.weight-a.weight);
 return {exact,templates};
}

// A normal launch with no feedback should not compile any diagnostic templates.
let index:ReturnType<typeof buildIndex>|undefined;
/** Relocalize retained app feedback at render time, without changing raw state or unknown OS details. */
export function localizeDiagnostic(value:string|null|undefined,depth=0):string{
 if(!value||depth>6)return value??'';
 const {exact,templates}=index??=buildIndex();
 const lang=currentLocale()==='en'?'en':'zh';
 const literal=exact.get(value);
 if(literal)return literal[lang];
 for(const copy of templates){
  if(copy.prefix&&!value.startsWith(copy.prefix))continue;
  const {pattern,slots}=copy;
  const match=value.match(pattern);if(!match)continue;
  const params=Object.fromEntries(slots.map((name,i)=>[name,match[i+1]]));
  return copy[lang].replace(/\{(\w+)\}/g,(slot,name)=>Object.hasOwn(params,name)?localizeDiagnostic(params[name],depth+1):slot);
 }
 return value;
}
