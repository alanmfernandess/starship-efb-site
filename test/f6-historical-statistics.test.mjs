import test from 'node:test';
import assert from 'node:assert/strict';
import {createF6WaypointSession} from '../data-card/f6-waypoint-session.js';
import {importF6Routes} from '../supabase/functions/simbrief-uplink/f6-navlog.mjs';
import {extractF6HistoricalIntervals} from '../data-card/f6-historical-observations.js';
import {analyzeF6HistoricalFlights as analyze} from '../data-card/f6-historical-statistics.js';

function fixture(n=0,{regime='MNOP',tail='N123TEST',altitude=26000,antiIce='off',middle=true,delta=0}={}){
  const f=ident=>({ident,type:'wpt',stage:'CRZ',altitude_feet:26000,distance:20,track_true:90,oat_isa_dev:0,wind_dir:90,wind_spd:0,time_leg:200});
  const raw={origin:{icao_code:'KSEA'},destination:{icao_code:'KSFO'},alternate:{icao_code:'KLAX'},navlog:{fix:[f('AAA'),f('BBB'),f('CCC')]}};
  const d={origin:'KSEA',destination:'KSFO',registration:tail,generatedAt:1800000000+n,zeroFuelWeightLb:10600,f6Routes:importF6Routes(raw)};
  const s=createF6WaypointSession(d,{regime:'MNOP',antiIce:'off',routeOptions:{MAIN:{initialFuelLb:2400}}});
  s.setActual('MAIN',0,2500);if(middle)s.setActual('MAIN',1,2400);s.setActual('MAIN',2,2300-delta);
  const archive=s.exportArchive(),receipt={archive,revision:archive.events.length,performanceGeneration:4};
  const scope={book:'synthetic-book',generation:4,tail,flightId:s.flightId};
  const confirmations=extractF6HistoricalIntervals(receipt,scope).map(x=>({
    id:x.id,confirmed:true,conditions:{phase:'CRUISE',regime,antiIce,profile:'SELECTED_NOMINAL_CRUISE_1600_RPM',
      homogeneousProfile:true,elapsedSeconds:middle?600:1200,distanceNm:middle?40:80,zeroFuelWeightLb:10600,startPressureAltitudeFt:altitude,
      endPressureAltitudeFt:altitude,meanIsaDeviationC:0,meanAlongTrackWindKt:0},
    uncertainty:{fromFuelLb:2,toFuelLb:2,elapsedSeconds:1},
    cruiseReplay:{confirmed:true,rpm:1600,iceAccumulation:false,representativeConstantConditions:true,nominalPowerConfirmed:true,
      pressureAltitudeFt:altitude,uncertainty:{zeroFuelWeightLb:10,pressureAltitudeFt:20,isaDeviationC:0.5}}}));
  return {receipt,scope,confirmations,legacyOverlapReview:'CONFIRMED_NO_OVERLAP'};
}
test('shared endpoints telescope observed burn, not nominal mass sensitivity; one ratio per flight',()=>{
  const result=analyze([fixture()]);
  assert.equal(result.excluded.length,0);
  const [g]=result.groups,[f]=g.flights;
  assert.equal(g.statistics.distinctFlightCount,1);
  assert.equal(g.statistics.intervalCount,2);
  assert.equal(f.observedBurnLb,200);
  assert.equal(f.observedBurnBoundLb,4);
  assert.equal(f.sharedEndpointCount,1);
  assert.equal(f.endpointResidualScenarios.length,3);
  assert.equal(f.ratio,f.observedBurnLb/f.referenceBurnLb);
  const interior=f.endpointResidualScenarios.find(e=>JSON.parse(e.endpoint)[1]===1);
  assert.ok(Math.abs(interior.plusResidualChangeLb)<2);
  assert.ok(Math.abs(interior.plusResidualChangeLb)>1e-9);
  assert.equal(g.statistics.conditionalMedianInterval95,null);
  assert.equal(result.calibrationEligible,false);
});
test('flight clusters and conditional exact median interval: 6 distinct flights, 12 segments, 96.875% coverage',()=>{
  const g=analyze(Array.from({length:6},(_,i)=>fixture(i,{delta:i*5}))).groups[0];
  const st=g.statistics;
  assert.equal(st.distinctFlightCount,6);
  assert.equal(st.intervalCount,12);
  assert.equal(st.conditionalMedianInterval95.attainedCoverage,0.96875);
  assert.equal(st.conditionalMedianInterval95.lower,st.minRatio);
  assert.equal(st.conditionalMedianInterval95.upper,st.maxRatio);
  assert.equal(st.conditionalMedianInterval95.excludesMeasurementAndModelUncertainty,true);
  assert.equal(st.inferenceQualified,false);
  assert.ok(st.medianAbsoluteDeviation>0);
});
test('strata separate actual regime, tail, PA, and spans; anti-ice and legacy overlap stay excluded',()=>{
  const sources=[fixture(0),fixture(1,{regime:'RCP'}),fixture(2,{tail:'OTHER'}),fixture(3,{altitude:28000}),
    fixture(4,{middle:false}),fixture(5,{antiIce:'on'}),{...fixture(6),legacyOverlapReview:undefined}];
  const a=analyze(sources);
  assert.equal(a.groups.length,5);
  assert.equal(a.excluded.length,4);
  assert.equal(a.excluded.filter(x=>x.reason==='ANTI ICE OBSERVATIONAL ONLY').length,2);
  assert.equal(a.excluded.filter(x=>x.reason==='LEGACY OVERLAP NOT CLEARED').length,2);
});
test('conflicting endpoint bounds, duplicate flight revisions, reset generations and missing sensitivity fail closed',()=>{
  const a=fixture(),b=fixture(1);
  a.confirmations[1].uncertainty.fromFuelLb=3;
  const r=analyze([a]);
  assert.equal(r.groups[0].statistics,null);
  assert.ok(r.excluded.every(x=>x.reason==='INCONSISTENT_SHARED_ENDPOINT_UNCERTAINTY'));
  assert.throws(()=>analyze([b,b]),/DUPLICATE HISTORICAL FLIGHT/);
  assert.throws(()=>analyze([b,{...fixture(2),scope:{...fixture(2).scope,generation:5}}]),/MIXED PERFORMANCE GENERATIONS/);
  delete b.confirmations[0].cruiseReplay.uncertainty.pressureAltitudeFt;
  const partial=analyze([b]);
  assert.equal(partial.excluded[0].reason,'INCOMPLETE REFERENCE SENSITIVITY');
  assert.equal(partial.groups[0].statistics.intervalCount,1);
});
