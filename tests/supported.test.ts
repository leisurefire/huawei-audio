import {test} from 'node:test';
import assert from 'node:assert/strict';
import {deviceProfiles,batterySlots,isDeviceKind,isExtended} from '../src/catalog.ts';
import {capability} from '../src/model.ts';
import {productImage} from '../src/appearance.ts';
import {demoSupported,supportedOptionLabel,stateValue,supportedCards,mergeSupportedUpdate,invalidateSupportedControl,latestSupportedReading,supportedPeerSheet} from '../src/supported.ts';
test('FreeClip 2 extras are opt-in, preserve mode semantics and invalidate the entire shared state',()=>{
 const s=demoSupported('freeclip2');
 assert.ok(!s.controls.some(c=>c.key.startsWith('spatial_')));
 assert.ok(supportedCards('freeclip2',s,false,true,'').includes('data-clip2-probe="spatial"'));
 assert.ok(!supportedCards('freeclip2collector',demoSupported('freeclip2collector'),false,true,'').includes('data-clip2-probe'));
 assert.equal(supportedOptionLabel('freeclip2','spatial_mode',1),'头部跟踪');assert.equal(supportedOptionLabel('freeclip2','spatial_mode',2),'固定');
 const update={state:{key:'spatial',fields:{1:[24],2:[1],3:[0]},error:null},controls:[{key:'spatial_mode',value:1,options:[0,1,2]},{key:'spatial_scene',value:0,options:[0,1,2,3]}],sampled:1};
 const after=mergeSupportedUpdate(s,update);assert.ok(supportedCards('freeclip2',after,false,true,'').includes('id="supported-spatial_mode"'));
 const failed=invalidateSupportedControl(after,'spatial_mode','unknown');assert.ok(!failed.controls.some(c=>c.key.startsWith('spatial_')));assert.equal(failed.states.find(x=>x.key==='spatial')?.error,'unknown');
 assert.match(supportedCards('freeclip2',{...s,identity_verified:false},false,true,''),/data-clip2-probe="spatial" disabled/);
});

