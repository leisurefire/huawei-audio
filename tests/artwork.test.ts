import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {deviceProfiles} from '../src/catalog.ts';
import {productArtwork,resolveProductArtwork,productImage,productColor,catalogArtwork} from '../src/appearance.ts';
import {currentLocale,setLocale} from '../src/i18n.ts';

test('every exact device name has an artwork entry, including protocol-sharing aliases',()=>{
 for(const profile of deviceProfiles)for(const name of profile.names){
  const entries=productArtwork.filter(p=>p.kind===profile.kind&&p.names.includes(name));
  assert.equal(entries.length,1,`${name}: one explicit appearance policy`);
 }
 for(const entry of productArtwork){
  const valid=Object.keys(entry.colors).sort((a,b)=>parseInt(a,16)-parseInt(b,16));
  assert.equal(entry.defaultColorId,valid[0]??null,`${entry.names[0]}: minimum color ID`);
  if(!valid.length)assert.ok(entry.missingReason,`${entry.names[0]}: missing assets explained`);
 }
});

test('all product artwork is bundled locally, valid PNG, and referenced by exact IDs',()=>{
 for(const entry of productArtwork)for(const [colorId,color] of Object.entries(entry.colors)){
  assert.match(entry.modelId??'',/^[0-9A-F]{6}$/);assert.match(colorId,/^[0-9A-F]{2}$/);
  assert.match(color.image,/^\/products\/[a-zA-Z0-9][a-zA-Z0-9._-]*\.png$/);
  assert.ok(color.name);assert.match(color.source,/^https:\/\//);
  const png=readFileSync(new URL('../public'+color.image,import.meta.url));
  assert.deepEqual([...png.subarray(0,8)],[137,80,78,71,13,10,26,10],color.image);
  assert.ok(png.readUInt32BE(16)>0&&png.readUInt32BE(20)>0,color.image);
  for(const name of entry.names){
   const selected=resolveProductArtwork(entry.kind,{model_id:entry.modelId!,color_id:colorId},name);
   assert.equal(selected.image,color.imageColorId&&color.imageColorId!==colorId?selected.fallbackImage:color.image);assert.equal(selected.colorName,color.name);assert.equal(selected.identified,true);
   assert.equal(selected.imageIsDefault,!!color.imageColorId&&color.imageColorId!==colorId);assert.equal(selected.colorLabel,color.name);
  }
 }
 for(const entry of productArtwork.filter(p=>p.fallback)){
  assert.equal(entry.modelId,null);assert.equal(entry.defaultColorId,null);
  assert.match(entry.fallback!.image,/^\/products\/[a-zA-Z0-9][a-zA-Z0-9._-]*\.png$/);
  const png=readFileSync(new URL('../public'+entry.fallback!.image,import.meta.url));
  assert.deepEqual([...png.subarray(0,8)],[137,80,78,71,13,10,26,10],entry.fallback!.image);
  assert.match(productColor(entry.kind,null,entry.names[0]),/产品示意/);
 }
});

test('absent, invalid and foreign color identities use the same model minimum without claiming detection',()=>{
 for(const entry of productArtwork){
  const minimum=Object.keys(entry.colors).sort((a,b)=>parseInt(a,16)-parseInt(b,16))[0];
  for(const name of entry.names)for(const identity of [undefined,null,{model_id:'FFFFFF',color_id:minimum??'00'},{model_id:entry.modelId??'FFFFFF',color_id:'ZZ'}]){
   const selected=resolveProductArtwork(entry.kind,identity,name);
   assert.equal(selected.image,minimum?entry.colors[minimum].image:entry.fallback?.image??null,name);
   assert.equal(selected.identified,false);assert.equal(selected.imageIsDefault,true);
   if(minimum&&entry.colors[minimum].name==='默认色')assert.equal(selected.colorLabel,'默认色');
   else assert.match(selected.colorLabel,minimum?/（默认）/:entry.fallback?/产品示意/:/未识别/);
   assert.match(productColor(entry.kind,identity,name),/data-color-identified="false"/);
  }
 }
});

test('generic model colors appear once in the device and catalog across languages',()=>{
 const original=currentLocale();
 try{
  for(const locale of ['zh-CN','en'] as const){
   setLocale(locale);
   const label=locale==='en'?'Default color':'默认色';
   const name='HUAWEI FreeBuds 4i';
   const selected=resolveProductArtwork('buds4i',null,name);
   assert.equal(selected.colorLabel,label);
   assert.equal(selected.description,name+' · '+label);
   const {image,color}=catalogArtwork('buds4i',name);
   assert.equal(color,'');
   assert.ok(image.includes('aria-label="'+selected.description+'"'));
   assert.equal(image.match(/decoding="async"/g)?.length,1);
   assert.ok(image.includes('loading="lazy"'));
   assert.ok(!productImage('buds4i',null,name).includes('loading="lazy"'));
  }
 }finally{setLocale(original)}
});

test('ambiguous aliases never borrow another brand image and color words cannot choose product images',()=>{
 for(const entry of productArtwork.filter(p=>p.kind==='buds4i'))for(const name of entry.names){
  const selected=resolveProductArtwork('buds4i',null,name);
  if(name.startsWith('HONOR')&&selected.image)assert.ok(!selected.profile?.names.some(n=>n.startsWith('HUAWEI')));
 }
 for(const entry of productArtwork){
  const expected=productImage(entry.kind,undefined,entry.names[0]);
  assert.equal(productImage(entry.kind,'black gold 紫色',entry.names[0]),expected);
  assert.equal(productImage(entry.kind,undefined,entry.names[0]),expected);
 }
 const unknown=productImage('unlisted',{model_id:'00003B',color_id:'02'},'<未知设备>');
 assert.match(unknown,/&lt;未知设备&gt;/);assert.match(unknown,/外观示意/);assert.doesNotMatch(unknown,/<img/);
});

test('exact appearance IDs are case-insensitive but not guessed from truncated numbers',()=>{
 for(const entry of productArtwork){
  const code=Object.keys(entry.colors).at(-1);if(!entry.modelId||!code)continue;
  const exact=resolveProductArtwork(entry.kind,{model_id:entry.modelId.toLowerCase(),color_id:code.toLowerCase()},entry.names[0]);
  assert.equal(exact.identified,true);
  const truncated=resolveProductArtwork(entry.kind,{model_id:entry.modelId.replace(/^0+/,''),color_id:code},entry.names[0]);
  if(entry.modelId.startsWith('0'))assert.equal(truncated.identified,false);
 }
 for(const identity of [{},{model_id:151,color_id:2},{model_id:null,color_id:null}]){
  const selected=resolveProductArtwork('studio',identity as any);
  assert.equal(selected.identified,false);assert.ok(productImage('studio',identity as any).includes('（默认）'));
 }
});
