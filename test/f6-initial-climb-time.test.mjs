import test from 'node:test';
import assert from 'node:assert/strict';
import {experimentalClimbBurn,experimentalFirstFixFuel,MAX_CLIMB_RULER_SECONDS} from '../research/f6/initial-climb-time.mjs';
import {CLIMB_CHART_PROFILE,climbCumulativeDirect} from '../data-card/f6-phase-charts.js';
const opts={profile:CLIMB_CHART_PROFILE,timeSource:'OFP_PLANNED_TIME',zeroOriginAssumed:true};
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,a+' != '+b);
test('time surrogate exactly reconstructs chart ruler nodes and refuses extrapolation',()=>{
  for(const [x,burn] of [[953,100],[1004,200],[1062,300],[1129,400],[1215,500],[1316,600],[1422,700]]){
    const r=experimentalClimbBurn({...opts,toSeconds:(x-915)*3600/519});
    assert.equal(r.status,'RESEARCH_ONLY');close(r.burnLb,burn);
  }
  for(const toSeconds of [null,0,-1,Infinity,MAX_CLIMB_RULER_SECONDS+1])
    assert.equal(experimentalClimbBurn({...opts,toSeconds}).burnLb,null);
});
test('matches readable cumulative chart values at supported upper chart point, not independent validation',()=>{
  const p=climbCumulativeDirect({altitudeFt:26000,oatC:-20,initialClimbWeightLb:13000,antiIce:'off',profile:CLIMB_CHART_PROFILE});
  assert.equal(p.status,'AVAILABLE');
  const r=experimentalClimbBurn({...opts,toSeconds:p.timeMinutes*60});
  close(r.burnLb,p.burnLb);
});
test('owner first fix time 236 s yields independent experimental burn with declared takeoff fuel only',()=>{
  const r=experimentalFirstFixFuel({...opts,takeoffFuelLb:797/0.45359237,toSeconds:236});
  assert.equal(r.status,'RESEARCH_ONLY');
  close(r.burnLb,236*519/3600*100/38);
  close(r.estimatedFirstFixFuelLb,797/0.45359237-r.burnLb);
  const poison=experimentalFirstFixFuel({...opts,takeoffFuelLb:797/0.45359237,toSeconds:236,fuel_plan_onboard:999999,fuel_leg:999999});
  assert.deepEqual(poison,r);
});
test('monotonic cumulative fuel, subdivision invariant and explicit assumptions',()=>{
  const whole=experimentalClimbBurn({...opts,toSeconds:500});
  const first=experimentalClimbBurn({...opts,toSeconds:236});
  const last=experimentalClimbBurn({...opts,fromSeconds:236,toSeconds:500});
  close(whole.burnLb,first.burnLb+last.burnLb);
  assert.ok(first.burnLb>0&&last.burnLb>0);
  for(const patch of [{profile:null},{zeroOriginAssumed:false},{timeSource:'OFP_FUEL'},{fromSeconds:236}]){
    assert.equal(experimentalClimbBurn({...opts,toSeconds:236,...patch}).burnLb,null);
  }
  assert.equal(experimentalFirstFixFuel({...opts,takeoffFuelLb:10,toSeconds:236}).reason,'FUEL_EXHAUSTED');
});
