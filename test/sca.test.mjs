import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {evaluateSca,SCA_VERSION} from '../data-card/sca.js';
import {createScaRuntime} from '../data-card/sca-runtime.js';
import {readStepObservations,fitSteps,createScaCalibration} from '../data-card/sca-history.js';
import {restoreF6WaypointSession,createF6WaypointSession} from '../data-card/f6-waypoint-session.js';
import {createF6LegProjector} from '../data-card/f6-leg-performance.js';
import {CLIMB_CHART_PROFILE} from '../data-card/f6-phase-charts.js';
const {data,records}=JSON.parse(execFileSync(process.execPath,['test/f6-waypoint-db-fixture.mjs','--json'],{encoding:'utf8'}));
const scope={book:'test-book',generation:0,tail:data.registration,flightId:records[0].flightId};
function scenario(regime='MNOP'){
  const points=['FIX','TOD'].map((ident,sequence)=>({...data.f6Routes.main.points[0],sequence,ident,type:sequence?'ltlg':'wpt',
    stage:'CRZ',altitudeFt:26000,distanceNm:sequence?350:0,isaDeviationC:0,windKt:20,windFrom:90,trackTrue:90}));
  const basis={zfw:10600,minimum:500,limits:{tankCapacity:3752,maxLanding:14500,maxTakeoff:14900}};
  const weather={flightId:scope.flightId,source:'SYNTHETIC',anchorRevision:1,validFrom:1,validUntil:4102444800000,legs:[{sequence:1,altitudeFt:28000,isaDeviationC:0,
    windKt:60,windFrom:270,climbAlongKt:0,descentAlongKt:0}]};
  return {asOf:1000,cleanUninterruptedConfirmed:true,flightId:scope.flightId,points,anchor:{sequence:0,fuelLb:2400,revision:1},regime,basis,afterTodLb:300,
    antiIce:'off',iceAccumulation:false,factorPct:0,pressureLevelsConfirmed:true,weather,levels:[28000],
    profile:CLIMB_CHART_PROFILE+'+VMO_MINUS_25_CLEAN',maxDelayMinutes:5};
}
function evidence(s){
  return {version:SCA_VERSION,flightId:s.flightId,anchorRevision:1,regime:s.regime,weatherSource:s.weather.source,
    profile:s.profile,reviewed:true,evidenceId:'SYNTHETIC_ONLY',errorLb:10,timeErrorMinutes:1,levels:s.levels};
}
for(const regime of ['MNOP','RCP'])test('SCA '+regime+': exact F6 hold, bounded advisory and no plan changes',()=>{
  const s=scenario(regime),before=structuredClone(s);
  const projection=createF6LegProjector({zeroFuelWeightLb:10600,antiIce:'off'})({from:s.points[0],to:s.points[1],startFuelLb:2400,regime});
  const r=evaluateSca(s);
  assert.equal(r.reason,'VALIDATION_REQUIRED',JSON.stringify(r));
  assert.equal(r.recommendation,null);assert.equal(r.hold.burnLb,2400-(2400-projection.burnLb));
  assert.equal(r.hold.minutes,projection.timeMinutes);
  assert.deepEqual(s,before);
  s.validation=evidence(s);
  const v=evaluateSca(s);
  assert.equal(v.status,'ADVISORY',JSON.stringify(v));
  assert.ok(v.recommendation.adjusted.verticalLb>0);
  assert.equal(v.recommendation.adjusted.arrivalLb,2100-v.recommendation.adjusted.burnLb);
  s.factorPct=3;const adj=evaluateSca(s);
  assert.ok(adj.hold.burnLb>v.hold.burnLb);assert.deepEqual(adj.nominal,v.nominal);
  s.validation.errorLb=999;
  assert.equal(evaluateSca(s).recommendation,null);
});
test('SCA rejects missing, stale or unsupported data; no borrowing winds, chart extension or overlap',()=>{
  for(const change of [s=>s.points[0].isaDeviationC=null,s=>s.weather.legs=[],s=>s.weather.flightId='old',s=>s.weather.validUntil=2000,s=>s.weather.validFrom=2000,s=>s.profile=null,s=>s.weather.legs[0].windKt=null,
    s=>s.points[1].windKt=null,s=>s.points[1].stage='DSC',s=>s.points[1].ident='XXX',
    s=>s.iceAccumulation=null,s=>s.antiIce='on',s=>s.factorPct=6,s=>s.basis.minimum=2300,
    s=>s.anchor.fuelLb=null,s=>s.levels=[41000],s=>s.weather.legs.push(s.weather.legs[0]),
    s=>s.points[1].distanceNm=1,s=>delete s.weather.legs[0].climbAlongKt,
    s=>delete s.weather.legs[0].descentAlongKt,s=>s.weather.legs[0].isaDeviationC=100]){
    const s=scenario();s.validation=evidence(s);change(s);
    const r=evaluateSca(s);
    assert.equal(r.recommendation,null,String(change));assert.notEqual(r.status,'ADVISORY');
  }
});
test('SCA orders only real fixes; nominal agreement and uncertainty matter',()=>{
  const s=scenario();s.points.splice(1,0,{...s.points[1],ident:'NEXT',type:'wpt',distanceNm:80});
  s.points[2].sequence=2;s.weather.legs.push({...s.weather.legs[0],sequence:2});
  s.validation=evidence(s);
  const r=evaluateSca(s);assert.deepEqual(r.candidates.map(x=>x.ident),['FIX','NEXT']);
  assert.ok(r.candidates[0].savingLb>r.candidates[1].savingLb);
  s.validation.errorLb=200;
  assert.equal(evaluateSca(s).reason,'NO_ROBUST_ADVANTAGE');
});

