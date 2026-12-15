import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {restoreF6WaypointSession} from '../data-card/f6-waypoint-session.js';
import {createF6HistoricalSync,createF6HistoricalOutbox} from '../data-card/f6-historical-sync.js';
const {data,records}=JSON.parse(execFileSync(process.execPath,['test/f6-waypoint-db-fixture.mjs','--json'],{encoding:'utf8'}));
const identity={tail:data.registration,flightId:records[0].flightId};
const session=restoreF6WaypointSession(records.at(-1));session.setActual('MAIN',0,1000);
const archive=session.exportArchive();
const conf={confirmed:true,conditions:{homogeneousProfile:true,phase:'CRUISE',regime:'MNOP',antiIce:'off',profile:'CONFIRMED',elapsedSeconds:500,distanceNm:20,zeroFuelWeightLb:11878,startPressureAltitudeFt:26000,endPressureAltitudeFt:26000,meanIsaDeviationC:18,meanAlongTrackWindKt:0},uncertainty:{fromFuelLb:5,toFuelLb:5,elapsedSeconds:1}};
const op='10000000-0000-0000-0000-000000000001';
function setup(){
 const map=new Map(),storage={get length(){return map.size;},key:i=>[...map.keys()][i],getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};
 let scope={book:'test-book',generation:0},recording=true,receipt={book:scope.book,performanceGeneration:0,revision:6,historyRevision:0,archive,confirmations:[]},loss=false,conflict=false,malformed=false,last=null,attempts=[],accepted=null;
 const outbox=createF6HistoricalOutbox(storage);
 const request=async p=>{
   if(p.action==='read')return receipt;
   attempts.push(structuredClone(p));
   if(conflict)throw Error('HISTORICAL REVISION CONFLICT');
   if(last){assert.deepEqual(p,last);return {...receipt,saved:true,idempotent:true};}
   last=structuredClone(p);
   receipt={...receipt,historyRevision:1,confirmations:[{route:p.route,from_seq:p.from,to_seq:p.to,from_revision:p.fromRevision,to_revision:p.toRevision,revision:1,confirmation:p.confirmation}]};
   if(loss)throw Error('RESPONSE LOST');
   if(malformed)return {...receipt,saved:true,confirmations:[]};
   return {...receipt,saved:true,idempotent:false};
 };
 const make=()=>createF6HistoricalSync({request,context:()=>scope,canWrite:()=>recording,outbox,onReceipt:x=>{accepted=x;},makeId:()=>op});
 const open=async()=>{const s=make();s.reset(identity);await s.refresh();return s;};
 return {map,outbox,storage,make,open,attempts,receipt:()=>accepted,setLoss:()=>{loss=true;},setConflict:()=>{conflict=true;},setMalformed:()=>{malformed=true;},setRecording:x=>{recording=x;},setScope:x=>{scope=x;}};
}
test('historical write journals before dispatch; response loss recovers same UUID after reload',async()=>{
 const x=setup();let s=await x.open();assert.equal(s.state().phase,'READY');x.setLoss();
 await s.save(x.receipt().intervals[0].id,conf);
 assert.equal(s.state().phase,'PENDING');assert.equal(x.map.size,1);assert.equal(s.state().historyRevision,0);
 x.setRecording(false);s=await x.open();assert.equal(s.state().phase,'PENDING');assert.equal(s.state().historyRevision,1);assert.equal(x.attempts.length,1);
 x.setRecording(true);await s.refresh();assert.equal(s.state().phase,'READY');assert.equal(x.map.size,0);assert.deepEqual(x.attempts[0],x.attempts[1]);
 assert.equal(x.receipt().intervals[0].qualification,'OBSERVATION_ONLY');
});
test('historical conflict does not silently retry or discard; explicit resolution required',async()=>{
 const x=setup();const s=await x.open();x.setConflict();await s.save(x.receipt().intervals[0].id,conf);
 assert.equal(s.state().phase,'CONFLICT');assert.equal(x.map.size,1);
 await s.refresh();assert.equal(x.attempts.length,1);assert.equal(s.state().phase,'CONFLICT');
 await assert.rejects(()=>s.save('anything',conf),/NOT READY/);
 s.discardConflict();assert.equal(x.map.size,0);await s.refresh();assert.equal(s.state().phase,'READY');
});
test('history receipt mismatch stays pending; reset/book switch prunes old journal',async()=>{
 const x=setup();const s=await x.open();x.setMalformed();await s.save(x.receipt().intervals[0].id,conf);
 assert.equal(s.state().phase,'PENDING');assert.equal(s.state().historyRevision,0);assert.equal(x.map.size,1);
 x.setScope({book:'test-book',generation:1});assert.equal(s.checkContext(),false);assert.equal(x.map.size,0);assert.equal(x.receipt(),null);
});
test('recording OFF permits read but no save; recovery storage failure prevents dispatch',async()=>{
 const x=setup();const s=await x.open();x.setRecording(false);
 await assert.rejects(()=>s.save(x.receipt().intervals[0].id,conf),/NOT READY/);assert.equal(x.attempts.length,0);
 x.setRecording(true);x.storage.setItem=()=>{throw Error('STORAGE FAILED');};
 await assert.rejects(()=>s.save(x.receipt().intervals[0].id,conf),/STORAGE FAILED/);assert.equal(x.attempts.length,0);
});
