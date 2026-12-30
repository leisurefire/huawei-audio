import {deviceAlerts} from '../src/ui/device-alerts.ts';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {studioCards,demoStudio} from '../src/studio.ts';
import {studioAncCard,studioExtraCards,demoStudioExtra,mergeStudioExtra,invalidateStudioExtra,restoreStudioExtraValue,extraOption,ancCycleCode,ancCycleModes,ancCycleSelection,ancCycleTarget,ancCycleChannel,editAncCycle,syncStudioAnc} from '../src/studio-extra.ts';

test('Studio has no inert control placeholders and seven explicit experiment reads',()=>{
 const base=studioCards(demoStudio(),false,true);
 assert.doesNotMatch(base,/在智慧生活中设置|耳罩触控|自动关机|studio-interaction/);
 const extra=studioExtraCards([],false,true);
 assert.equal((extra.match(/data-studio-extra-read=/g)??[]).length,7);
 assert.doesNotMatch(extra,/<select/);
 assert.match(extra,/按需读取各项功能/);
});
test('only read controls are exposed and disconnect/busy disables experiments',()=>{
 const states=[demoStudioExtra('double')];
 const html=studioExtraCards(states,false,true);
 assert.equal((html.match(/<select/g)??[]).length,3);
 assert.doesNotMatch(html,/aria-label="[^"]*(左耳|右耳)/);
 assert.equal(extraOption('double','1',3),'切换降噪（参考码 3）');
 assert.equal(extraOption('double','1',4),'下一曲（参考码 4）');
 assert.match(extraOption('triple','1',3),/设备动作/);
 assert.match(extraOption('long','1',4),/设备动作 \d+/);
 for(const [busy,connected] of [[true,true],[false,false]]){
  const blocked=studioExtraCards(states,busy,connected);
  assert.equal((blocked.match(/<select[^>]* disabled/g)??[]).length,3);
  assert.equal((blocked.match(/<button[^>]* disabled/g)??[]).length,7);
 }
});
test('failure invalidates its own controls and escapes device text',()=>{
 const states=[demoStudioExtra('double'),demoStudioExtra('quality')];
 const next=invalidateStudioExtra(states,'double','<script>bad</script>');
 assert.equal(next.find(s=>s.key==='quality'),states[1]);
 assert.deepEqual(next.find(s=>s.key==='double')?.controls,[]);
 const html=studioExtraCards(next,false,true);
 const alerts=deviceAlerts('','','',next);
 assert.match(alerts,/&lt;script&gt;/);assert.doesNotMatch(alerts,/<script>/);assert.doesNotMatch(html,/&lt;script&gt;/);
 const recovered=mergeStudioExtra(next,demoStudioExtra('double'));
 assert.equal(recovered.length,2);assert.equal(recovered.find(s=>s.key==='double')?.error,null);
});
test('cached ANC choices remain actionable during a background device refresh',()=>{
 const html=studioExtraCards([demoStudioExtra('anc_cycle')],false,true,undefined,true);
 assert.doesNotMatch(html,/<input[^>]*data-studio-anc-mode="off"[^>]*disabled/);
 assert.match(html,/<button[^>]*data-studio-extra-read="double"[^>]*disabled/);
});

test('language is a read result, never an unconfirmed write control',()=>{
 const html=studioExtraCards([demoStudioExtra('language')],false,true);
 assert.match(html,/zh-CN,en-US/);assert.doesNotMatch(html,/<select/);
});

test('primary gestures are separate from optional experiments without duplicate reads',()=>{
 const html=studioExtraCards([],false,true),primary=html.split('id="studio-extras"')[0];
 assert.match(primary,/id="studio-interaction"/);
 for(const key of ['double','long'])assert.match(primary,new RegExp(`data-studio-extra-read="${key}"`));
 assert.doesNotMatch(primary,/data-studio-extra-read="(?:triple|swipe|quality|latency|language)"/);
 assert.equal((html.match(/data-studio-extra-read=/g)??[]).length,7);
});

