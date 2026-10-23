import {test} from 'node:test';
import assert from 'node:assert/strict';
import {loadRecords,deviceIcon,peerCards,connectedFirst} from '../src/devices.ts';
import {colorFamily,productImage,productColor,resolveProductArtwork} from '../src/appearance.ts';
test('records survive reload but malformed records cannot become controls',()=>{
 const p={address:'001122334455',name:'MatePad',state:1,preferred:0,auto_connect:1};
 const records=loadRecords(JSON.stringify({studio:{sampled:123,peers:[p]}}));assert.deepEqual(records.studio.peers,[p]);
 assert.match(peerCards(records.studio.peers,true,123),/状态待更新/);assert.doesNotMatch(peerCards(records.studio.peers,true),/已连接|data-action/);
 assert.deepEqual(loadRecords('{'),{});assert.equal(Object.keys(loadRecords(JSON.stringify({studio:{sampled:1,peers:[{...p,address:'bad'}]}}))).length,0);
 assert.equal(loadRecords(JSON.stringify({studio:{sampled:1,peers:[]}})).studio.peers.length,0);
});
test('type icons distinguish tablets and laptops before broad phone names',()=>{
 for(const [name,icon] of [['MatePad Pro','tablet'],['MateBook X','laptop'],['Mate 60 Pro','phone'],['HUAWEI WATCH','watch'],['DESKTOP-ABC','device'],['unknown','device']])assert.equal(deviceIcon(name),icon);
});
test('unknown product color displays the model minimum without claiming detection',()=>{
 assert.equal(colorFamily('曜石黑'),'black');
 assert.match(productImage(true,'曜石黑'),/00003B-02.png/);assert.match(productImage(true,'晨曦金'),/00003B-0D.png/);
 for(const kind of ['studio','freeclip']){
  const selected=resolveProductArtwork(kind);assert.ok(selected.image);assert.equal(selected.identified,false);
  assert.ok(productImage(kind).includes(selected.image!));assert.match(productImage(kind),/（默认）/);assert.match(productColor(kind),/（默认）/);
 }
});

test('connected peers sort first stably without mutating snapshots',()=>{
 const peers=[0,1,9,0,1].map((state,i)=>({address:'00112233445'+i,name:'device'+i,state,preferred:0,auto_connect:1}));
 assert.deepEqual(connectedFirst(peers,p=>[1,9].includes(p.state)).map(p=>p.name),['device1','device2','device4','device0','device3']);
 assert.deepEqual(peers.map(p=>p.state),[0,1,9,0,1]);
 const html=peerCards(peers);assert.ok(html.indexOf('device2')<html.indexOf('device1'));assert.ok(html.indexOf('device4')<html.indexOf('device0'));const stale=peerCards(peers,true);assert.ok(stale.indexOf('device0')<stale.indexOf('device1'));assert.doesNotMatch(stale,/playing-badge/);
 assert.deepEqual(connectedFirst([{connected:false,id:0},{connected:true,id:1},{connected:true,id:2}],d=>d.connected).map(d=>d.id),[1,2,0]);
});
