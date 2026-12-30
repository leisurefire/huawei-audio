import {test} from 'node:test';
import assert from 'node:assert/strict';
import {compareRelease,renderAppInfo} from '../src/app-updates.ts';
import {emptyDevices,offlineActions} from '../src/ui/connection-actions.ts';

test('compare stable release numbers numerically and reject ambiguous tags',()=>{
 assert.deepEqual(compareRelease('0.1.0','v0.1.0'),{state:'current',version:'0.1.0'});
 for(const version of ['0.9.11','0.12.0','1.0.0'])assert.equal(compareRelease('0.9.9','v'+version).state,'available');
 assert.equal(compareRelease('1.10.0','v1.9.9').state,'ahead');
 for(const tag of ['v1.2','v1.2.3-rc','2.0.0','v1.02.1','v1.2.3.4','v9007199254740992.0.0',null,'<img>']){
  assert.deepEqual(compareRelease('0.1.0',tag),{state:'missing'});
 }
 assert.match(renderAppInfo('0.1.0',{state:'busy'},true,false),/aria-busy="true" disabled/);
 assert.doesNotMatch(renderAppInfo('0.1.0',{state:'idle'},false,false),/open-app-releases/);
});

test('offline actions distinguish preview, first pairing and an earlier real connection',()=>{
 const device={id:'AABBCCDDEEFF',name:'<FreeClip>',kind:'freeclip',connected:false} as const;
 assert.doesNotMatch(emptyDevices(false,false),/open-bluetooth/);
 assert.match(emptyDevices(false,true),/open-bluetooth/);
 assert.doesNotMatch(offlineActions(device,false,'',false),/data-reconnect/);
 assert.match(offlineActions(device,true,device.id,false),/正在连接 &lt;FreeClip&gt;/);
 assert.match(offlineActions(device,true,device.id,false),/aria-busy="true" disabled/);
 assert.equal(offlineActions({...device,connected:true},true,'',false),'');
});