test('restore retains first actionable value across reads and failures, but requires current permission',()=>{
 const first=demoStudioExtra('double');
 let states=mergeStudioExtra([],first);
 const baseline=states[0].original?.['1'];assert.equal(baseline,0);
 const changed=structuredClone(first);changed.controls[0].value=1;changed.fields['1']=[1];
 states=mergeStudioExtra(states,changed);
 assert.equal(restoreStudioExtraValue(states[0],'1'),0);
 assert.match(studioExtraCards(states,false,true),/data-studio-extra-restore="double"/);
 assert.match(studioExtraCards(states,true,true),/data-studio-extra-restore="double"[^>]*disabled/);
 assert.match(studioExtraCards(states,false,false),/data-studio-extra-restore="double"[^>]*disabled/);
 states=invalidateStudioExtra(states,'double','timeout');
 assert.equal(states[0].original?.['1'],baseline);
 assert.equal(restoreStudioExtraValue(states[0],'1'),undefined);
 states=mergeStudioExtra(states,changed);
 assert.equal(restoreStudioExtraValue(states[0],'1'),0);
 changed.controls[0].options=[1,3];states=mergeStudioExtra(states,changed);
 assert.equal(restoreStudioExtraValue(states[0],'1'),undefined);
 // A new connection starts with no old state. No persistent rollback defaults.
 assert.equal(restoreStudioExtraValue(mergeStudioExtra([],changed)[0],'1'),undefined);
 assert.equal(first.controls[0].value,0);
});

test('missing call field is explained without an inert dropdown',()=>{
 const state=demoStudioExtra('double');state.controls[2].value=null;state.controls[2].options=[];
 const html=studioExtraCards([state],false,true);
 assert.equal((html.match(/<select/g)??[]).length,2);
 assert.match(html,/通话设置暂无数据/);
});

test('long-press references remain conditional and incompatible codes stay numeric',()=>{
 for(const [code,label] of [[0,'语音助手'],[10,'切换降噪'],[18,'音量增加'],[19,'音量减小'],[255,'关闭']] as const){
  assert.match(extraOption('long','1',code),new RegExp(label));
  assert.match(extraOption('long','1',code),new RegExp(`参考码 ${code}）`));
 }
 for(const code of [1,2,3,4,5,6,7,8,9])assert.match(extraOption('long','1',code),/设备动作 \d+/);
 assert.match(extraOption('long','4',0),/设备动作 \d+/);
 const html=studioExtraCards([demoStudioExtra('long')],false,true);
 assert.doesNotMatch(html,/<option value="(?:18|19|255)"/);
 assert.match(html,/分离式协议/);
});

test('confirmed ANC is an ordinary feature, while gestures remain experimental',()=>{
 assert.equal(extraOption('anc_cycle','1',1),'关闭 / 降噪 (1)');
 assert.equal(extraOption('anc_cycle','1',2),'关闭 / 降噪 / 透传 (2)');
 assert.equal(extraOption('anc_cycle','1',3),'降噪 / 透传 (3)');
 assert.equal(extraOption('anc_cycle','1',4),'关闭 / 透传 (4)');
 const state={...demoStudioExtra('anc_cycle'),confirmed:true,feedback:'目标值已回读：降噪 / 透传 (3)。'};
 const html=studioExtraCards([state],false,true);
 const regular=html.split('id="studio-interaction"')[0];
 assert.match(regular,/id="studio-anc-settings"/);
 assert.doesNotMatch(regular,/已保存|data-studio-extra-restore|目标值已回读/);
 assert.equal(restoreStudioExtraValue({...state,original:{'1':1}},'1'),undefined);
 assert.equal(mergeStudioExtra([],state)[0].original,undefined);
 assert.doesNotMatch(regular,/待测试|待实测/);
 assert.match(html,/按通道读取和调整手势/);
 assert.doesNotMatch(regular.split('<details')[0],/当前回读|初始值|通道/);
});