function history(){
  const f=restoreF6WaypointSession(records.at(-1));f.setActual('MAIN',0,1000);
  const confirmation={confirmed:true,conditions:{homogeneousProfile:true,phase:'STEP_DESCENT',regime:'NOT_APPLICABLE',
    antiIce:'off',profile:'VMO_MINUS_25_CLEAN',elapsedSeconds:500,distanceNm:20,zeroFuelWeightLb:11878,
    startPressureAltitudeFt:26000,endPressureAltitudeFt:12000,meanIsaDeviationC:18,meanAlongTrackWindKt:0},
    uncertainty:{fromFuelLb:1,toFuelLb:1,elapsedSeconds:1},phaseReplay:{version:'F6_PHASE_EVIDENCE_V1',confirmed:true,
      iceAccumulation:false,cleanConfiguration:true,uninterruptedProfile:true,chartDescentProfileConfirmed:true,
      experimentalStepScenarioConfirmed:true,uncertainty:{startPressureAltitudeFt:50,endPressureAltitudeFt:50}}};
  return {book:scope.book,performanceGeneration:0,revision:6,historyRevision:1,historyContractVersion:2,
    archive:f.exportArchive(),confirmations:[{route:'MAIN',from_seq:0,to_seq:2,from_revision:6,to_revision:1,revision:1,confirmation}]};
}
test('SCA V2 replay: actual step only, immutable, scoped, no legacy, level-off or V1 fallback',()=>{
  const receipt=history(),original=structuredClone(receipt);
  const rows=readStepObservations(receipt,scope);
  assert.equal(rows.length,1);assert.equal(rows[0].phase,'STEP_DESCENT');
  assert.equal(rows[0].burnLb,100);assert.equal(rows[0].revision,6);assert.ok(rows[0].noiseLb>=2);
  assert.deepEqual(receipt,original);
  assert.throws(()=>readStepObservations(receipt,{...scope,generation:1}));
  assert.throws(()=>readStepObservations({...receipt,historyContractVersion:1},scope));
  const c=receipt.confirmations[0].confirmation;
  c.uncertainty.fromFuelLb=110;assert.deepEqual(readStepObservations(receipt,scope),[]);
  c.uncertainty.fromFuelLb=1;delete c.phaseReplay;assert.deepEqual(readStepObservations(receipt,scope),[]);
});
function sampleFlights(){
  return Array.from({length:12},(_,i)=>({phase:'STEP_CLIMB',flightId:'flight'+i,id:'fix'+i,physicalId:'sim'+i,
    revision:4,historyRevision:1,flownAt:i+1,verified:true,regime:'MNOP',actualCruiseRegime:'MNOP',base:26000,h:28000,weight:13000,isa:0,
    profile:CLIMB_CHART_PROFILE,referenceVersion:'test',basis:'synthetic',referenceLb:100,burnLb:103,noiseLb:0.5,timeResidualSeconds:3,timeBoundSeconds:1}));
}
test('SCA temporal split: improvement, independence, sensitivity, limits and domain',()=>{
  const a=sampleFlights(),fit=rows=>fitSteps(rows,'STEP_CLIMB');
  const p=fit(a);assert.equal(p.training,8);assert.equal(p.holdout,4);assert.equal(p.ratio,1.03);
  assert.equal(p.maeLb,0);assert.equal(p.baselineMaeLb,3);
  assert.throws(()=>fit(a.slice(1)),/INSUFFICIENT/);
  for(const mutation of [{physicalId:a[0].physicalId},{weight:14000},{base:24000},{noiseLb:4},{burnLb:95}]){
    assert.throws(()=>fit(a.map((x,i)=>i<8?x:{...x,...mutation})));
  }
  assert.throws(()=>fit(a.map(x=>({...x,burnLb:110}))),/LIMIT/);
});
test('SCA manual version, re-read before use, rollback and current-flight exclusion',async()=>{
  const rows=sampleFlights(),cal=createScaCalibration(async id=>rows.filter(x=>x.flightId===id));
  const {version,model}=await cal.propose('STEP_CLIMB',rows,'new');
  model.ratio=2;
  assert.equal(await cal.modelFor('new'),null);
  await assert.rejects(cal.apply(version,false,'new'),/MANUAL/);
  await assert.rejects(cal.apply('wrong',true,'new'),/MANUAL/);
  await cal.apply(version,true,'new');
  const active=await cal.modelFor('new');
  assert.equal(active.STEP_CLIMB.ratio,1.03);assert.equal(active.STEP_DESCENT,undefined);
  await assert.rejects(cal.modelFor('flight1'),/REVIEW/);
  rows[0].historyRevision++;await assert.rejects(cal.modelFor('new'),/STALE/);
  cal.reset();assert.equal(await cal.modelFor('new'),null);
});
function controller(){
  const s=scenario(),input=structuredClone(data);
  input.f6Routes.main.points=s.points;input.zeroFuelWeightLb=s.basis.zfw;input.rcp={basis:s.basis};
  const session=createF6WaypointSession(input,{regime:s.regime,antiIce:'off',routeOptions:records[0].options});
  session.setActual('MAIN',0,2400);
  const archive=session.exportArchive(),receipt={performanceGeneration:0,archive,revision:archive.events.length};
  const ctx={...scope,plan:{data:input},regime:s.regime,antiIce:'off',factorPct:0};
  const memory=new Map(),storage={getItem:k=>memory.get(k)??null};
  const api=createScaRuntime({context:()=>({...ctx}),storage,waypoints:async(action,id,expected)=>{
    assert.equal(action,'read');assert.equal(id.flight,scope.flightId);assert.equal(expected.book,scope.book);return receipt;
  }});
  return {api,ctx,receipt,input:{...s,anchorRevision:receipt.revision,sequence:0,currentFixConfirmed:true,validation:evidence(s)}};
}
test('SCA F2 read-only integration: protected flight inputs, latest F6 anchor, no approval by input',async()=>{
  const {api,ctx,input,receipt}=controller(),saved=structuredClone(receipt);
  const basis=await api.prepare();
  assert.deepEqual(basis.legs.map(x=>x.ident),['FIX','TOD']);
  assert.equal(basis.fuelLb,2400);assert.equal(basis.anchorRevision,receipt.revision);
  input.factorPct=5;input.anchor.fuelLb=3333;
  const result=await api.evaluate(input);
  assert.equal(result.reason,'VALIDATION_REQUIRED',JSON.stringify(result));
  assert.equal(result.factorPct,0);assert.equal(result.anchor.fuelLb,2400);
  assert.deepEqual(receipt,saved);assert.equal(result.recommendation,null);
  input.anchorRevision++;input.weather.anchorRevision++;
  assert.equal((await api.evaluate(input)).reason,'CURRENT_AFOB_REQUIRED');
  ctx.regime='RCP';assert.equal((await api.evaluate(input)).reason,'F6_BASIS_MISMATCH');
  await assert.rejects(api.observations(scope.flightId),/HISTORICAL_SCOPE/);
  await assert.rejects(api.observations('123/SBGL/SBGR/OTHER'),/HISTORICAL_SCOPE/);
});

