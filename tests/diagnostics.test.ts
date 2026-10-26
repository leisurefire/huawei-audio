import {test} from 'node:test';
import assert from 'node:assert/strict';
import {renderDiagnostics} from '../src/diagnostics.ts';
test('logging controls stay unavailable until native status is known and show storage failures safely',()=>{
 for(const available of [true,false]){const html=renderDiagnostics({status:null,busy:false,error:''},available);assert.match(html,/id="diagnostics-enabled"[^>]*disabled/);}
 const html=renderDiagnostics({status:{enabled:true,directory:'C:\\<private>',bytes:1024,maxBytes:3145728,lastError:'disk <failed>'},busy:false,error:''},true);
 assert.match(html,/checked/);assert.ok(html.includes('日志存储异常'));assert.ok(html.includes('&lt;private&gt;'));assert.ok(html.includes('disk &lt;failed&gt;'));assert.ok(html.includes('1.0 KiB'));
 assert.match(renderDiagnostics({status:{enabled:false,directory:'local',bytes:0,maxBytes:3145728,lastError:null},busy:true,error:''},true),/id="diagnostics-enabled"[^>]*disabled/);
});
