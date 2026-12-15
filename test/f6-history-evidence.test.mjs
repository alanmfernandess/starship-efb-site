import test from 'node:test';
import assert from 'node:assert/strict';
import {buildF6Evidence,evidenceSpec,phaseOptions} from '../data-card/f6-history-evidence.js';
const base={regime:'MNOP',antiIce:'off',attested:true,fields:{elapsedSeconds:500,distanceNm:20,zeroFuelWeightLb:11878,startPressureAltitudeFt:26000,endPressureAltitudeFt:12000,meanIsaDeviationC:18,meanAlongTrackWindKt:0},bounds:{fromFuelLb:5,toFuelLb:5,elapsedSeconds:1},extra:{fromOatC:10,toOatC:-20,phaseStartFuelLb:1000},extraBounds:{zeroFuelWeightLb:10,pressureAltitudeFt:50,isaDeviationC:1,startPressureAltitudeFt:50,endPressureAltitudeFt:50,fromOatC:1,toOatC:1,phaseStartFuelLb:5}};
test('actual evidence requires explicit condition, finite observed inputs and nonnegative bounds',()=>{
 const p={...base,phase:'DESCENT'};
 assert.throws(()=>buildF6Evidence({...p,attested:false}),/CONFIRM/);
 assert.throws(()=>buildF6Evidence({...p,antiIce:'on'}),/DOMAIN/);
 assert.throws(()=>buildF6Evidence({...p,fields:{...base.fields,elapsedSeconds:NaN}}),/ENTER VALID/);
 assert.throws(()=>buildF6Evidence({...p,bounds:{...base.bounds,fromFuelLb:-1}}),/ENTER VALID/);
 const v=buildF6Evidence(p);assert.equal(v.conditions.regime,'NOT_APPLICABLE');assert.equal(v.phaseReplay.version,'F6_PHASE_EVIDENCE_V1');assert.equal(v.phaseReplay.uncertainty.endPressureAltitudeFt,50);
});
test('each supported phase produces only its appropriate evidence contract',()=>{
 for(const [phase] of phaseOptions){
  const l=evidenceSpec(phase);
  const v=buildF6Evidence({...base,phase,fields:{...base.fields,...(l.climb?{startPressureAltitudeFt:5000,endPressureAltitudeFt:26000}: {})}});
  assert.equal(v.conditions.phase,phase);
  assert.equal(Boolean(v.cruiseReplay),phase==='CRUISE');
  assert.equal(Boolean(v.phaseReplay),phase!=='CRUISE');
  if(l.level)assert.equal(v.conditions.startPressureAltitudeFt,v.conditions.endPressureAltitudeFt);
 }
});
