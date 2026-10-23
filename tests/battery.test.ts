import test from 'node:test';
import assert from 'node:assert/strict';
import {batteryMarkup} from '../src/battery.ts';
import type {Reading} from '../src/model.ts';
const reading=(value:number|null,charging?:boolean)=>({model:'BTFM0001',firmware:'test',battery:[value,null,null,null],eq:null,presets:[],sampled:0,charging} as Reading);
test('battery presentation distinguishes invalid or unknown values from zero and full',()=>{
 for(const value of [null,NaN,-1,101]){const html=batteryMarkup(reading(value),'studio');assert.match(html,/电量未知/);assert.match(html,/visibility="hidden"/);assert.match(html,/>—<\/strong>/);}
 for(const value of [0,88,100])assert.match(batteryMarkup(reading(value),'studio'),new RegExp(`stroke-dasharray="${value} 100"`));
});
test('ring follows product form and lightning requires confirmed charging',()=>{
 assert.match(batteryMarkup(reading(88),'studio'),/battery-ring/);assert.doesNotMatch(batteryMarkup(reading(88),'freeclip'),/battery-ring/);
 assert.match(batteryMarkup(reading(88,true),'studio'),/class="charging-indicator"/);
 for(const value of [false,undefined])assert.doesNotMatch(batteryMarkup(reading(88,value),'studio'),/class="charging-indicator"/);
});
