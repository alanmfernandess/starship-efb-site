import test from 'node:test';
import assert from 'node:assert/strict';
import {reconstructHistoricalPhase as replay,replayF6HistoricalPhases,analyzeF6PhaseSensitivity as sensitivity} from '../data-card/f6-historical-phase-reference.js';
import {climbChart,descentChart,CLIMB_CHART_PROFILE} from '../data-card/f6-phase-charts.js';
import {integrateNominalCruise} from '../data-card/f6-historical-cruise-reference.js';
import {createF6WaypointSession} from '../data-card/f6-waypoint-session.js';
import {importF6Routes} from '../supabase/functions/simbrief-uplink/f6-navlog.mjs';
import {extractF6HistoricalIntervals} from '../data-card/f6-historical-observations.js';
const sample={qualification:'OBSERVATION_ONLY',actualPhase:'DESCENT',actualRegime:'NOT_APPLICABLE',
  antiIce:'off',profile:'VMO_MINUS_25_CLEAN',startFuelLb:2400,endFuelLb:2200,actualBurnLb:200,
  conditions:{startPressureAltitudeFt:26000,endPressureAltitudeFt:12000,elapsedSeconds:480,
    zeroFuelWeightLb:10600,meanIsaDeviationC:0}};
const evidence={confirmed:true,iceAccumulation:false,cleanConfiguration:true,uninterruptedProfile:true,
  chartDescentProfileConfirmed:true};
const climbEvidence={...evidence,rpm:1600,ittC:800,chartSpeedScheduleConfirmed:true,fromOatC:15,toOatC:-20,
  phaseStartFuelLb:2400,seaLevelChartOriginConfirmed:true};
const climb={...sample,actualPhase:'CLIMB',profile:CLIMB_CHART_PROFILE,
  conditions:{...sample.conditions,startPressureAltitudeFt:0,endPressureAltitudeFt:26000}};
