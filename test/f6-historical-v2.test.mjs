import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {restoreF6WaypointSession} from '../data-card/f6-waypoint-session.js';
import {decodeF6HistoricalReceipt as decode,createF6HistoricalMutation as mutate} from '../data-card/f6-historical-receipt.js';
import {createF6HistoricalSync,createF6HistoricalOutbox} from '../data-card/f6-historical-sync.js';
import {replayF6HistoricalPhases} from '../data-card/f6-historical-phase-reference.js';
const {data,records}=JSON.parse(execFileSync(process.execPath,['test/f6-waypoint-db-fixture.mjs','--json'],{encoding:'utf8'}));
const scope={book:'test-book',generation:0,tail:data.registration,flightId:records[0].flightId};
const session=restoreF6WaypointSession(records.at(-1));session.setActual('MAIN',0,1000);
const archive=session.exportArchive(),identity={tail:scope.tail,flightId:scope.flightId};
const base={book:scope.book,performanceGeneration:0,revision:6,historyRevision:0,archive,confirmations:[]};
const v2={...base,historyContractVersion:2};
const phase={confirmed:true,conditions:{homogeneousProfile:true,phase:'DESCENT',regime:'NOT_APPLICABLE',antiIce:'off',profile:'VMO_MINUS_25_CLEAN',elapsedSeconds:500,distanceNm:20,zeroFuelWeightLb:11878,startPressureAltitudeFt:26000,endPressureAltitudeFt:12000,meanIsaDeviationC:18,meanAlongTrackWindKt:0},uncertainty:{fromFuelLb:5,toFuelLb:5,elapsedSeconds:1},phaseReplay:{version:'F6_PHASE_EVIDENCE_V1',confirmed:true,iceAccumulation:false,cleanConfiguration:true,uninterruptedProfile:true,chartDescentProfileConfirmed:true,uncertainty:{startPressureAltitudeFt:50,endPressureAltitudeFt:50}}};
const legacy={...phase};delete legacy.phaseReplay;
const id='10000000-0000-0000-0000-000000000001';
const row=c=>({route:'MAIN',from_seq:0,to_seq:2,from_revision:6,to_revision:1,revision:1,confirmation:c});
const withConf=c=>({...v2,historyRevision:1,confirmations:[row(c)]});
const d2=r=>decode(r,scope,null,2);
function storage(){const map=new Map();return {map,get length(){return map.size;},key:i=>[...map.keys()][i],getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};}
test('V2 version marker required; V1 and V2 do not silently negotiate receipt contracts',()=>{
 assert.throws(()=>d2(base),/INVALID HISTORICAL RECEIPT/);
 assert.throws(()=>decode(v2,scope),/INVALID HISTORICAL RECEIPT/);
 assert.equal(d2(withConf(legacy)).confirmations.length,1);
 const d=d2(withConf(phase));assert.equal(d.confirmations[0].phaseReplay.version,'F6_PHASE_EVIDENCE_V1');
 assert.throws(()=>decode({...base,historyRevision:1,confirmations:[row(phase)]},scope),/INVALID HISTORICAL RECEIPT/);
 const p=mutate(d,d.intervals[0].id,{operationId:id,confirmation:phase,recordingF6:true,contractVersion:2});
 assert.deepEqual(p.confirmation,phase);assert.equal(p.expectedHistoryRevision,1);
 assert.ok(!Object.hasOwn(p,'historyContractVersion'));
});
test('V2 rejects malformed, mixed or unknown phase evidence before journaling',()=>{
 const bad=[{...phase,cruiseReplay:{}},{...phase,phaseReplay:{...phase.phaseReplay,version:'unknown'}},
 {...phase,phaseReplay:{...phase.phaseReplay,uncertainty:{startPressureAltitudeFt:50}}},
 {...phase,phaseReplay:{...phase.phaseReplay,uncertainty:{startPressureAltitudeFt:50,endPressureAltitudeFt:-1}}},
 {...phase,phaseReplay:{...phase.phaseReplay,factor:1.1}},
 {...phase,conditions:{...phase.conditions,endPressureAltitudeFt:4500}}];
 for(const c of bad){assert.throws(()=>d2(withConf(c)),/INVALID HISTORICAL RECEIPT/);const d=d2(v2);assert.throws(()=>mutate(d,d.intervals[0].id,{operationId:id,confirmation:c,recordingF6:true,contractVersion:2}),/INVALID HISTORICAL CONFIRMATION/);}
});
test('V2 replays level-off from phaseReplay, not cruiseReplay or inferred conditions',()=>{
 const c={...phase,conditions:{...phase.conditions,phase:'DESCENT_LEVEL_OFF',regime:'MNOP',profile:'SELECTED_NOMINAL_CRUISE_1600_RPM',endPressureAltitudeFt:26000},
 phaseReplay:{version:'F6_PHASE_EVIDENCE_V1',confirmed:true,iceAccumulation:false,rpm:1600,representativeConstantConditions:true,nominalPowerConfirmed:true,pressureAltitudeFt:26000,uncertainty:{zeroFuelWeightLb:10,pressureAltitudeFt:50,isaDeviationC:1}}};
 const d=d2(withConf(c)),p=replayF6HistoricalPhases(d.receipt,d.scope,d.confirmations)[0];
 assert.equal(p.reference.status,'AVAILABLE',JSON.stringify(p.reference));
 assert.equal(p.actualPhase,'DESCENT_LEVEL_OFF');assert.equal(p.calibrationEligible,false);
});
test('V2 recovers an already committed V1 mutation with the exact payload and UUID',async()=>{
 const s=storage();const old=createF6HistoricalOutbox(s),d=decode(base,scope),p=mutate(d,d.intervals[0].id,{operationId:id,confirmation:legacy,recordingF6:true});
 old.put(scope,p);const before=[...s.map.values()][0];const outbox=createF6HistoricalOutbox(s,{contractVersion:2});
 assert.deepEqual(outbox.load(scope),p);assert.equal([...s.map.values()][0],before);
 let sent=[],recording=false;
 const sync=createF6HistoricalSync({contractVersion:2,outbox,context:()=>scope,canWrite:()=>recording,request:async q=>{sent.push(q);return {...withConf(legacy),saved:q.action!=='read',idempotent:true};}});
 sync.reset(identity);await sync.refresh();assert.equal(sync.state().phase,'PENDING');assert.equal(s.map.size,1);
 recording=true;await sync.refresh();assert.equal(sync.state().phase,'READY');assert.deepEqual(sent[1],p);assert.equal(s.map.size,0);
});
test('V1 cannot overwrite pending V2 phase evidence; V2 rejects invalid server marker without dropping journal',async()=>{
 const s=storage(),outbox=createF6HistoricalOutbox(s,{contractVersion:2}),d=d2(v2);
 const p=mutate(d,d.intervals[0].id,{operationId:id,confirmation:phase,recordingF6:true,contractVersion:2});outbox.put(scope,p);
 const old=createF6HistoricalOutbox(s);assert.throws(()=>old.load(scope),/INVALID HISTORICAL RECOVERY RECORD/);assert.equal(s.map.size,1);
 let reply={...base,historyRevision:1,confirmations:[row(phase)],saved:true};
 const sync=createF6HistoricalSync({contractVersion:2,outbox,context:()=>scope,canWrite:()=>true,request:async q=>{assert.deepEqual(q,p);return reply;}});
 sync.reset(identity);await sync.refresh();assert.equal(sync.state().phase,'PENDING');assert.deepEqual(outbox.load(scope),p);
 reply={...withConf(phase),saved:true,idempotent:true};await sync.refresh();assert.equal(sync.state().phase,'READY');assert.equal(s.map.size,0);
});
