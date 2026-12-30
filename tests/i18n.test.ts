import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveLocale,languagePreference,setLocale,t,localizeMetadata} from '../src/i18n.ts';
import {localizeDiagnostic} from '../src/diagnostic-copy.ts';
import zh from '../src/locales/zh-CN.json' with {type:'json'};
import en from '../src/locales/en.json' with {type:'json'};
import native from '../src/locales/native-diagnostics.json' with {type:'json'};

setLocale('en');
const {deviceProfiles}=await import('../src/catalog.ts');
const {supportedCards,demoSupported}=await import('../src/supported.ts');
const {studioCards,demoStudio}=await import('../src/studio.ts');
const {studioExtraCards,demoStudioExtra,studioExtraSources}=await import('../src/studio-extra.ts');
const {renderNotificationSettings}=await import('../src/notification-settings.ts');
const {renderStartupSettings}=await import('../src/startup-settings.ts');
const {renderLanguageSettings}=await import('../src/language-settings.ts');
const {renderSidebar}=await import('../src/ui/sidebar.ts');
const {renderProductCatalog}=await import('../src/product-catalog.ts');
const {productColor}=await import('../src/appearance.ts');
const {EventTracker,defaults}=await import('../src/model.ts');
const {labels}=await import('../src/features.ts');
const {studioModes,studioEq}=await import('../src/studio.ts');
const {ancCycleChoices}=await import('../src/studio-extra.ts');
const {supportedLabels}=await import('../src/supported.ts');
const {settingDescription,freeclipEqDescription}=await import('../src/ui/setting-copy.ts');

test('already-loaded label tables and setting renderers follow repeated live language changes',()=>{
 const keys=Object.keys(labels),choices=Object.keys(ancCycleChoices),snapshot=demoStudio();
 const before=JSON.stringify(snapshot);
 for(const locale of ['zh-CN','en','zh-CN','en'] as const){
  setLocale(locale);
  assert.deepEqual(Object.keys(labels),keys);assert.deepEqual(Object.keys(ancCycleChoices),choices);
  const strings=[...Object.values(labels),...Object.values(studioModes),...Object.values(studioEq),...Object.values(supportedLabels),...Object.values(studioExtraSources),...Object.values(ancCycleChoices),settingDescription('swipe')!,freeclipEqDescription()];
  const studio=studioCards(snapshot,false,true);
  for(const [key,supportedKey,text] of [
   ['auto_pause','auto_pause',locale==='en'?'Pause when removed':'摘下自动暂停'],
   ['dual_enabled','dual',locale==='en'?'Connect to two devices at once':'同时连接两台设备'],
  ]){
   assert.equal(settingDescription(key),undefined);
   assert.equal(labels[key],text);assert.equal(supportedLabels[supportedKey],text);
   assert.ok(studio.includes('aria-label="'+text+'"'));assert.ok(studio.includes('>'+text+'<'));
  }
  if(locale==='en'){
   for(const text of strings)assert.doesNotMatch(text,/\p{Script=Han}/u);
   assert.match(studioCards(snapshot,false,true),/Active noise cancellation/);
   assert.match(studioExtraCards([],false,true),/Double-tap action/);
   assert.equal(supportedLabels.spatial,'Spatial audio');
  }else{
   for(const text of strings)assert.match(text,/\p{Script=Han}/u);
   assert.match(studioCards(snapshot,false,true),/主动降噪/);
   assert.equal(supportedLabels.spatial,'空间音频');
  }
  assert.equal(JSON.stringify(snapshot),before,'language changes must not invalidate device state');
 }
});

test('existing feedback relocalizes in both directions without losing values or unknown OS details',()=>{
 const original='写入后未能回读，请勿重复操作；响应超时';
 setLocale('en');const translated=localizeDiagnostic(original);
 setLocale('zh-CN');assert.equal(localizeDiagnostic(translated),'设置已发送，请先核对耳机当前状态。响应超时');
 setLocale('en');const saved=localizeDiagnostic('原操作未确认，已读取当前组合');
 setLocale('zh-CN');assert.equal(localizeDiagnostic(saved),'原操作未确认，已读取当前组合');
 assert.equal(localizeDiagnostic('Vendor-specific error 0xDEAD'),'Vendor-specific error 0xDEAD');
 setLocale('en');
});

test('every short native message can be shown in either language without losing diagnostic values',()=>{
 for(const {source,display,translation} of native){
  if(!display)continue;
  const fill=(text:string)=>{let n=321;return text.replace(/\{[^{}]*\}/g,()=>String(++n))};
  setLocale('zh-CN');const initial=localizeDiagnostic(fill(source));
  assert.equal(initial,fill(display),source);
  setLocale('en');const english=localizeDiagnostic(initial);
  assert.equal(english,fill(translation),source);
  setLocale('zh-CN');assert.equal(localizeDiagnostic(english),initial,source);
 }
 setLocale('en');
});

