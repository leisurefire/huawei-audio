import {test} from 'node:test';import assert from 'node:assert/strict';
import {studioValid,studioLevels,demoStudio,mergeStudioSetting,invalidateStudioSetting} from '../src/studio.ts';
test('Studio unknown modes and levels never become writable',()=>{const s=demoStudio();assert.equal(studioValid(s),true);assert.equal(studioValid({...s,anc:{mode:9,level:0}}),false);assert.equal(studioValid({...s,anc:{mode:2,level:3}}),false);assert.deepEqual(Object.keys(studioLevels(0)),[]);assert.equal(s.reading.eq,1);assert.deepEqual(s.reading.presets,[1,2,3])});
test('targeted updates preserve unrelated data and battery timestamp',()=>{
 const original=demoStudio();let s=original;
 for(const u of [{key:'mode',value:2,anc:{mode:2,level:2}},{key:'level',value:1,anc:{mode:2,level:1}},{key:'auto_pause',value:0,anc:null},{key:'eq',value:2,anc:null},{key:'dual_enabled',value:0,anc:null}]){
  s=mergeStudioSetting(s,u);assert.equal(s.peers,original.peers);assert.equal(s.reading.battery,original.reading.battery);assert.equal(s.reading.sampled,original.reading.sampled);
 }
 assert.deepEqual(s.anc,{mode:2,level:1});assert.equal(s.auto_pause,0);assert.equal(s.reading.eq,2);assert.equal(s.dual_enabled,0);assert.equal(original.reading.eq,1);assert.equal(original.anc?.mode,1);
});
test('uncertain setting only invalidates its own control',()=>{
 const s=demoStudio();
 for(const key of ['mode','level','auto_pause','eq','dual_enabled']){
  const next=invalidateStudioSetting(s,key);assert.equal(next.peers,s.peers);assert.equal(next.reading.battery,s.reading.battery);
  assert.equal(next.anc,key==='mode'||key==='level'?null:s.anc);assert.equal(next.auto_pause,key==='auto_pause'?null:s.auto_pause);assert.equal(next.reading.eq,key==='eq'?null:s.reading.eq);assert.equal(next.dual_enabled,key==='dual_enabled'?null:s.dual_enabled);
 }
});
