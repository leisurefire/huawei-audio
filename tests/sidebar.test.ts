import {test} from 'node:test';
import assert from 'node:assert/strict';
import {renderSidebar} from '../src/ui/sidebar.ts';
import type {Device} from '../src/model.ts';

const devices=[{id:'one',name:'HUAWEI FreeClip',kind:'freeclip',connected:true},{id:'two',name:'HUAWEI FreeBuds Studio',kind:'studio',connected:false}] as Device[];
test('sidebar selects one destination and keeps device identity across application pages',()=>{
 for(const page of ['devices','settings','about'] as const){
  const html=renderSidebar(devices,'two',page);
  assert.equal((html.match(/aria-current="page"/g)??[]).length,1);
  assert.match(html,/data-device="one"/);assert.match(html,/data-device="two"/);
  assert.match(html,page==='devices'?/data-device="two" aria-current="page"/:new RegExp(`id="${page}" aria-current="page"`));
  assert.doesNotMatch(html,/nav-sound|nav-gesture|nav-connect/);
 }
});
test('empty and untrusted device labels do not create extra navigation or markup',()=>{
 assert.match(renderSidebar([],undefined,'devices'),/id="device-page"[^>]*aria-current="page"/);
 const html=renderSidebar([{...devices[0],id:'a" onclick="bad',name:'<script>name</script>'}],undefined,'settings');
 assert.doesNotMatch(html,/<script>| onclick="/);assert.match(html,/&lt;script&gt;/);
 assert.equal((html.match(/aria-current="page"/g)??[]).length,1);
});

test('sidebar disclosure keeps navigation and accessible names in both states',()=>{
 const expanded=renderSidebar(devices,'one','devices');
 assert.match(expanded,/id="sidebar-toggle"[^>]*aria-label="折叠侧栏"[^>]*aria-expanded="true"[^>]*aria-controls="sidebar-navigation"/);
 assert.doesNotMatch(expanded,/class="device-sidebar sidebar-collapsed"/);
 const collapsed=renderSidebar(devices,'one','devices',true);
 assert.match(collapsed,/class="device-sidebar sidebar-collapsed"/);
 assert.match(collapsed,/id="sidebar-toggle"[^>]*aria-label="展开侧栏"[^>]*aria-expanded="false"[^>]*aria-controls="sidebar-navigation"/);
 for(const html of [expanded,collapsed]){
  assert.match(html,/class="sidebar-navigation" id="sidebar-navigation"/);
  assert.match(html,/title="HUAWEI FreeClip" aria-label="HUAWEI FreeClip，已连接"/);
  assert.match(html,/title="HUAWEI FreeBuds Studio" aria-label="HUAWEI FreeBuds Studio，未连接"/);
  assert.match(html,/id="settings"[^>]*aria-label="偏好设置" title="偏好设置"/);
  assert.match(html,/id="about"[^>]*aria-label="关于" title="关于"/);
  assert.equal((html.match(/aria-current="page"/g)??[]).length,1);
  // The native top 40px is caption hit-test space. Put the toggle in a separate
  // toolbar after the brand; layout keeps this toolbar below that region.
  assert.match(html,/class="brand" data-tauri-drag-region><img class="brand-icon"[^>]*><span>耳畔<\/span><\/div>\s*<div class="sidebar-toolbar">/);
  assert.match(html,/<div class="sidebar-toolbar">[^\n]*id="sidebar-toggle"/);
  assert.match(html,/data-sort-device="one"/);assert.match(html,/data-sort-device="two"/);
 }
});

test('collapsed empty navigation still identifies its destination and escapes labels',()=>{
 const empty=renderSidebar([],undefined,'devices',true);
 assert.match(empty,/id="device-page"[^>]*aria-current="page"[^>]*aria-label="我的设备"/);
 const html=renderSidebar([{...devices[0],id:'a" onclick="bad',name:'"<img src=x onerror=bad> &'}],'a" onclick="bad','devices',true);
 assert.doesNotMatch(html,/<img src=x| onclick="bad|aria-label=""/);
 assert.match(html,/aria-label="&quot;&lt;img src=x onerror=bad&gt; &amp;，已连接"/);
});
