import test from 'node:test';
import assert from 'node:assert/strict';
import {integrateNominalCruise as integrate,replayF6HistoricalCruise as replay} from '../data-card/f6-historical-cruise-reference.js';
import {mnopPerformance} from '../data-card/cruise.js';
import {createRcpPrototype} from '../data-card/rcp-calibration-model.js';
import data from '../data-card/rcp-calibration-data.js';
import {createF6WaypointSession} from '../data-card/f6-waypoint-session.js';
import {importF6Routes} from '../supabase/functions/simbrief-uplink/f6-navlog.mjs';
import {extractF6HistoricalIntervals} from '../data-card/f6-historical-observations.js';
const rcp=createRcpPrototype(data);
const nominal={regime:'MNOP',antiIce:'off',pressureAltitudeFt:26000,isaDeviationC:0,zeroFuelWeightLb:10600,startFuelLb:2500,elapsedSeconds:1800};
function numerical(input){
  const {regime,antiIce,pressureAltitudeFt:h,isaDeviationC:i}=input;
  const ff=w=>regime==='MNOP'?mnopPerformance({altitudeFt:h,isaDeviationC:i,weightLb:w,antiIce}).totalFuelFlowLbH:
    rcp({pressure_alt_ft:h,isa_delta_c:i,weight_lb:w}).fuel_flow_lb_hr_total*(antiIce==='on'?0.9:1);
  const initial=input.zeroFuelWeightLb+input.startFuelLb;
  let mass=initial;
  const n=10000,dt=input.elapsedSeconds/3600/n;
  for(let j=0;j<n;j++){
    const a=ff(mass),b=ff(mass-a*dt/2),c=ff(mass-b*dt/2),d=ff(mass-c*dt);
    mass-=dt*(a+2*b+2*c+d)/6;
  }
  return initial-mass;
}
test('analytic variable-mass time integration agrees with independent RK4 across mass knots for both regimes',()=>{
  for(const regime of ['MNOP','RCP'])for(const antiIce of ['off','on']){
    const input={...nominal,regime,antiIce};
    const a=integrate(input);
    assert.equal(a.status,'AVAILABLE',JSON.stringify(a));
    assert.ok(a.cells.length>=2);
    assert.ok(Math.abs(a.referenceBurnLb-numerical(input))<1e-5);
    assert.ok(Math.abs(a.referenceEndFuelLb+a.referenceBurnLb-input.startFuelLb)<1e-9);
    assert.ok(Math.abs(a.cells.reduce((s,x)=>s+x.seconds,0)-input.elapsedSeconds)<1e-8);
    assert.ok(a.numericalMassClosureLb<1e-7);
  }
});
test('nominal replay rejects missing domain, unsupported transition, exhaustion and malformed inputs',()=>{
  for(const patch of [{startFuelLb:4000},{startFuelLb:400},{pressureAltitudeFt:50000},{isaDeviationC:999},
    {regime:'RCP',pressureAltitudeFt:11000},{elapsedSeconds:0},{elapsedSeconds:86401},{elapsedSeconds:86400},
    {zeroFuelWeightLb:NaN},{antiIce:null}])
    assert.equal(integrate({...nominal,...patch}).status,'UNAVAILABLE',JSON.stringify(patch));
});
function fixture(){
  const f=ident=>({ident,type:'wpt',stage:'CRZ',altitude_feet:26000,distance:20,track_true:90,oat_isa_dev:0,wind_dir:90,wind_spd:0,time_leg:200});
  const raw={origin:{icao_code:'KSEA'},destination:{icao_code:'KSFO'},alternate:{icao_code:'KLAX'},navlog:{fix:[f('AAA'),f('BBB')]}};
  const d={origin:'KSEA',destination:'KSFO',registration:'N123TEST',generatedAt:1800000000,zeroFuelWeightLb:10600,f6Routes:importF6Routes(raw)};
  const s=createF6WaypointSession(d,{regime:'MNOP',antiIce:'off',routeOptions:{MAIN:{initialFuelLb:2400}}});
  s.setActual('MAIN',0,2500);s.setActual('MAIN',1,2250);
  const archive=s.exportArchive(),receipt={archive,revision:archive.events.length,performanceGeneration:4};
  const scope={book:'synthetic-book',generation:4,tail:d.registration,flightId:s.flightId};
  const [{id}]=extractF6HistoricalIntervals(receipt,scope);
  const c={id,confirmed:true,conditions:{phase:'CRUISE',regime:'RCP',antiIce:'off',profile:'SELECTED_NOMINAL_CRUISE_1600_RPM',
    homogeneousProfile:true,elapsedSeconds:1800,distanceNm:100,zeroFuelWeightLb:10600,startPressureAltitudeFt:26000,
    endPressureAltitudeFt:26000,meanIsaDeviationC:0,meanAlongTrackWindKt:0},
    uncertainty:{fromFuelLb:2,toFuelLb:3,elapsedSeconds:1},
    cruiseReplay:{confirmed:true,rpm:1600,iceAccumulation:false,representativeConstantConditions:true,nominalPowerConfirmed:true,
      pressureAltitudeFt:26000,uncertainty:{zeroFuelWeightLb:10,pressureAltitudeFt:20,isaDeviationC:0.5}}};
  return {receipt,scope,c};
}
test('actual conditions and time rather than planning, with correlated start-fuel perturbation',()=>{
  const {receipt,scope,c}=fixture();
  const [s]=replay(receipt,scope,[c]);
  assert.equal(s.reference.status,'AVAILABLE',JSON.stringify(s.reference));
  assert.equal(s.reference.regime,'RCP');
  assert.equal(s.reference.referenceBurnLb,integrate({...nominal,regime:'RCP'}).referenceBurnLb);
  assert.equal(s.reference.residualLb,250-s.reference.referenceBurnLb);
  assert.equal(s.reference.sensitivityStatus,'COMPLETE_LOCAL_PERTURBATIONS');
  const p=s.reference.sensitivities.find(x=>x.field==='startFuelLb'&&x.change===2);
  assert.equal(p.residualLb,252-p.referenceBurnLb);
  const q=s.reference.sensitivities.find(x=>x.field==='endFuelLb'&&x.change===3);
  assert.equal(q.residualChangeLb,-3);
  assert.equal(s.calibrationEligible,false);
  const [on]=replay(receipt,scope,[{...c,conditions:{...c.conditions,antiIce:'on'}}]);
  assert.equal(on.reference.factorPolicy,'ANTI_ICE_OBSERVATIONAL_ONLY');
  assert.equal(on.calibrationEligible,false);
});
test('explicit stable nominal evidence required; missing bounds and incompatible domain do not qualify',()=>{
  const {receipt,scope,c}=fixture();
  for(const e of [undefined,{...c.cruiseReplay,rpm:1500},{...c.cruiseReplay,iceAccumulation:true},
    {...c.cruiseReplay,representativeConstantConditions:false},{...c.cruiseReplay,pressureAltitudeFt:28000}]){
    const [s]=replay(receipt,scope,[{...c,cruiseReplay:e}]);
    assert.equal(s.reference.status,'UNAVAILABLE');
  }
  const [missing]=replay(receipt,scope,[{...c,cruiseReplay:{...c.cruiseReplay,uncertainty:{}}}]);
  assert.equal(missing.reference.status,'AVAILABLE');
  assert.equal(missing.reference.sensitivityStatus,'INCOMPLETE_OR_OUTSIDE_DOMAIN');
  assert.equal(missing.calibrationEligible,false);
  const [bad]=replay(receipt,scope,[{...c,conditions:{...c.conditions,phase:'STEP_CLIMB',regime:'NOT_APPLICABLE'}}]);
  assert.equal(bad.reference.status,'UNAVAILABLE');
});