test('preference controls keep their identities and values when their language changes',()=>{
 const state={enabled:true,busy:false,error:''};
 const markup=()=>renderStartupSettings(state,true)+renderLanguageSettings()+renderNotificationSettings(defaults,'native',{status:null,busy:null,error:'',feedback:''});
 setLocale('zh-CN');const chinese=markup();setLocale('en');const english=markup();
 const ids=(s:string)=>[...s.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
 assert.deepEqual(ids(chinese),ids(english));
 for(const html of [chinese,english]){assert.match(html,/id="language-settings"/);assert.match(html,/id="startup-settings"/);assert.match(html,/id="notification-settings"/);assert.match(html,/checked/);}
 assert.equal(state.enabled,true);
});

test('catalogs have identical keys, nonempty English, no untranslated copy or missing parameters',()=>{
 assert.deepEqual(Object.keys(en).sort(),Object.keys(zh).sort());
 const slots=(s:string)=>[...s.matchAll(/\{\w+\}/g)].map(m=>m[0]).sort();
 for(const [key,value] of Object.entries(en)){
  assert.ok(value.trim(),key);assert.doesNotMatch(value,/\p{Script=Han}/u,key);
  assert.deepEqual(slots(value),slots(zh[key as keyof typeof zh]),key);
 }
 const fields=(s:string)=>s.match(/\{[^{}]*\}/g)??[];
 for(const {source,translation,display} of native){
  assert.doesNotMatch(translation,/\p{Script=Han}/u,source);
  if(display){
   assert.deepEqual(fields(display),fields(source),source);
   assert.deepEqual(fields(translation),fields(source),source);
  }
 }
});

test('language resolution uses explicit choices, the first system language, and a stable fallback',()=>{
 assert.equal(resolveLocale('en',['zh-CN']),'en');assert.equal(resolveLocale('zh-CN',['en-US']),'zh-CN');
 for(const language of ['zh','zh-CN','zh-Hans','zh-TW'])assert.equal(resolveLocale('system',[language]),'zh-CN');
 for(const language of ['en-US','en-GB','de-DE'])assert.equal(resolveLocale('system',[language,'zh-CN']),'en');
 assert.equal(resolveLocale('system',[]),'zh-CN');
 for(const value of [null,'',{},'fr','__proto__'])assert.equal(languagePreference(value),'system');
 assert.equal(languagePreference('en'),'en');assert.equal(languagePreference('zh-CN'),'zh-CN');
});

test('English renderers cover every device profile, experimental states, preferences and accessibility copy',()=>{
 setLocale('en');
 const html=[renderSidebar([],undefined,'settings'),renderStartupSettings({enabled:false,busy:false,error:''},true),
  renderNotificationSettings(defaults,'native',{status:null,busy:null,error:'',feedback:''}),
  studioCards(demoStudio(),false,true),studioExtraCards(Object.keys(studioExtraSources).map(demoStudioExtra),false,true),
  ...deviceProfiles.filter(p=>p.kind!=='studio'&&p.kind!=='freeclip').map(p=>supportedCards(p.kind,demoSupported(p.kind),false,true)),
  productColor('freeclip',{model_id:'00014B',color_id:'07'})].join('\n');
 assert.doesNotMatch(html,/\p{Script=Han}/u);assert.doesNotMatch(html,/\{p\d+\}/);
 assert.match(html,/Preferences/);assert.match(html,/Noise cancellation/);assert.match(html,/Purple/);
 assert.match(renderLanguageSettings(),/value="en"/);assert.match(renderLanguageSettings(),/简体中文/);
 assert.match(renderProductCatalog(true,[]),/Collector&#39;s Edition/);
});

test('native diagnostics translate nested errors and formatted codes without losing unknown details',()=>{
 setLocale('en');
 assert.equal(localizeDiagnostic('响应超时'),'Response timed out');
 assert.equal(localizeDiagnostic('写入后未能回读，请勿重复操作；响应超时'),'Setting sent. Check the current headphone state before trying again. Response timed out');
 assert.equal(localizeDiagnostic('耳机控制通道接收失败 (WSA 10054，已接收 2/9 字节)；蓝牙音频连接状态单独显示'),'Headphone control channel receive failed (WSA 10054, received 2/9 bytes).');
 assert.equal(localizeDiagnostic('Vendor-specific error 0xDEAD'),'Vendor-specific error 0xDEAD');
 assert.equal(localizeMetadata('我的耳机'),'我的耳机');
});

test('changing display language preserves notification deduplication and user device names',()=>{
 setLocale('en');
 const d={id:'device',name:'我的耳机 <test>',kind:'freeclip' as const,connected:true};
 const r={model:'test',firmware:'v1',battery:[10],eq:null,presets:[],sampled:Date.now()};
 const tracker=new EventTracker();const notice=tracker.connections([d],defaults)[0];
 assert.equal(notice.title,'Headphones connected');assert.equal(notice.detail,d.name);
 assert.equal(tracker.battery(d,r,defaults).length,1);
 setLocale('zh-CN');
 assert.deepEqual(tracker.connections([d],defaults),[]);assert.deepEqual(tracker.battery(d,r,defaults),[]);
 tracker.battery(d,{...r,battery:[90]},defaults);assert.equal(tracker.battery(d,r,defaults).length,1);
 setLocale('en');
});

test('translations keep untrusted placeholders as values and preserve the Chinese fallback',()=>{
 setLocale('en');assert.equal(t('notice.connection',{device:'设备 {device} $&'}),'设备 {device} $& connected');
 setLocale('zh-CN');assert.equal(t('language.title'),'界面语言');assert.equal(localizeDiagnostic('响应超时'),'响应超时');
 assert.equal(t('notice.connection',{device:'耳机'}),'耳机已连接');setLocale('en');
});