test('SCA rejects context change during the F6 read and missing factors',async()=>{
  const {api,ctx,input}=controller();
  const task=api.evaluate(input);ctx.generation++;
  assert.equal((await task).status,'UNAVAILABLE');
  ctx.generation--;ctx.factorPct=null;
  assert.equal((await api.evaluate(input)).reason,'F2_CONFIGURATION_NOT_READY');
  ctx.factorPct=0;ctx.plan=null;
  assert.equal((await api.evaluate(input)).recommendation,null);
});
test('SCA refuses mixed actual cruise context, duplicates and revised proposals',async()=>{
  const rows=sampleFlights(),cal=createScaCalibration(async id=>rows.filter(x=>x.flightId===id));
  rows[1].actualCruiseRegime='RCP';
  await assert.rejects(cal.propose('STEP_CLIMB',rows,'new'),/MIXED_STEP_DOMAIN/);
  rows[1].actualCruiseRegime='MNOP';
  const p=await cal.propose('STEP_CLIMB',rows,'new');
  rows[2].revision++;
  await assert.rejects(cal.apply(p.version,true,'new'),/STALE/);
  assert.deepEqual(cal.state(),{});
  rows[0].verified=false;
  await assert.rejects(cal.propose('STEP_CLIMB',rows,'new'),/REVIEW/);
});
test('SCA a versioned correction is vertical-only and cannot be extrapolated',()=>{
  const s=scenario(),r=evaluateSca(s);
  const m={STEP_CLIMB:{...fitSteps(sampleFlights(),'STEP_CLIMB'),tail:scope.tail}};
  const adjusted=evaluateSca(s,m);
  assert.equal(adjusted.candidates.length,1,JSON.stringify(adjusted.rejected));
  assert.deepEqual(adjusted.hold,r.hold);assert.deepEqual(adjusted.nominal,r.nominal);
  assert.deepEqual(adjusted.candidates[0].raw,r.candidates[0].raw);
  assert.ok(adjusted.candidates[0].adjusted.verticalLb>r.candidates[0].raw.verticalLb);
  assert.ok(adjusted.candidates[0].adjusted.guardLb>0);
  s.regime='RCP';assert.equal(evaluateSca(s,m).recommendation,null);
  s.regime='MNOP';s.anchor.fuelLb++;
  assert.equal(evaluateSca(s,m).candidates.length,0);
});