test('historical clean descent uses only actual endpoints and original chart; time mismatch is diagnostic',()=>{
  const a=replay(sample,evidence);
  const d=descentChart({fromAltitudeFt:26000,toAltitudeFt:12000,profile:sample.profile});
  assert.equal(a.status,'AVAILABLE',JSON.stringify(a));
  assert.equal(a.sourceClass,'AFM_DIGITIZED_CLEAN_DESCENT_REFERENCE');
  assert.equal(a.referenceBurnLb,d.burnLb);
  assert.equal(a.referenceEndFuelLb+a.referenceBurnLb,sample.startFuelLb);
  assert.equal(a.residualLb,200-d.burnLb);
  assert.equal(a.timeResidualSeconds,480-d.timeMinutes*60);
  assert.equal(replay({...sample,plannedBurnLb:999,conditions:{...sample.conditions,elapsedSeconds:600}},evidence).referenceBurnLb,d.burnLb);
  assert.equal(a.calibrationEligible,false);
});
test('full climb respects original airborne start mass, OAT and chart domains, without ground allowance',()=>{
  const a=replay(climb,climbEvidence);
  const d=climbChart({fromAltitudeFt:0,toAltitudeFt:26000,fromOatC:15,toOatC:-20,initialClimbWeightLb:13000,
    antiIce:'off',profile:CLIMB_CHART_PROFILE});
  assert.equal(a.status,'AVAILABLE',JSON.stringify(a));
  assert.equal(a.referenceBurnLb,d.burnLb);
  assert.equal(a.sourceClass,'AFM_DIGITIZED_CLIMB_REFERENCE');
  for(const e of [{...climbEvidence,seaLevelChartOriginConfirmed:false},{...climbEvidence,phaseStartFuelLb:2500},
    {...climbEvidence,ittC:790},{...climbEvidence,toOatC:-100},{...climbEvidence,rpm:1500}])
    assert.equal(replay(climb,e).status,'UNAVAILABLE');
  assert.equal(replay({...climb,conditions:{...climb.conditions,endPressureAltitudeFt:2000}},climbEvidence).status,'UNAVAILABLE');
});
test('steps require explicitly experimental scenarios, never labelled AFM',()=>{
  const step={...climb,actualPhase:'STEP_CLIMB',conditions:{...climb.conditions,startPressureAltitudeFt:26000,endPressureAltitudeFt:28000}};
  const e={...climbEvidence,fromOatC:-20,toOatC:-25,experimentalStepScenarioConfirmed:true,seaLevelChartOriginConfirmed:false};
  const a=replay(step,e);
  assert.equal(a.status,'AVAILABLE',JSON.stringify(a));
  assert.equal(a.sourceClass,'EXPERIMENTAL_STEP_CLIMB_CHART_DIFFERENCE');
  assert.equal(replay(step,{...e,experimentalStepScenarioConfirmed:false}).status,'UNAVAILABLE');
  const down={...sample,actualPhase:'STEP_DESCENT'};
  assert.equal(replay(down,evidence).status,'UNAVAILABLE');
  assert.equal(replay(down,{...evidence,experimentalStepScenarioConfirmed:true}).sourceClass,'EXPERIMENTAL_STEP_DESCENT_CHART_DIFFERENCE');
});
test('level-offs preserve phase identity, replay actual regime, reject non-constant conditions',()=>{
  const s={...sample,actualPhase:'CLIMB_LEVEL_OFF',actualRegime:'RCP',profile:'SELECTED_NOMINAL_CRUISE_1600_RPM',
    conditions:{...sample.conditions,endPressureAltitudeFt:26000}};
  const e={confirmed:true,rpm:1600,iceAccumulation:false,representativeConstantConditions:true,
    nominalPowerConfirmed:true,pressureAltitudeFt:26000};
  const a=replay(s,e);
  const d=integrateNominalCruise({regime:'RCP',antiIce:'off',pressureAltitudeFt:26000,isaDeviationC:0,
    zeroFuelWeightLb:10600,startFuelLb:2400,elapsedSeconds:480});
  assert.equal(a.status,'AVAILABLE',JSON.stringify(a));
  assert.equal(a.referenceBurnLb,d.referenceBurnLb);
  assert.equal(a.sourceClass,'NOMINAL_CRUISE_EVALUATOR_LEVEL_OFF');
  assert.equal(replay(s,{...e,representativeConstantConditions:false}).status,'UNAVAILABLE');
  assert.equal(replay({...s,conditions:{...s.conditions,endPressureAltitudeFt:25000}},e).status,'UNAVAILABLE');
});
test('mixed, low arrival, approach, unsupported ice, unconfirmed or depleted cases fail closed',()=>{
  for(const s of [{...sample,actualPhase:'APPROACH'},{...sample,actualPhase:'TRANSITION'},
    {...sample,actualPhase:'ARRIVAL_FIX_DESCENT',conditions:{...sample.conditions,endPressureAltitudeFt:4500}},
    {...sample,antiIce:'on'},{...sample,qualification:'UNCONFIRMED'},
    {...sample,startFuelLb:1,endFuelLb:0,actualBurnLb:1}])
    assert.equal(replay(s,evidence).status,'UNAVAILABLE');
  for(const e of [undefined,{...evidence,uninterruptedProfile:false},{...evidence,iceAccumulation:true},
    {...evidence,cleanConfiguration:false}])assert.equal(replay(sample,e).status,'UNAVAILABLE');
});
test('replay is bound to current acknowledged endpoints and explicit actual evidence, not planned CRZ',()=>{
  const f=ident=>({ident,type:'wpt',stage:'CRZ',altitude_feet:26000,distance:20,track_true:90,oat_isa_dev:0,wind_dir:90,wind_spd:0,time_leg:200});
  const raw={origin:{icao_code:'KSEA'},destination:{icao_code:'KSFO'},alternate:{icao_code:'KLAX'},navlog:{fix:[f('AAA'),f('BBB')]}};
  const d={origin:'KSEA',destination:'KSFO',registration:'N123TEST',generatedAt:1800000000,zeroFuelWeightLb:10600,f6Routes:importF6Routes(raw)};
  const session=createF6WaypointSession(d,{regime:'MNOP',antiIce:'off',routeOptions:{MAIN:{initialFuelLb:2400}}});
  session.setActual('MAIN',0,2400);session.setActual('MAIN',1,2200);
  const getReceipt=()=>{const archive=session.exportArchive();return {archive,revision:archive.events.length,performanceGeneration:4};};
  const scope={book:'synthetic-book',generation:4,tail:d.registration,flightId:session.flightId};
  const receipt=getReceipt(),[{id}]=extractF6HistoricalIntervals(receipt,scope);
  const c={id,confirmed:true,conditions:{...sample.conditions,phase:'DESCENT',regime:'NOT_APPLICABLE',antiIce:'off',
    profile:sample.profile,homogeneousProfile:true,distanceNm:35,meanAlongTrackWindKt:0},
    uncertainty:{fromFuelLb:2,toFuelLb:3,elapsedSeconds:1},phaseReplay:evidence};
  assert.equal(replayF6HistoricalPhases(receipt,scope,[c])[0].reference.status,'AVAILABLE');
  assert.equal(replayF6HistoricalPhases(receipt,scope,[{...c,phaseReplay:undefined}])[0].reference.status,'UNAVAILABLE');
  session.setActual('MAIN',1,2210);
  assert.equal(replayF6HistoricalPhases(getReceipt(),scope,[c])[0].reference.status,'UNAVAILABLE');
});

