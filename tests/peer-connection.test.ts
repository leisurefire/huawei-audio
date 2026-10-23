import test from 'node:test';
import assert from 'node:assert/strict';
import {confirmConnection,connectionConfirmed} from '../src/peer-connection.ts';
const peer=(state:number)=>({address:'001122334455',name:'phone',state,preferred:0,auto_connect:1});
test('only a reported target state confirms connection or disconnection',()=>{
 assert.equal(connectionConfirmed([],peer(0).address,'disconnect'),false);
 for(const state of [1,9])assert.equal(connectionConfirmed([peer(state)],peer(0).address,'connect'),true);
 for(const state of [0,8,255])assert.equal(connectionConfirmed([peer(state)],peer(0).address,'connect'),false);
 assert.equal(connectionConfirmed([peer(0)],peer(0).address,'disconnect'),true);
});
test('delayed connection and a transient read error converge with bounded reads',async()=>{
 let reads=0,clock=0;
 const result=await confirmConnection({address:peer(0).address,action:'connect',current:()=>true,now:()=>clock,sleep:async ms=>{clock+=ms},read:async()=>{reads++;if(reads===1)throw Error('channel switching');return [peer(reads===3?9:0)]}});
 assert.equal(result,'confirmed');assert.equal(reads,3);assert.equal(clock,8700);
});
test('unknown results stop after three reads; missing peer never proves disconnection',async()=>{
 let reads=0;
 const result=await confirmConnection({address:peer(0).address,action:'disconnect',current:()=>true,sleep:async()=>{},read:async()=>{reads++;return []}});
 assert.equal(result,'unconfirmed');assert.equal(reads,3);
});
test('disconnect or replaced operation cancels before and after an in-flight read',async()=>{
 let current=true,reads=0;
 assert.equal(await confirmConnection({address:peer(0).address,action:'connect',current:()=>current,sleep:async()=>{current=false},read:async()=>{reads++;return [peer(1)]}}),'cancelled');
 assert.equal(reads,0);current=true;
 assert.equal(await confirmConnection({address:peer(0).address,action:'connect',current:()=>current,sleep:async()=>{},read:async()=>{reads++;current=false;return [peer(1)]}}),'cancelled');assert.equal(reads,1);
});
test('slow native read prevents starting more requests beyond the deadline',async()=>{
 let clock=0,reads=0;
 assert.equal(await confirmConnection({address:peer(0).address,action:'connect',current:()=>true,now:()=>clock,sleep:async ms=>{clock+=ms},read:async()=>{reads++;clock+=21000;return [peer(0)]}}),'unconfirmed');assert.equal(reads,1);
});
