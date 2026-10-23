import {test} from 'node:test';
import assert from 'node:assert/strict';
import {loadHistory,rememberConnected,panelDevices} from '../src/history.ts';
import {preferences,type Device} from '../src/model.ts';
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
