import {test} from 'node:test';
import {renderProductCatalog} from '../src/product-catalog.ts';
import assert from 'node:assert/strict';
import {loadHistory,rememberConnected,panelDevices,sameInventory} from '../src/history.ts';
import {EventTracker,defaults,preferences,type Device} from '../src/model.ts';
const device:Device={id:'AABBCCDDEEFF',name:'HUAWEI FreeClip',kind:'freeclip',connected:true};
test('only actual connections create history, paired and demo devices never seed it',()=>{
 assert.deepEqual(rememberConnected([],[{...device,connected:false}]),[]);
 assert.deepEqual(rememberConnected([],[{...device,id:'demo-freeclip'}]),[]);
 const known=rememberConnected([],[device],10);assert.equal(known.length,1);assert.equal(known[0].connected,false);
 assert.equal(rememberConnected(known,[{...device,connected:false}],20)[0].lastConnected,10);
 assert.deepEqual(panelDevices([{...device,connected:false}]),[]);
});
test('history validates catalog identity and recovers safely from malformed storage',()=>{
 assert.deepEqual(loadHistory('{bad'),[]);
 assert.deepEqual(loadHistory(JSON.stringify([{...device,name:'Other headset',lastConnected:1}])),[]);
 assert.deepEqual(loadHistory(JSON.stringify([{...device,kind:'studio',lastConnected:1}])),[]);
 for(const theme of ['light','dark','system'])assert.equal(preferences(JSON.stringify({theme})).theme,'system');
});

test('stable scans are silent while every change of identity, order and connection is visible',()=>{
 const second={...device,id:'112233445566'};
 assert.ok(sameInventory([],[]));
 assert.ok(sameInventory([device],[{connected:true,kind:device.kind,name:device.name,id:device.id}]));
 for(const next of [[],[second],[{...device,name:'other'}],[{...device,kind:'studio' as const}],[{...device,connected:false}]]){
  assert.ok(!sameInventory([device],next));
 }
 assert.ok(!sameInventory([device,second],[second,device]));
});

test('mixed Huawei, HONOR and CHOICE inventory preserves independent identities across reconnects',()=>{
 const devices:Device[]=[
  {...device,id:'000000000001',kind:'buds4i',name:'HUAWEI FreeBuds 4i'},
  {...device,id:'000000000002',kind:'buds4i',name:'HONOR Earbuds 2 SE'},
  {...device,id:'000000000003',kind:'choicex5',name:'HONOR CHOICE Earbuds X5'},
  {...device,id:'000000000004',kind:'choicex5pro',name:'HONOR CHOICE Earbuds X5 Pro'},
 ];
 const tracker=new EventTracker();
 assert.deepEqual(tracker.connections(devices,defaults).map(n=>n.detail),devices.map(d=>d.name));
 assert.deepEqual(tracker.connections(structuredClone(devices),defaults),[]);
 const html=renderProductCatalog(true,devices);
 for(const d of devices){
  const card=html.split('<article ').find(row=>row.includes('data-product-name="'+d.name+'"'));
  assert.ok(card?.includes('data-catalog-device="'+d.id+'"'),d.name);
 }
 const remaining=devices.filter(d=>d.id!==devices[1].id);
 assert.deepEqual(tracker.connections(remaining,defaults).map(n=>n.device_id),[devices[1].id]);
 assert.deepEqual(tracker.connections(devices,defaults).map(n=>n.device_id),[devices[1].id]);
 const history=rememberConnected(rememberConnected([],devices,1000),[devices[1]],2000);
 assert.equal(history.length,4);assert.equal(history[0].name,devices[1].name);
 assert.ok(history.slice(1).every(d=>d.lastConnected===1000));
});
