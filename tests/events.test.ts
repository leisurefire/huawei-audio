import {test} from 'node:test';import assert from 'node:assert/strict';
import {acceptsEvent,mergeBatteryEvent,readingChange,validAnc,type DeviceEvent} from '../src/events.ts';
import {chargingLabel,type Device,type Reading} from '../src/model.ts';
const device:Device={id:'fixture',kind:'freeclip',name:'Fixture',connected:true};
const event:DeviceEvent={id:'fixture',model:'BTFT0017',sequence:1,sampled:2000,battery:[70,null,null,null],charging:true,anc:null,in_ear:null,peers_changed:false};
const reading:Reading={model:'BTFT0017',firmware:'fixture',battery:[80,80,79,60],charging:null,eq:9,presets:[1,9],sampled:1000};
test('reading updates distinguish timestamps, charge, identity and EQ options',()=>{
 assert.equal(readingChange(undefined,reading),'full');
 assert.equal(readingChange(reading,{...structuredClone(reading),sampled:2000}),'none');
 for(const patch of [{charging:true},{charging:false},{battery:[80,80,79,0]},{battery:[80,80,79]}]){
  assert.equal(readingChange(reading,{...reading,...patch}),'battery');
 }
 for(const patch of [{firmware:'v2'},{model:'other'},{appearance:{model_id:'00003B',color_id:'02'}},{eq:1},{presets:[9,1]},{presets:[]}]){
  assert.equal(readingChange(reading,{...reading,...patch}),'full');
 }
});
test('charging unknown is distinct from an explicit not-charging state',()=>{assert.equal(chargingLabel(),'充电状态未知');assert.equal(chargingLabel(reading),'充电状态未知');assert.equal(chargingLabel({...reading,charging:false}),'未在充电');assert.equal(chargingLabel({...reading,charging:true}),'正在充电')});
test('events require current connection epoch, exact model and bounded age',()=>{
 assert.equal(acceptsEvent(event,device,1000,3000),true);
 assert.equal(acceptsEvent(event,{...device,kind:'freeclip2'},1000,3000),false);
 assert.equal(acceptsEvent(event,{...device,kind:'buds7'},1000,3000),false);
 for(const [e,d,since,now] of [[event,{...device,connected:false},1000,3000],[event,undefined,1000,3000],[{...event,id:'other'},device,1000,3000],[{...event,model:'BTFM0001'},device,1000,3000],[event,device,2500,3000],[event,device,1000,1000],[event,device,1000,63000]] as const)assert.equal(acceptsEvent(e,d,since,now),false);
});
test('partial battery events preserve absent slots, EQ and freshness of unreported values',()=>{
 const next=mergeBatteryEvent(reading,event);assert.deepEqual(next.battery,[70,80,79,60]);assert.equal(next.charging,true);assert.equal(next.eq,9);assert.equal(next.sampled,1000);assert.equal(reading.charging,null);
 assert.equal(mergeBatteryEvent(reading,{...event,sampled:999}),reading);
 assert.equal(mergeBatteryEvent(reading,{...event,model:'BTFM0001'}),reading);
 assert.deepEqual(mergeBatteryEvent(reading,{...event,battery:[101,-1,2.5,null],charging:null}).battery,reading.battery);
 assert.equal(mergeBatteryEvent(reading,{...event,battery:[70,70,69,60]}).sampled,2000);
 assert.equal(mergeBatteryEvent({...reading,charging:false},{...event,battery:null,charging:null}).charging,false);
});
test('Studio ANC events cannot unlock unknown modes or levels',()=>{
 for(const a of [null,{mode:3,level:0},{mode:1,level:4},{mode:2,level:3},{mode:1,level:-1}])assert.equal(validAnc(a),false);
 for(const a of [{mode:0,level:0},{mode:1,level:3},{mode:2,level:1},{mode:2,level:2}])assert.equal(validAnc(a),true);
});
