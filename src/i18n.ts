import zh from './locales/zh-CN.json' with {type:'json'};
import en from './locales/en.json' with {type:'json'};

export type Locale='zh-CN'|'en';
export type LanguagePreference='system'|Locale;
export type MessageKey=keyof typeof zh;
export const languageStorageKey='display-language-v1';
export function languagePreference(value:unknown):LanguagePreference{return value==='zh-CN'||value==='en'?value:'system'}
export function resolveLocale(preference:LanguagePreference,languages:readonly string[]):Locale{
 if(preference!=='system')return preference;
 // Match the user's first system language; unsupported languages use English.
 return /^zh(?:-|$)/i.test(languages[0]??'zh-CN')?'zh-CN':'en';
}
export function readLanguagePreference():LanguagePreference{if(typeof window==='undefined')return 'system';try{return languagePreference(localStorage.getItem(languageStorageKey))}catch{return 'system'}}
const systemLanguages=()=>typeof window==='undefined'?['zh-CN']:navigator.languages.length?navigator.languages:[navigator.language];
let locale:Locale=resolveLocale(readLanguagePreference(),systemLanguages());
export const currentLocale=()=>locale;
/** Update the current document without navigating or replacing the WebView. */
export function setLocale(value:Locale){locale=value;updateDocumentLanguage();}
export function syncLanguagePreference(){setLocale(resolveLocale(readLanguagePreference(),systemLanguages()));}
/** Stable label tables resolve on access so enumeration and existing consumers stay live. */
export function localizedLabels<T extends Record<string,MessageKey>>(messages:T):{[K in keyof T]:string}{
 return Object.defineProperties({},Object.fromEntries(Object.entries(messages).map(([name,key])=>[name,{enumerable:true,get:()=>t(key)}]))) as {[K in keyof T]:string};
}
export function t(key:MessageKey,params:Record<string,unknown>={}):string{
 const template=(locale==='en'?en[key]:zh[key])??zh[key];
 return template.replace(/\{(\w+)\}/g,(match,name)=>Object.hasOwn(params,name)?String(params[name]):match);
}
const sourceKeys=new Map(Object.entries(zh).map(([key,value])=>[value,key as MessageKey]));
/** Only for app-owned metadata, never user names, addresses or protocol identifiers. */
export function localizeMetadata(value:string):string{const key=sourceKeys.get(value);return key?t(key):value;}
export function saveLanguagePreference(value:LanguagePreference){localStorage.setItem(languageStorageKey,value);}
export function updateDocumentLanguage(){if(typeof document!=='undefined')document.documentElement.lang=locale;}
updateDocumentLanguage();
