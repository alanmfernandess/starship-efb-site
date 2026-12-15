import test from 'node:test';
import assert from 'node:assert/strict';
import {climbCumulativeDirect,climbChart,createClimbLegProjector,CLIMB_CHART_PROFILE,CLIMB_START_TAXI_TAKEOFF_LB} from '../data-card/f6-phase-charts.js';
import {createFuelBaseline,forecastFuel} from '../data-card/f6-fuel-tracking.js';
const common={initialClimbWeightLb:13000,antiIce:'off',profile:CLIMB_CHART_PROFILE};
const read=(altitudeFt,oatC,p={})=>climbCumulativeDirect({...common,altitudeFt,oatC,...p});
const leg=(a,b,ta,tb,p={})=>climbChart({...common,fromAltitudeFt:a,toAltitudeFt:b,fromOatC:ta,toOatC:tb,...p});
const close=(a,b,t)=>assert.ok(Math.abs(a-b)<=t,`${a} not within ${t} of ${b}`);
test('direct upper endpoint agrees with printed cumulative readings without fitting',()=>{
  const r=read(26000,-20);assert.equal(r.status,'AVAILABLE');
  close(r.timeMinutes,15,1);close(r.burnLb,277,15);close(r.distanceNm,48,4);
  assert.equal(read(5003,28).reason,'CLIMB_WEIGHT_GUIDES_OCCLUDED');
});
test('chart origin is zero but occluded guides and missing low altitude traces are blocked',()=>{
  assert.equal(read(0,20).burnLb,0);assert.equal(read(2000,20).burnLb,null);
  assert.equal(read(4000,20).burnLb,null);assert.equal(CLIMB_START_TAXI_TAKEOFF_LB,110);
});
test('interpolation stays within common altitude and mass trace support',()=>{
  for(const p of [{initialClimbWeightLb:10999},{initialClimbWeightLb:14901},{antiIce:undefined},{profile:'UNKNOWN'}])assert.equal(read(26000,-20,p).burnLb,null);
  assert.equal(read(41001,-60).burnLb,null);assert.equal(read(40000,25).burnLb,null);
  assert.equal(read(25000,-20,{initialClimbWeightLb:12500}).status,'AVAILABLE');
});
test('anti-ice applies +10 C once',()=>{
  assert.deepEqual(read(26000,-30,{antiIce:'on'}),read(26000,-20));
  assert.equal(read(26000,55,{antiIce:'on'}).reason,'CLIMB_OAT_OUTSIDE_CHART');
});
test('one phase-start weight conserves fuel/time/distance across split climb',()=>{
  const a=leg(20000,24000,-5,-15),b=leg(24000,26000,-15,-20),c=leg(20000,26000,-5,-20);
  for(const r of [a,b,c])assert.equal(r.status,'AVAILABLE');
  for(const k of ['timeMinutes','burnLb','distanceNm'])close(a[k]+b[k],c[k],1e-9);
  assert.equal(leg(26000,20000,-20,-5).burnLb,null);
});
test('supported adjacent cells are nondecreasing in cumulative burn with mass and altitude',()=>{
  let checked=0;
  for(let h=4000;h<=41000;h+=500)for(let t=-85;t<=55;t+=5){let last=null;for(let m=11000;m<=14900;m+=100){const r=read(h,t,{initialClimbWeightLb:m});if(r.status==='AVAILABLE'&&last!==null){assert.ok(r.burnLb>=last-1e-7);checked++;}last=r.status==='AVAILABLE'?r.burnLb:null;}}
  for(let m=11000;m<=14900;m+=300)for(let t=-85;t<=55;t+=5){let last=null;for(let h=4000;h<=41000;h+=500){const r=read(h,t,{initialClimbWeightLb:m});if(r.status==='AVAILABLE'&&last!==null){assert.ok(r.burnLb>=last-1e-7);checked++;}last=r.status==='AVAILABLE'?r.burnLb:null;}}
  assert.ok(checked>1000);
});
test('F6 synthetic climb preserves baseline and re-anchors with explicit revised phase mass',()=>{
  const points=[{sequence:0,ident:'A',altitudeFt:20000,oatC:-5,stage:'CLB'},{sequence:1,ident:'B',altitudeFt:24000,oatC:-15,stage:'CLB'},{sequence:2,ident:'TOC',altitudeFt:26000,oatC:-20,stage:'CLB'},{sequence:3,ident:'C',altitudeFt:26000,oatC:-20,stage:'CRZ'}];
  const make=initialClimbWeightLb=>createClimbLegProjector({contextForLeg:({from,to})=>({...common,initialClimbWeightLb,fromOatC:from.oatC,toOatC:to.oatC})});
  for(const regime of ['MNOP','RCP']){
    const base=createFuelBaseline(points,{routeId:'fixture',regime,modelVersion:'climb-direct-v2',initialFuelLb:2000,projectLeg:make(13000)});
    close(base.rows[2].efobLb,2000-leg(20000,26000,-5,-20).burnLb,1e-9);assert.equal(base.rows[3].efobLb,null);
    const r=forecastFuel(base,new Map([[1,1800]]),make(12800));
    close(r[2].pfobLb,1800-leg(24000,26000,-15,-20,{initialClimbWeightLb:12800}).burnLb,1e-9);
    assert.equal(r[3].pfobLb,null);
  }
  assert.equal(createClimbLegProjector({contextForLeg:()=>null})({from:points[0],to:points[1]}).reason,'CLIMB_ANCHOR_UNAVAILABLE');
});