test('automatic ANC refresh preserves unsent drafts only for the same device snapshot',()=>{
 const state=demoStudioExtra('anc_cycle');
 let states=editAncCycle(mergeStudioExtra([],state),'1','off',true);
 states=syncStudioAnc(states,structuredClone(state));
 assert.equal(ancCycleTarget(states[0],'1'),2);
 const fresh=structuredClone(state);fresh.fields['2']=[1];fresh.controls[1].value=1;
 states=syncStudioAnc(states,fresh);
 assert.equal(states[0].ancDrafts,undefined);
 assert.equal(ancCycleTarget(states[0],'1'),undefined);
 assert.equal(demoStudio().anc_cycle?.key,'anc_cycle');
 assert.equal(syncStudioAnc(states,demoStudioExtra('double')),states);
 const failed={...state,fields:{},controls:[],error:'timeout'};
 assert.equal(syncStudioAnc(states,failed)[0].controls.length,0);
});

test('control center gets ordinary ANC only and read-only recovery never claims successful apply',()=>{
 const recovered={...demoStudioExtra('anc_cycle'),feedback:'原操作未确认；已重新读取当前组合，没有重发设置。'};
 const html=studioAncCard([recovered],false,true);
 assert.doesNotMatch(html,/已重新读取当前组合/);assert.match(deviceAlerts('','','',[recovered]),/已重新读取当前组合/);assert.doesNotMatch(html,/已保存/);
 assert.doesNotMatch(html,/data-studio-extra-read=|<button|刷新/);
 assert.equal((html.match(/type="checkbox"/g)??[]).length,3);
 assert.doesNotMatch(html,/触控手势|双击|长按动作/);
});

test('all eight checkbox subsets map only to four documented enum codes, never a bitmask',()=>{
 const modes=['off','anc','awareness'],expected=[undefined,undefined,undefined,1,undefined,4,3,2];
 for(let mask=0;mask<8;mask++){
  const selected=modes.filter((_,i)=>mask&(1<<i)),code=ancCycleCode(selected);
  assert.equal(code,expected[mask]);assert.equal(ancCycleCode([...selected].reverse()),code);
  if(code!==undefined)assert.deepEqual([...ancCycleModes(code)].sort(),[...selected].sort());
 }
 for(const invalid of [['off','off','anc'],['off','invalid'],['off','anc','extra']])assert.equal(ancCycleCode(invalid),undefined);
 for(const code of [null,undefined,0,5,7,255])assert.deepEqual(ancCycleModes(code),[]);
});

test('two selected modes stay locked until the third mode is added',()=>{
 const original=demoStudioExtra('anc_cycle'),fields=structuredClone(original.fields);
 let states=mergeStudioExtra([],original);
 assert.equal(ancCycleTarget(states[0],'1'),undefined);
 const before=states[0];
 const locked=studioAncCard(states,false,true);
 assert.equal((locked.match(/<input[^>]*checked[^>]*disabled/g)??[]).length,2);
 assert.doesNotMatch(locked,/data-studio-anc-mode="off"[^>]*disabled/);
 states=editAncCycle(states,'1','anc',false);
 assert.equal(states[0],before);
 assert.equal(ancCycleTarget(states[0],'1'),undefined);
 assert.doesNotMatch(studioExtraCards(states,false,true),/data-studio-anc-apply|应用组合/);
 states=editAncCycle(states,'1','off',true);
 assert.equal(ancCycleTarget(states[0],'1'),2);
 assert.doesNotMatch(studioAncCard(states,false,true),/<input[^>]*disabled/);
 states=editAncCycle(states,'1','anc',false);
 assert.equal(ancCycleTarget(states[0],'1'),4);
 assert.equal(states[0].controls[0].value,3);assert.deepEqual(states[0].fields,fields);
 assert.deepEqual(ancCycleSelection(states[0],'2'),['anc','awareness']);
 const html=studioExtraCards(states,false,true);
 assert.equal((html.match(/type="checkbox"/g)??[]).length,3);
 assert.doesNotMatch(html,/<select/);
 assert.doesNotMatch(html,/data-studio-anc-apply|ANC 键循环 · 通道/);
 assert.doesNotMatch(html,/至少选择/);
 // Re-render keeps the draft; a deliberate readback replaces it.
 assert.equal(ancCycleTarget(states[0],'1'),4);
 states=mergeStudioExtra(states,demoStudioExtra('anc_cycle'));
 assert.equal(ancCycleTarget(states[0],'1'),undefined);
 assert.equal(original.ancDrafts,undefined);
});

