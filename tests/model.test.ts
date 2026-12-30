import {test} from 'node:test';import assert from 'node:assert/strict';
import {deviceProfiles} from '../src/catalog.ts';
import {EventTracker,capability,defaults,preferences,type Device,type Reading} from '../src/model.ts';
const d:Device={id:'1',name:'HUAWEI FreeClip',kind:'freeclip',connected:true};
const r:Reading={model:'BTFT0017',firmware:'HarmonyOS 6.0.0.296(F001H003C00)',battery:[15,15,18,null],eq:1,presets:[1,9],sampled:1000};
test('initial connection notifies once, repeated snapshots deduplicate, disconnect and reconnect notify',()=>{const t=new EventTracker();assert.equal(t.connections([d],defaults)[0].kind,'connected');assert.deepEqual(t.connections([d],defaults),[]);assert.equal(t.connections([{...d,connected:false}],defaults)[0].kind,'disconnected');assert.equal(t.connections([d],defaults)[0].kind,'connected');assert.deepEqual(t.connections([d],defaults),[])});
test('removed device emits one disconnect',()=>{const t=new EventTracker();t.connections([d],defaults);assert.equal(t.connections([],defaults).length,1);assert.equal(t.connections([],defaults).length,0)});
test('low battery hysteresis, unknown and stale data',()=>{const t=new EventTracker();assert.equal(t.battery(d,r,defaults,1000).length,1);assert.equal(t.battery(d,r,defaults,1001).length,0);t.battery(d,{...r,battery:[30,null,null,null]},defaults,1002);assert.equal(t.battery(d,r,defaults,1003).length,1);assert.equal(new EventTracker().battery(d,r,defaults,70000).length,0);assert.equal(new EventTracker().battery(d,{...r,battery:[null,null,null,null]},defaults,1000).length,0)});
test('low battery thresholds migrate without changing notification choices and keep five points of hysteresis',()=>{
 for(const invalid of [null,'10',0,12.5,99,{}])assert.equal(preferences(JSON.stringify({lowThreshold:invalid})).lowThreshold,20);
 assert.deepEqual(preferences('{"connected":false,"low":false}'),{...defaults,connected:false,low:false});
 for(const lowThreshold of [10,15,20,25,30]){
  const tracker=new EventTracker(),prefs=preferences(JSON.stringify({lowThreshold}));
  const sample=(value:number)=>tracker.battery(d,{...r,battery:[91,88,null,value]},prefs,1000);
  assert.equal(sample(lowThreshold+1).length,0);
  assert.equal(sample(lowThreshold).length,1);
  assert.equal(sample(lowThreshold+5).length,0);
  assert.equal(sample(lowThreshold-1).length,0);
  assert.equal(sample(lowThreshold+6).length,0);
  assert.equal(sample(lowThreshold).length,1);
 }
});
test('muted notifications preserve state',()=>{const t=new EventTracker();t.connections([],defaults);assert.equal(t.connections([d],{...defaults,connected:false}).length,0);assert.equal(t.connections([d],defaults).length,0);assert.equal(t.battery(d,r,{...defaults,low:false},1000).length,0);assert.equal(t.battery(d,r,defaults,1001).length,0)});
test('capabilities exclude FreeClip ANC and unverified Studio writes',()=>{assert.equal(capability(d,r).anc,'unsupported');assert.equal(capability(d,r).eq,true);assert.equal(capability(d,{...r,presets:[]}).eq,false);assert.equal(capability({...d,kind:'studio'},r).eq,false);assert.equal(capability({...d,kind:'studio'},r).read,true)});
test('preferences tolerate malformed persisted data',()=>{assert.deepEqual(preferences('null'),defaults);assert.deepEqual(preferences('{bad'),defaults);assert.deepEqual(preferences('{"theme":"bad","connected":3}'),defaults)});

 test('every catalog name can notify on first discovery and reconnect, including glasses',()=>{
  for(const p of deviceProfiles)for(const name of p.names){
   const t=new EventTracker();const device:Device={id:name,name,kind:p.kind,connected:true};
   const first=t.connections([device],defaults);assert.equal(first.length,1);assert.equal(first[0].device_kind,p.kind);assert.equal(first[0].title,p.form==='glasses'?'眼镜已连接':'耳机已连接');
   assert.equal(t.connections([{...device,connected:false}],{...defaults,disconnected:false}).length,0);
   const second=t.connections([device],defaults);assert.equal(second.length,1);assert.notEqual(first[0].event_id,second[0].event_id);
   assert.equal(t.connections([device],defaults).length,0);
  }
 });
 test('initial offline devices and muted connections stay silent, previews can suppress baseline',()=>{
  assert.deepEqual(new EventTracker().connections([{...d,connected:false}],defaults),[]);
  const muted=new EventTracker();assert.deepEqual(muted.connections([d],{...defaults,connected:false}),[]);assert.deepEqual(muted.connections([d],defaults),[]);
  const preview=new EventTracker(false);assert.deepEqual(preview.connections([d],defaults),[]);preview.connections([],defaults);assert.equal(preview.connections([d],defaults).length,1);
 });
