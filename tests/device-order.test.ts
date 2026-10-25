import {test} from 'node:test';
import assert from 'node:assert/strict';
import {loadDeviceOrder,orderedDevices,moveDevice} from '../src/ui/device-order.ts';

test('saved order rejects malformed data and deduplicates valid device identities',()=>{
 for(const raw of [null,'broken','null','{}','1','"device"'])assert.deepEqual(loadDeviceOrder(raw),[]);
 assert.deepEqual(loadDeviceOrder(JSON.stringify(['a','a','b',1,null,'',' a','c\n','x'.repeat(257)])),['a','b']);
});

test('ordering leaves new devices in input order and never mutates live device records',()=>{
 const devices=[{id:'new-1',connected:true},{id:'b',connected:false},{id:'a',connected:true},{id:'new-2',connected:false}];
 const snapshot=structuredClone(devices);
 assert.deepEqual(orderedDevices(devices,[]),devices);
 const result=orderedDevices(devices,['missing','a','b','a']);
 assert.deepEqual(result.map(d=>d.id),['a','b','new-1','new-2']);
 assert.equal(result[0],devices[2]);assert.deepEqual(devices,snapshot);
 assert.deepEqual(orderedDevices([...devices,devices[0]],[]),devices);
});

test('moving a visible subset preserves hidden and temporarily absent devices',()=>{
 const saved=['a','offline','b','temporarily-absent','c'];
 const next=moveDevice(saved,['a','offline','b','c'],'c','a','before');
 assert.deepEqual(next,['c','a','offline','b','temporarily-absent']);
 assert.deepEqual(saved,['a','offline','b','temporarily-absent','c']);
 assert.deepEqual(orderedDevices([{id:'a'},{id:'b'},{id:'c'}],next).map(d=>d.id),['c','a','b']);
});

test('the first reorder establishes a shared order and appends new devices once',()=>{
 assert.deepEqual(moveDevice([],['a','b','c','b'],'c','a','before'),['c','a','b']);
 assert.deepEqual(moveDevice(['b','a'],['a','b','c'],'a','c','after'),['b','c','a']);
});

test('unknown IDs, identical targets and invalid placements cannot inject moves',()=>{
 const order=['a','b'];
 assert.deepEqual(moveDevice(order,['a','b'],'injected','a','before'),order);
 assert.deepEqual(moveDevice(order,['a','b'],'a','injected','after'),order);
 assert.deepEqual(moveDevice(order,['a','b','c'],'a','a','after'),order);
 assert.deepEqual(moveDevice(order,['a','b'],'a','b','invalid' as 'before'),order);
});

test('moves made from either surface update the same order without re-ranking by connection',()=>{
 const known=['a','b','c','d'];
 const main=[{id:'a',connected:false},{id:'b',connected:true},{id:'c',connected:true}];
 const recent=[{id:'d'},{id:'b'},{id:'a'}];
 let shared=moveDevice([],known,'c','a','before');
 shared=moveDevice(shared,known,'d','b','before');
 assert.deepEqual(shared,['c','a','d','b']);
 assert.deepEqual(orderedDevices(main,shared).map(d=>d.id),['c','a','b']);
 assert.deepEqual(orderedDevices(recent,shared).map(d=>d.id),['a','d','b']);
 const reloaded=loadDeviceOrder(JSON.stringify(shared));
 assert.deepEqual(orderedDevices(main.map(d=>({...d,connected:!d.connected})),reloaded).map(d=>d.id),['c','a','b']);
});