test('ANC compact surface has one heading, native checkboxes and no protocol details',()=>{
 const state=mergeStudioExtra([],demoStudioExtra('anc_cycle'));
 const html=studioAncCard(state,false,true);
 assert.equal((html.match(/<h2>/g)??[]).length,1);
 assert.equal((html.match(/<fieldset/g)??[]).length,1);
 assert.match(html,/<legend class="visually-hidden">ANC 键循环模式/);
 assert.doesNotMatch(html,/role="switch"|<details[^>]*\sopen(?:\s|>)/);
 assert.doesNotMatch(html,/<details|<pre|至少选择/);
 assert.doesNotMatch(html,/当前回读|初始值|协议|通道|重新读取|不会主动/);
 assert.equal((html.match(/role="status"/g)??[]).length,1);
 assert.match(studioAncCard(state,true,true,'anc_cycle'),/aria-busy="true"/);
 assert.doesNotMatch(studioAncCard(state,true,true,'anc_cycle'),/正在同步/);
 assert.match(studioAncCard([],false,false),/耳机未连接/);
 assert.match(studioAncCard([],false,true,undefined,true),/正在读取/);
 assert.doesNotMatch(studioAncCard([],false,true),/正在读取/);
 const failed=[{...state[0],error:'<bad>'}];
 assert.doesNotMatch(studioAncCard(failed,false,true),/读取未确认/);
 assert.match(deviceAlerts('','','',failed),/ANC 键循环.*读取失败/);
 assert.equal(deviceAlerts('','','',state),'');
});

test('unknown state, unavailable target, failures and busy/disconnected UI cannot submit ANC drafts',()=>{
 let states=editAncCycle([demoStudioExtra('anc_cycle')],'1','off',true);
 assert.equal(ancCycleTarget(states[0],'1'),2);
 for(const [busy,connected] of [[true,true],[false,false]]){
  const html=studioExtraCards(states,busy,connected);
  assert.doesNotMatch(html,/data-studio-anc-apply/);
  assert.equal((html.match(/<input[^>]*disabled/g)??[]).length,3);
 }
 const limited=structuredClone(states[0]);limited.controls[0].options=[1,3,4];assert.equal(ancCycleTarget(limited,'1'),undefined);
 const unknown=structuredClone(states[0]);unknown.controls[0].value=7;
 assert.equal(ancCycleTarget(unknown,'1'),undefined);
 assert.equal(editAncCycle([unknown],'1','off',false)[0],unknown);
 states=invalidateStudioExtra(states,'anc_cycle','failure');
 assert.equal(ancCycleTarget(states[0],'1'),undefined);assert.equal(states[0].ancDrafts,undefined);
 assert.equal(ancCycleTarget(undefined,'1'),undefined);
});

test('one ANC control prefers field one and reads the verified fallback field when necessary',()=>{
 const state=demoStudioExtra('anc_cycle');
 assert.equal(ancCycleChannel(state)?.key,'1');
 state.preferred_tag=2;state.controls[1].value=4;state.fields['2']=[4];
 assert.equal(ancCycleChannel(state)?.key,'2');
 let html=studioAncCard([state],false,true);
 assert.equal((html.match(/<fieldset/g)??[]).length,1);
 assert.match(html,/data-studio-anc-mode="off"[^>]*checked/);
 assert.match(html,/data-studio-anc-mode="awareness"[^>]*checked/);
 assert.doesNotMatch(html,/data-studio-anc-mode="anc"[^>]*checked/);
 assert.doesNotMatch(html,/应用组合|参与循环的模式.*通道/);
 const refreshed=syncStudioAnc([state],{...structuredClone(state),preferred_tag:null});
 assert.equal(ancCycleChannel(refreshed[0])?.key,'2');
 state.controls[0].value=null;state.controls[0].options=[];
 assert.equal(ancCycleChannel(state)?.key,'2');
 html=studioAncCard([state],false,true);assert.equal((html.match(/type="checkbox"/g)??[]).length,3);
 assert.doesNotMatch(html,/设备未返回通道/);
 state.controls[1].value=9;assert.equal(ancCycleChannel(state),undefined);
 assert.equal(ancCycleChannel({...state,error:'timeout'}),undefined);
});
