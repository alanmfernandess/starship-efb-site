import test from 'node:test';
import assert from 'node:assert/strict';
import {createF6WaypointSession} from '../data-card/f6-waypoint-session.js';
import {importF6Routes} from '../supabase/functions/simbrief-uplink/f6-navlog.mjs';
import {extractF6HistoricalIntervals as extract,collectF6HistoricalObservations as collect} from '../data-card/f6-historical-observations.js';

const f=(ident,type='wpt',stage='CRZ',altitude_feet=26000,distance=20)=>({ident,type,stage,altitude_feet,distance,track_true:90,oat_isa_dev:0,wind_dir:90,wind_spd:0,time_leg:200});
function fixture(generatedAt=1800000000){
  const raw={origin:{icao_code:'KSEA'},destination:{icao_code:'KSFO'},alternate:{icao_code:'KLAX'},
    navlog:{fix:[f('DUP'),f('DUP'),f('TOD','ltlg'),f('KSFO','apt','DSC',5000)]},
    alternate_navlog:{fix:[f('TOC','ltlg'),f('TOD','ltlg'),f('KLAX','apt','DSC',5000)]}};
  const data={origin:'KSEA',destination:'KSFO',registration:'N123TEST',generatedAt,zeroFuelWeightLb:10600,f6Routes:importF6Routes(raw)};
  const session=createF6WaypointSession(data,{regime:'MNOP',antiIce:'off',routeOptions:{MAIN:{initialFuelLb:2400}}});
  const scope={book:'synthetic-book',generation:4,tail:data.registration,flightId:session.flightId};
  const receipt=()=>{const archive=session.exportArchive();return {performanceGeneration:scope.generation,revision:archive.events.length,archive};};
  return {session,scope,receipt};
}
function confirm(id,overrides={}){
  return {id,confirmed:true,conditions:{phase:'CRUISE',regime:'RCP',antiIce:'off',profile:'CONFIRMED LEVEL CRUISE',
    homogeneousProfile:true,elapsedSeconds:600,distanceNm:60,zeroFuelWeightLb:10600,
    startPressureAltitudeFt:26000,endPressureAltitudeFt:26000,meanIsaDeviationC:0,meanAlongTrackWindKt:0},
    uncertainty:{fromFuelLb:2,toFuelLb:3,elapsedSeconds:1},...overrides};
}
test('scope, partition, distinct endpoint revisions, gaps and no plan regime inference',()=>{
  const {session:s,scope,receipt}=fixture();
  s.setActual('MAIN',0,2400);s.setActual('MAIN',2,2200);
  s.setActual('ALTERNATE',0,1800);s.setActual('ALTERNATE',1,1700);
  const original=receipt();const [span]=extract(original,scope);
  assert.equal(extract(original,scope).length,1);assert.equal(span.kind,'SPAN');
  assert.equal(span.actualBurnLb,200);assert.equal(span.qualification,'UNCONFIRMED');assert.equal(span.actualRegime,undefined);
  assert.equal(span.calibrationEligible,false);
  const [qualified]=extract(original,scope,[confirm(span.id)]);
  assert.equal(qualified.actualRegime,'RCP');assert.equal(qualified.qualification,'OBSERVATION_ONLY');
  assert.equal(qualified.actualFlowLbH,1200);assert.equal(qualified.uncertainty.burnBoundLb,5);
  assert.deepEqual(qualified.actualFlowBoundsLbH,[3600*195/601,3600*205/599]);
  assert.equal(qualified.calibrationEligible,false);
  s.setActual('MAIN',1,2300);
  const adjacent=extract(receipt(),scope,[confirm(span.id)]);
  assert.deepEqual(adjacent.map(x=>[x.from,x.to,x.kind,x.qualification]),[[0,1,'ADJACENT','UNCONFIRMED'],[1,2,'ADJACENT','UNCONFIRMED']]);
  assert.equal(adjacent[0].toIdent,adjacent[0].fromIdent);
  assert.equal(adjacent[0].actualBurnLb+adjacent[1].actualBurnLb,200);
  const [left,right]=adjacent;
  s.setActual('MAIN',1,2290);
  const corrected=extract(receipt(),scope,[confirm(left.id),confirm(right.id)]);
  assert.notEqual(corrected[0].id,left.id);assert.notEqual(corrected[1].id,right.id);
  assert.ok(corrected.every(x=>x.qualification==='UNCONFIRMED'));
  s.setActual('MAIN',1,null);
  assert.equal(extract(receipt(),scope)[0].kind,'SPAN');
  assert.deepEqual(original.archive.routes.MAIN.rows,receipt().archive.routes.MAIN.rows);
  assert.throws(()=>extract(receipt(),{...scope,generation:3}),/INVALID HISTORICAL SOURCE/);
  assert.throws(()=>extract(receipt(),{...scope,tail:'OTHER'}),/INVALID HISTORICAL SOURCE/);
  assert.throws(()=>extract({...receipt(),revision:999},scope),/INVALID HISTORICAL SOURCE/);
});
test('uncertainty, mixed conditions and duplicate confirmations fail closed',()=>{
  const {session:s,scope,receipt}=fixture();s.setActual('MAIN',0,2400);s.setActual('MAIN',1,2396);
  const [{id}]=extract(receipt(),scope);
  assert.equal(extract(receipt(),scope,[confirm(id)])[0].reason,'SIGNAL NOT RESOLVED');
  assert.equal(extract(receipt(),scope,[confirm(id,{uncertainty:null})])[0].reason,'MEASUREMENT BOUNDS REQUIRED');
  assert.equal(extract(receipt(),scope,[confirm(id,{conditions:{...confirm(id).conditions,homogeneousProfile:false}})])[0].reason,'INCOMPLETE OR MIXED ACTUAL CONDITIONS');
  assert.throws(()=>extract(receipt(),scope,[confirm(id),confirm(id)]),/DUPLICATE OR INVALID HISTORICAL CONFIRMATION/);
});
test('aggregate counts distinct flights rather than intervals, reject duplicate flight revisions and reset mixtures',()=>{
  const sources=[fixture(),fixture(1800000001)].map(x=>{
    x.session.setActual('MAIN',0,2400);x.session.setActual('MAIN',1,2300);x.session.setActual('MAIN',2,2200);
    const receipt=x.receipt();const confirmations=extract(receipt,x.scope).map(a=>confirm(a.id));
    return {receipt,scope:x.scope,confirmations};
  });
  const result=collect(sources);
  assert.equal(result.samples.length,4);assert.equal(result.groups.length,1);
  assert.equal(result.groups[0].intervalCount,4);assert.equal(result.groups[0].distinctFlightCount,2);
  assert.equal(result.groups[0].calibrationEligible,false);
  assert.throws(()=>collect([sources[0],sources[0]]),/DUPLICATE HISTORICAL FLIGHT/);
  assert.throws(()=>collect([sources[0],{...sources[1],scope:{...sources[1].scope,generation:5}}]),/MIXED PERFORMANCE GENERATIONS/);
  const other={...sources[1],scope:{...sources[1].scope,book:'second-book'},confirmations:[]};
  assert.equal(collect([sources[0],other]).groups[0].distinctFlightCount,1);
});
