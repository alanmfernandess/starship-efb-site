import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveChartInput, projectBetweenGuides } from '../data-card/src/chart-reading.js';
import { readTrace } from '../data-card/src/takeoff-segment.js';
import { evaluateOeiObstacle } from '../data-card/src/oei.js';
import { analyzeTakeoff } from '../data-card/calculator.js';
import { takeoffFieldPerformance } from '../data-card/src/takeoff-field.js';
import { landingWeightLimit } from '../data-card/src/landing.js';

test('AFM 5-5: lower bound only for temperature and altitude; no upper extrapolation', () => {
  for (const axis of ['temperature','altitude']) {
    assert.deepEqual(resolveChartInput(-10,{axis,minimum:0,maximum:20}),{appliedValue:0,usedLowerBound:true});
    assert.throws(()=>resolveChartInput(21,{axis,minimum:0,maximum:20}),RangeError);
  }
  assert.throws(()=>resolveChartInput(-1,{axis:'weight',minimum:0,maximum:20}),RangeError);
  assert.throws(()=>resolveChartInput(NaN,{axis:'temperature',minimum:0,maximum:20}),TypeError);
});
test('AFM 5-8: preserve 30/70 proportional distance; reject extrapolation and nonfinite coordinates', () => {
  assert.equal(projectBetweenGuides(30,{lower:0,upper:100},{lower:10,upper:60}),25);
  assert.throws(()=>projectBetweenGuides(101,{lower:0,upper:100},{lower:10,upper:60}),RangeError);
  const points=[[0,10],[20,30]];
  assert.equal(readTrace(points,10),20);
  for(const x of [NaN,Infinity,-Infinity,-1,21]) assert.equal(readTrace(points,x),null);
});
test('AFM 5-5: actual takeoff and landing lower pressure altitude use sea-level data',()=>{
  for(const flaps of ['extended','retracted']) {
    const a=takeoffFieldPerformance(15,0,13000,flaps);
    assert.ok(a);
    assert.deepEqual(takeoffFieldPerformance(15,-1000,13000,flaps),a);
  }
  const a=landingWeightLimit({oatC:15,gearAltitudeFt:0,antiIce:'off'});
  assert.ok(Number.isFinite(a));
  assert.equal(landingWeightLimit({oatC:15,gearAltitudeFt:-1000,antiIce:'off'}),a);
});
const obs={height:1465,distance:30000,tofl:4000,runwayGradient:0,flaps:'extended',segments:{first:2,second:5,third:.5,final:8}};
test('AFM 5-9–10: corrected total height, no uphill credit, final gradient units',()=>{
  const flat=evaluateOeiObstacle(obs);
  assert.equal(flat.segment,'final');
  assert.equal(flat.state,'meets');
  assert.deepEqual(evaluateOeiObstacle({...obs,runwayGradient:1}),flat);
  assert.equal(evaluateOeiObstacle({...obs,runwayGradient:-.01}).state,'outside');
  assert.equal(evaluateOeiObstacle({...obs,height:1466}).state,'outside');
  const reduced=evaluateOeiObstacle({...obs,height:1425,runwayGradient:-1});
  assert.deepEqual(reduced,flat);
  const ftPerNm=1852/.3048;
  const start400=(400-32.345)/303.857*ftPerNm;
  const expected=(1500-400)*.0165/((30000-4000-start400-.5*ftPerNm)/ftPerNm);
  assert.ok(Math.abs(flat.required-expected)<1e-10);
});
test('OEI invalid essential inputs never produce a positive result',()=>{
  assert.equal(evaluateOeiObstacle({...obs,runwayGradient:NaN}).state,'waiting');
  assert.equal(evaluateOeiObstacle({...obs,tofl:0}).state,'outside');
  assert.equal(evaluateOeiObstacle({...obs,flaps:'invalid'}).state,'outside');
  assert.equal(evaluateOeiObstacle({...obs,distance:4000}).state,'outside');
  assert.equal(evaluateOeiObstacle({...obs,distance:NaN}).state,'waiting');
});
test('F1: optional untouched obstacle preserved; started incomplete obstacle prevents CHECKS MET',()=>{
  const inputs={oat:15,altitude:0,weight:13000,flaps:'extended',antiIce:'off',antiSkid:'on',runwayGradient:0,windSpeed:0,windDirection:0,runwayHeading:0,tora:15000};
  let selected;
  for(const weight of [12000,12500,13000,13500])for(const oat of [0,10,15,20,25]) {
    const candidate={...inputs,weight,oat};
    if(analyzeTakeoff(candidate).dispatch==='PARTIAL')selected=candidate;
  }
  assert.ok(selected,'expected a supported non-limiting takeoff fixture');
  assert.equal(analyzeTakeoff(selected).oei.obstacle.state,'waiting');
  for(const patch of [{obstacleHeight:50},{obstacleDistance:8000},{obstacleStarted:true}]) {
    const result=analyzeTakeoff({...selected,...patch});
    assert.equal(result.oei.obstacle.state,'waiting');
    assert.equal(result.dispatch,'INCOMPLETE');
  }
  const result=analyzeTakeoff({...selected,tora:1,obstacleHeight:50});
  assert.equal(result.dispatch,'DOES NOT MEET');
});