const measured={...sample,uncertainty:{fromFuelLb:2,toFuelLb:3,elapsedSeconds:1}};
test('descent local sensitivities distinguish chart burn, measured burn and actual duration',()=>{
  const e={...evidence,uncertainty:{startPressureAltitudeFt:20,endPressureAltitudeFt:20}};
  const a=sensitivity(measured,e);
  assert.equal(a.sensitivityStatus,'COMPLETE_LOCAL_PERTURBATIONS');
  assert.equal(a.sensitivities.length,10);
  const p=a.sensitivities.find(x=>x.field==='startFuelLb'&&x.change===2);
  assert.equal(p.referenceBurnLb,a.referenceBurnLb);
  assert.equal(p.residualChangeLb,2);
  const t=a.sensitivities.find(x=>x.field==='elapsedSeconds'&&x.change===1);
  assert.equal(t.referenceBurnLb,a.referenceBurnLb);
  assert.equal(t.timeResidualChangeSeconds,1);
  assert.equal(t.residualChangeLb,0);
  const h=a.sensitivities.find(x=>x.field==='endPressureAltitudeFt'&&x.change===20);
  assert.equal(h.referenceBurnLb,descentChart({fromAltitudeFt:26000,toAltitudeFt:12020,profile:sample.profile}).burnLb);
  assert.equal(a.calibrationEligible,false);
});
test('shared climb origin fuel perturbed once with the measured start and nominal chart mass',()=>{
  const s={...climb,uncertainty:measured.uncertainty};
  const e={...climbEvidence,uncertainty:{startPressureAltitudeFt:0,endPressureAltitudeFt:20,zeroFuelWeightLb:10,fromOatC:0.5,toOatC:0.5}};
  const a=sensitivity(s,e);
  assert.equal(a.status,'AVAILABLE');
  assert.equal(a.sensitivityStatus,'COMPLETE_LOCAL_PERTURBATIONS',JSON.stringify(a.sensitivities));
  assert.ok(!a.sensitivities.some(x=>x.field==='phaseStartFuelLb'));
  const p=a.sensitivities.find(x=>x.field==='startFuelLb'&&x.change===2);
  const d=climbChart({fromAltitudeFt:0,toAltitudeFt:26000,fromOatC:15,toOatC:-20,initialClimbWeightLb:13002,
    antiIce:'off',profile:CLIMB_CHART_PROFILE});
  assert.equal(p.referenceBurnLb,d.burnLb);
  assert.equal(p.residualLb,202-d.burnLb);
  const bad=sensitivity(s,{...e,uncertainty:{...e.uncertainty,startPressureAltitudeFt:10}});
  assert.equal(bad.sensitivityStatus,'INCOMPLETE_OR_OUTSIDE_DOMAIN');
  assert.equal(bad.sensitivities.find(x=>x.field==='startPressureAltitudeFt'&&x.change===10).reason,'SEA LEVEL ORIGIN SHIFT UNSUPPORTED');
});
test('step-climb perturbation shares actual local start mass; mid-climb origin has separate declared bound',()=>{
  const s={...climb,actualPhase:'STEP_CLIMB',uncertainty:measured.uncertainty,
    conditions:{...climb.conditions,startPressureAltitudeFt:26000,endPressureAltitudeFt:28000}};
  const e={...climbEvidence,fromOatC:-20,toOatC:-25,experimentalStepScenarioConfirmed:true,
    uncertainty:{startPressureAltitudeFt:10,endPressureAltitudeFt:10,zeroFuelWeightLb:10,fromOatC:0.1,toOatC:0.1}};
  const a=sensitivity(s,e);
  const p=a.sensitivities.find(x=>x.field==='startFuelLb'&&x.change===2);
  assert.equal(p.status,'AVAILABLE');
  assert.equal(p.residualLb,202-p.referenceBurnLb);
  assert.ok(!a.sensitivities.some(x=>x.field==='phaseStartFuelLb'));
  const mid=sensitivity({...s,actualPhase:'CLIMB'},{...e,phaseStartFuelLb:2450});
  assert.equal(mid.status,'AVAILABLE');
  assert.equal(mid.sensitivityStatus,'INCOMPLETE_OR_OUTSIDE_DOMAIN');
  assert.equal(mid.sensitivities.find(x=>x.field==='phaseStartFuelLb').status,'BOUND NOT DECLARED OR INVALID');
});
test('level-off perturbation shifts both endpoint altitudes and nominal evidence together',()=>{
  const s={...measured,actualPhase:'DESCENT_LEVEL_OFF',actualRegime:'MNOP',profile:'SELECTED_NOMINAL_CRUISE_1600_RPM',
    conditions:{...sample.conditions,endPressureAltitudeFt:26000}};
  const e={confirmed:true,rpm:1600,iceAccumulation:false,representativeConstantConditions:true,
    nominalPowerConfirmed:true,pressureAltitudeFt:26000,
    uncertainty:{pressureAltitudeFt:20,isaDeviationC:0.5,zeroFuelWeightLb:10}};
  const a=sensitivity(s,e);
  assert.equal(a.sensitivityStatus,'COMPLETE_LOCAL_PERTURBATIONS');
  const p=a.sensitivities.find(x=>x.field==='pressureAltitudeFt'&&x.change===20);
  const d=integrateNominalCruise({regime:'MNOP',antiIce:'off',pressureAltitudeFt:26020,isaDeviationC:0,
    zeroFuelWeightLb:10600,startFuelLb:2400,elapsedSeconds:480});
  assert.equal(p.referenceBurnLb,d.referenceBurnLb);
  assert.equal(a.sensitivities.filter(x=>x.field==='pressureAltitudeFt').length,2);
});
test('missing measurement bounds or chart domain crossing are not silently zeroed or extrapolated',()=>{
  const a=sensitivity(measured,{...evidence,uncertainty:{startPressureAltitudeFt:20}});
  assert.equal(a.sensitivityStatus,'INCOMPLETE_OR_OUTSIDE_DOMAIN');
  const s={...measured,conditions:{...measured.conditions,endPressureAltitudeFt:5000}};
  const q=sensitivity(s,{...evidence,uncertainty:{startPressureAltitudeFt:20,endPressureAltitudeFt:10}});
  assert.equal(q.sensitivityStatus,'INCOMPLETE_OR_OUTSIDE_DOMAIN');
  assert.equal(q.sensitivities.find(x=>x.field==='endPressureAltitudeFt'&&x.change===-10).status,'UNAVAILABLE');
  const z=sensitivity({...measured,uncertainty:{...measured.uncertainty,fromFuelLb:250}},
    {...evidence,uncertainty:{startPressureAltitudeFt:20,endPressureAltitudeFt:20}});
  assert.equal(z.sensitivityStatus,'INCOMPLETE_OR_OUTSIDE_DOMAIN');
  assert.equal(z.sensitivities.find(x=>x.field==='startFuelLb'&&x.change===-250).status,'UNAVAILABLE');
});
