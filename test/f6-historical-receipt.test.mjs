import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {restoreF6WaypointSession} from '../data-card/f6-waypoint-session.js';
import {decodeF6HistoricalReceipt as decode,createF6HistoricalMutation as mutation} from '../data-card/f6-historical-receipt.js';
const {data,records}=JSON.parse(execFileSync(process.execPath,['test/f6-waypoint-db-fixture.mjs','--json'],{encoding:'utf8'}));
const scope={book:'synthetic-book',generation:0,tail:data.registration,flightId:records[0].flightId};
const conf={confirmed:true,conditions:{homogeneousProfile:true,phase:'CRUISE',regime:'MNOP',antiIce:'off',profile:'CONFIRMED',elapsedSeconds:500,distanceNm:20,zeroFuelWeightLb:11878,startPressureAltitudeFt:26000,endPressureAltitudeFt:26000,meanIsaDeviationC:18,meanAlongTrackWindKt:0},uncertainty:{fromFuelLb:5,toFuelLb:5,elapsedSeconds:1}};
const op='10000000-0000-0000-0000-000000000001';
function fixture(){
 const s=restoreF6WaypointSession(records.at(-1));s.setActual('MAIN',0,1000);
 const row={route:'MAIN',from_seq:0,to_seq:2,from_revision:6,to_revision:1,revision:1,confirmation:conf};
 return {s,row,receipt:{book:scope.book,performanceGeneration:0,revision:6,historyRevision:1,archive:s.exportArchive(),confirmations:[row]}};
}
test('decode binds acknowledged archive and exact current interval to private scope',()=>{
 const {receipt}=fixture();const d=decode(receipt,scope);
 assert.equal(d.intervals.length,1);assert.equal(d.intervals[0].qualification,'OBSERVATION_ONLY');assert.equal(d.intervals[0].calibrationEligible,false);
 assert.throws(()=>decode(receipt,{...scope,book:'other'}),/INVALID HISTORICAL RECEIPT/);
 assert.throws(()=>decode(receipt,{...scope,generation:1}),/INVALID HISTORICAL RECEIPT/);
 assert.throws(()=>decode({...receipt,historyRevision:0},scope),/INVALID HISTORICAL RECEIPT/);
 assert.throws(()=>decode(receipt,scope,{revision:7,historyRevision:1}),/INVALID HISTORICAL RECEIPT/);
 assert.throws(()=>decode(receipt,scope,{revision:6,historyRevision:2}),/INVALID HISTORICAL RECEIPT/);
});
test('reject duplicate, stale or foreign confirmations, even when archive is compatible',()=>{
 const {s,row,receipt}=fixture();
 assert.throws(()=>decode({...receipt,confirmations:[row,row]},scope),/INVALID HISTORICAL RECEIPT/);
 assert.throws(()=>decode({...receipt,confirmations:[{...row,from_revision:1}]},scope),/INVALID HISTORICAL RECEIPT/);
 assert.throws(()=>decode({...receipt,confirmations:[{...row,confirmation:{...conf,factor:1.1}}]},scope),/INVALID HISTORICAL RECEIPT/);
 s.setActual('MAIN',1,950);const split={...receipt,revision:7,archive:s.exportArchive()};
 assert.throws(()=>decode(split,scope),/INVALID HISTORICAL RECEIPT/);
 assert.equal(decode({...split,confirmations:[]},scope).intervals.length,2);
});
test('construct fenced mutation without credentials, automatic writes or factors',()=>{
 const d=decode(fixture().receipt,scope);const id=d.intervals[0].id;
 const p=mutation(d,id,{operationId:op,confirmation:conf,recordingF6:true});
 assert.deepEqual(p,{action:'confirm',tail:scope.tail,flight:scope.flightId,performanceGeneration:0,recordingF6:true,expectedSourceRevision:6,expectedHistoryRevision:1,operationId:op,route:'MAIN',from:0,to:2,fromRevision:6,toRevision:1,confirmation:conf});
 const clear=mutation(d,id,{operationId:op,recordingF6:true});assert.equal(clear.action,'clear');assert.ok(!('confirmation' in clear));
 assert.throws(()=>mutation(d,id,{operationId:op,recordingF6:false}),/F6 RECORDING OFF/);
 assert.throws(()=>mutation(d,'stale',{operationId:op,recordingF6:true}),/HISTORICAL INTERVAL STALE/);
 assert.throws(()=>mutation(d,id,{operationId:'bad',recordingF6:true}),/INVALID HISTORICAL OPERATION ID/);
 const empty=decode({book:scope.book,performanceGeneration:0,revision:0,historyRevision:0,archive:null,confirmations:[]},scope);
 assert.deepEqual(empty.intervals,[]);
});
