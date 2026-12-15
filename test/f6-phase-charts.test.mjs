import test from 'node:test';
import assert from 'node:assert/strict';
import {descentChart,readPartialClimbChart,createDescentLegProjector} from '../data-card/f6-phase-charts.js';
import {balkedLandingReference} from '../data-card/f6-balked-reference.js';
import {createFuelBaseline,forecastFuel} from '../data-card/f6-fuel-tracking.js';
const close=(actual,expected,tol)=>assert.ok(Math.abs(actual-expected)<=tol,`${actual} not within ${tol} of ${expected}`);
const d=(a,b)=>descentChart({fromAltitudeFt:a,toAltitudeFt:b,profile:'VMO_MINUS_25_CLEAN'});
const climb={fromAltitudeFt:5003,toAltitudeFt:26000,fromOatC:28,toOatC:-20,initialClimbWeightLb:13000};
test('digitized descent reproduces printed reference within scan reading tolerances',()=>{
  const r=d(26000,4502);
  assert.equal(r.status,'AVAILABLE');close(r.timeMinutes,11,1);close(r.burnLb,125,5);close(r.distanceNm,50,2);
});
test('descent is additive across a split, including 5000 ft change of slope',()=>{
  const a=d(26000,4502),b=d(26000,12000),c=d(12000,4502);
  for(const k of ['timeMinutes','burnLb','distanceNm'])close(a[k],b[k]+c[k],1e-9);
});
test('descent refuses extrapolation and unconfirmed profiles',()=>{
  for(const [a,b] of [[41000,5000],[5000,-1],[5000,5000],[5000,10000],[NaN,0]])assert.equal(d(a,b).burnLb,null);
  assert.equal(descentChart({fromAltitudeFt:26000,toAltitudeFt:4502}).burnLb,null);
});
test('descent adapter connects to F6 EFOB and AFOB re-anchoring without touching other phases',()=>{
  const points=[{sequence:0,ident:'TOD',altitudeFt:26000,stage:'CRZ'},{sequence:1,ident:'FIX',altitudeFt:12000,stage:'DSC'},{sequence:2,ident:'END',altitudeFt:4502,stage:'DSC'},{sequence:3,ident:'APP',altitudeFt:3000,stage:'APP'}];
  const projectLeg=createDescentLegProjector({profileForLeg:()=> 'VMO_MINUS_25_CLEAN'});
  for(const regime of ['MNOP','RCP']){
    const b=createFuelBaseline(points,{routeId:'fixture',regime,modelVersion:'test',initialFuelLb:1000,projectLeg});
    close(b.rows[2].efobLb,1000-d(26000,4502).burnLb,1e-9);
    assert.equal(b.rows[3].efobLb,null);
    const r=forecastFuel(b,new Map([[1,850]]),projectLeg);
    close(r[2].pfobLb,850-d(12000,4502).burnLb,1e-9);assert.equal(r[3].pfobLb,null);
  }
});
test('partial climb reproduces printed example as a consistency check, not full validation',()=>{
  const r=readPartialClimbChart(climb);
  assert.equal(r.status,'PARTIAL_RESEARCH_ONLY');close(r.timeMinutes,13,1);close(r.burnLb,223,6);close(r.distanceNm,41,2);
  assert.equal(r.startTaxiTakeoffAllowanceLb,110);
});
test('partial climb prohibits unstaged weights and temperatures/altitudes beyond read traces',()=>{
  for(const patch of [{initialClimbWeightLb:12000},{toAltitudeFt:28000},{toOatC:-30},{antiIce:'on'}])assert.equal(readPartialClimbChart({...climb,...patch}).burnLb,null);
  const manual=readPartialClimbChart({...climb,fromOatC:18,toOatC:-30,antiIce:'on'});
  assert.deepEqual(manual,readPartialClimbChart(climb));
});
test('balked landing reuses F3 chart and never fabricates fuel',()=>{
  const r=balkedLandingReference({oatC:32,gearExtensionAltitudeFt:5500,weightLb:12155});
  assert.equal(r.status,'PERFORMANCE_ONLY');close(r.rateFpm,2339,80);close(r.gradientPct,17.4,1.5);close(r.vrefKt,112,1);
  assert.equal(r.burnLb,null);
  const on=balkedLandingReference({oatC:32,gearExtensionAltitudeFt:5500,weightLb:12155,antiIce:'on'});
  const ice=balkedLandingReference({oatC:32,gearExtensionAltitudeFt:5500,weightLb:12155,antiIce:'on',normalIce:true});
  close(r.rateFpm-on.rateFpm,100,1e-8);close(r.rateFpm-ice.rateFpm,500,1e-8);assert.equal(ice.gradientPct,null);
  assert.equal(balkedLandingReference({oatC:32,gearExtensionAltitudeFt:11000,weightLb:12155}).status,'UNAVAILABLE');
});
