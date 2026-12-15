import test from 'node:test';
import assert from 'node:assert/strict';
import {experimentalTouchdown,TOUCHDOWN_BASIS} from '../data-card/f6-terminal-approach.js';

const last={ident:'SBGR',type:'apt',stage:'DSC',altitudeFt:5000,isaDeviationC:18};
const input={last,destination:'SBGR',destinationElevationFt:2461,startFuelLb:800,zeroFuelWeightLb:11878,antiIce:'off'};
test('terminal research projection conserves fuel and uses explicit geometry and source',()=>{
  const x=experimentalTouchdown(input);
  assert.equal(x.status,'AVAILABLE',x.reason);
  assert.equal(x.basis,TOUCHDOWN_BASIS);
  assert.equal(x.configuredFuelValidated,false);
  assert.equal(x.verticalDropFt,2539);
  assert.ok(Math.abs(x.pathNm-2539/(6076.115485564304*Math.sin(Math.PI/60)))<1e-10);
  assert.ok(x.timeSeconds>180&&x.timeSeconds<300);
  assert.ok(x.burnLb>0&&x.burnLb<100);
  assert.ok(Math.abs(x.burnLb-x.proxyFlowLbH*x.timeSeconds/3600)<1e-9);
  assert.equal(x.touchdownFuelLb,input.startFuelLb-x.burnLb);
  assert.deepEqual(experimentalTouchdown({...input,last:{...last,fuel_leg:999999,fuel_plan_onboard:999999}}),x);
  const y=experimentalTouchdown({...input,startFuelLb:700});
  assert.equal(y.status,'AVAILABLE');
  assert.ok(y.touchdownFuelLb<x.touchdownFuelLb);
});
test('terminal screens reject endpoint, geometry, mass, fuel, ice and unsupported temperature',()=>{
  for(const patch of [
    {last:{...last,type:'wpt'}},{last:{...last,stage:'CRZ'}},{destination:'SBKP'},
    {destinationElevationFt:null},{destinationElevationFt:5000},{destinationElevationFt:3600},
    {last:{...last,altitudeFt:11000}},{last:{...last,isaDeviationC:999}},
    {startFuelLb:null},{startFuelLb:0},{startFuelLb:20},{startFuelLb:2000},
    {zeroFuelWeightLb:10000},{antiIce:'on'}
  ]){
    const x=experimentalTouchdown({...input,...patch});
    assert.equal(x.status,'UNAVAILABLE',JSON.stringify(patch));
    assert.equal(x.touchdownFuelLb,null);
  }
});
