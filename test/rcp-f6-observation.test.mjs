import test from 'node:test';
import assert from 'node:assert/strict';
import {calculateRcpObservation,classifyRcpObservation,classifyCruiseSample,actualModeError} from '../data-card/perf-model.js';
test('RCP measured interval is independent from MNOP calibration',()=>{
 const input={regime:'RCP',regimeEvidence:'MANUAL_STABLE_INTERVAL',stable:true,rpm:1600,
 start:'23:45',end:'00:15',startFuel:2200,endFuel:1800,zfw:11500,level:220,isa:0,torque:80,antiIce:'off',factor:2,factorRevision:8};
 const s=calculateRcpObservation(input,'TEST_ONLY');
 assert.equal(s.minutes,30);assert.equal(s.actual,400);assert.equal(classifyRcpObservation(s),true);
 assert.equal(classifyCruiseSample(s),'UNCLASSIFIED');assert.equal(Object.hasOwn(s,'factor'),false);
 assert.equal(actualModeError('RCP',true,false),'RCP NOT QUALIFIED');
 assert.equal(actualModeError('RCP',true,true),null);
 assert.throws(()=>calculateRcpObservation({...input,stable:false},'TEST_ONLY'));
 assert.throws(()=>calculateRcpObservation({...input,endFuel:2300},'TEST_ONLY'));
});