test('catalog identities and aliases remain unique and every extended model has an explicit form',()=>{
 assert.equal(new Set(deviceProfiles.map(p=>p.kind)).size,deviceProfiles.length);
 const names=deviceProfiles.flatMap(p=>p.names);assert.equal(new Set(names).size,names.length);
 for(const p of deviceProfiles){assert.ok(isDeviceKind(p.kind));assert.ok(p.names.length);assert.ok(batterySlots(p.kind).length);assert.equal(isExtended(p.kind),!['freeclip','studio'].includes(p.kind));}
 assert.equal(isDeviceKind('unlisted'),false);assert.equal(isExtended('unlisted'),false);
});
test('battery slots follow wearing form, glasses never acquire a charging case',()=>{
 for(const p of deviceProfiles){const slots=batterySlots(p.kind);assert.equal(slots.length,['neckband','headband'].includes(p.form)?1:p.form==='glasses'?3:4);if(p.form==='glasses'){assert.equal(slots[1].label,'左镜腿');assert.equal(slots.some(s=>s.index===3),false);}}
});
test('extended devices never inherit legacy EQ permission from a matching reported string',()=>{
 for(const p of deviceProfiles.filter(p=>isExtended(p.kind)))assert.equal(capability({id:p.kind,name:p.names[0],kind:p.kind,connected:true},{...demoSupported(p.kind).reading,model:'BTFT0017',eq:1,presets:[1,9]}).eq,false);
});
test('model-specific labels preserve incompatible ANC EQ and gesture meanings',()=>{
 assert.equal(supportedOptionLabel('buds6','eq',0),'默认');assert.equal(supportedOptionLabel('buds7','eq',5),'均衡');assert.equal(supportedOptionLabel('buds7','eq',0),'设备值 0');
 assert.equal(supportedOptionLabel('budspro3','anc_level',1,1),'动态');assert.equal(supportedOptionLabel('buds5i','anc_level',1,1),'轻度');
 assert.equal(supportedOptionLabel('freeclip2','double_left',7),'空间音频');assert.equal(supportedOptionLabel('freeclip2','triple_left',7),'上一首');
 assert.equal(supportedOptionLabel('buds3','double_left',4),'下一首');assert.equal(supportedOptionLabel('buds3','double_left',2),'动作 2');
 assert.equal(supportedOptionLabel('eyewear2','swipe',0),'动作 0');assert.equal(supportedOptionLabel('buds7','eq',222),'设备值 222');
});
test('unknown and failed states are readable without fabricated interactive choices',()=>{
 const snapshot=demoSupported('buds7');snapshot.controls=[{key:'eq',value:222,options:[5,9]}];snapshot.states=[{key:'eq',fields:{2:[222]},error:null},{key:'anc',fields:{},error:'读取 <失败>'}];
 const html=supportedCards('buds7',snapshot,false,true,'');assert.ok(html.includes('设备值 222'));assert.ok(html.includes('读取 &lt;失败&gt;'));assert.ok(!html.includes('data-supported='));
 assert.equal(stateValue('buds7',{key:'eq',fields:{2:[222]},error:null}),'设备值 222');
 snapshot.controls=[{key:'eq',value:5,options:[5,9]}];const valid=supportedCards('buds7',snapshot,false,true,'');assert.ok(valid.includes('value="5"'));assert.ok(valid.includes('value="9"'));assert.ok(!valid.includes('value="2"'));
 snapshot.identity_verified=false;
 const locked=supportedCards('buds7',snapshot,false,true,'');
 assert.match(locked,/只读/);assert.match(locked,/均衡/);
 assert.doesNotMatch(locked,/data-supported=|id="supported-eq"/);
});
test('setting updates preserve unrelated state and do not make battery samples fresh',()=>{
 const before=demoSupported('buds7');before.reading.sampled=100;
 const update={state:{key:'eq',fields:{2:[9],3:[5,9]},error:null},controls:[{key:'eq',value:9,options:[5,9]}],sampled:900};
 const after=mergeSupportedUpdate(before,update);assert.equal(after.reading.eq,9);assert.equal(after.reading.sampled,100);assert.deepEqual(after.reading.battery,before.reading.battery);assert.deepEqual(after.states.find(s=>s.key==='anc'),before.states.find(s=>s.key==='anc'));assert.ok(after.controls.some(c=>c.key==='double_left'));
 const failed=invalidateSupportedControl(after,'eq','回读失败');assert.equal(failed.reading.eq,null);assert.deepEqual(failed.reading.presets,[]);assert.equal(failed.controls.some(c=>c.key==='eq'),false);assert.ok(failed.controls.some(c=>c.key==='double_left'));assert.equal(failed.states.find(s=>s.key==='eq')?.error,'回读失败');
});
test('all profile demo snapshots render escaped model artwork and matching read-only forms',()=>{
 for(const p of deviceProfiles){const image=productImage(p.kind,null,'<型号>');assert.ok(image.includes('&lt;型号&gt;'));assert.ok(image.includes('<svg')||image.includes('<img'));assert.match(image,/外观示意|产品示意|（默认）/);if(isExtended(p.kind)){const snapshot=demoSupported(p.kind);assert.ok(!supportedCards(p.kind,snapshot,false,true,'').includes('undefined'));}}
});
test('later basic battery reads survive successful and uncertain setting writes',()=>{
 const original=demoSupported('buds7');original.reading={...original.reading,battery:[80,80,80,80],sampled:100};
 const basic={...original.reading,battery:[60,60,60,60],eq:null,presets:[],sampled:200};
 const latest=latestSupportedReading(original,basic);assert.equal(latest.reading.eq,original.reading.eq);
 const update={state:{key:'latency',fields:{2:[0]},error:null},controls:[{key:'latency',value:0,options:[0,1]}],sampled:300};
 for(const result of [mergeSupportedUpdate(latest,update),invalidateSupportedControl(latest,'latency','未知结果')]){assert.deepEqual(result.reading.battery,basic.battery);assert.equal(result.reading.sampled,200);}
});
test('extended peer details contain no write actions even for a capable peer',()=>{
 const html=supportedPeerSheet({address:'001122334455',name:'<手机>',state:1,preferred:0,auto_connect:1},false);assert.ok(html.includes('&lt;手机&gt;'));assert.ok(html.includes('在系统蓝牙设置中管理此设备的连接'));assert.ok(!html.includes('data-peer='));assert.ok(!html.includes('data-studio-peer='));assert.ok(!html.includes('id="peer-delete"'));
});
test('demo profiles without resource identities preserve readings but remain read only',()=>{
 const profiles=deviceProfiles.filter(p=>isExtended(p.kind)&&!p.resource_ids.length);assert.equal(profiles.length,12);
 for(const p of profiles){const snapshot=demoSupported(p.kind);assert.equal(snapshot.identity_verified,false);assert.ok(snapshot.reading.battery.some(v=>v!==null));assert.ok(snapshot.controls.every(c=>c.options.length===0));assert.equal(snapshot.states.length,p.features.length);const html=supportedCards(p.kind,snapshot,false,true,'');assert.ok(html.includes('只读'));assert.ok(!html.includes('data-supported='));}
});

test('HONOR CHOICE cannot inherit 4i controls, firmware, or artwork',()=>{
 for(const kind of ['choicex5','choicex5pro'] as const){
  const p=deviceProfiles.find(p=>p.kind===kind)!;
  assert.deepEqual(p.features,['anc']);assert.equal(p.port,0);
  const s=demoSupported(kind);
  assert.equal(s.reading.model,'');assert.equal(s.reading.firmware,'');assert.equal(s.reading.battery[0],null);
  assert.equal(s.identity_verified,false);
  const html=supportedCards(kind,s,false,true,'');
  assert.match(html,/电量与降噪模式 · 只读/);
  assert.doesNotMatch(html,/data-supported=|data-peer=|data-clip2-probe/);
  assert.doesNotMatch(productImage(kind,null,p.names[0]),/<img|FreeBuds/);
 }
});
