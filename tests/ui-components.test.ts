import test from 'node:test';
import assert from 'node:assert/strict';
import {selectControl,switchControl} from '../src/ui/controls.ts';
import {settingRow} from '../src/ui/setting-row.ts';
import {settingControl,numericSelectControl} from '../src/setting-control.ts';
import {peerDialog} from '../src/ui/peer-dialog.ts';

test('component text and attribute values cannot inject device-supplied markup',()=>{
 const value='"><img src=x onerror=alert(1)>&';
 const select=selectControl({id:value,label:value,value,options:[{value,label:value}]});
 const row=settingRow({label:value,description:value,controlId:value,content:select});
 assert.doesNotMatch(row,/<img|onerror="/);
 assert.match(row,/&quot;&gt;&lt;img/);
 assert.match(row,/<option[^>]+selected/);
 const toggle=switchControl({label:value,data:{feature:value},checked:false,disabled:true});
 assert.doesNotMatch(toggle,/<img/);assert.match(toggle,/role="switch"/);assert.match(toggle,/ disabled/);
 const dialog=peerDialog(value,'<p>设备详情</p>');
 assert.doesNotMatch(dialog,/<img|onerror="/);assert.match(dialog,/title="&quot;&gt;&lt;img/);
});

test('binary controls preserve protocol polarity and unknown or partial capabilities stay disabled',()=>{
 const swipe=settingControl('feature','swipe','滑动',0,{0:'开启',255:'关闭'},false);
 assert.match(swipe,/role="switch"/);assert.match(swipe,/data-on="0"/);assert.match(swipe,/data-off="255"/);assert.match(swipe,/ checked/);
 const unknown=settingControl('studio','auto_pause','佩戴检测',null,{0:'关闭',1:'开启'},false);
 assert.match(unknown,/未读取/);assert.match(unknown,/ disabled/);assert.doesNotMatch(unknown,/ checked/);
 assert.match(settingControl('feature','auto_pause','佩戴检测',1,{1:'开启'},false),/ disabled/);
 const quality=settingControl('supported','quality','音质偏好',1,{0:'连接优先',1:'音质优先'},false);
 assert.match(quality,/<select/);assert.doesNotMatch(quality,/role="switch"/);
});

test('preset menus distinguish unread values from default and unrecognized device values',()=>{
 const options={1:'默认',9:'低音增强'};
 const unread=numericSelectControl({id:'eq-select',label:'音效',value:null,options,disabled:true});
 assert.match(unread,/<option value="" selected>未读取<\/option>/);
 assert.doesNotMatch(unread,/>默认<|data-eq=/);
 const unrecognized=numericSelectControl({id:'eq-select',label:'音效',value:42,options,disabled:true});
 assert.match(unrecognized,/<option value="42" selected>设备值 42（未识别）<\/option>/);
 const known=numericSelectControl({id:'eq-select',label:'音效',value:9,options});
 assert.match(known,/<option value="9" selected>低音增强<\/option>/);
});
