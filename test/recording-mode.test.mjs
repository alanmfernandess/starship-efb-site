import test from 'node:test';
import assert from 'node:assert/strict';
import {createRecordingMode} from '../data-card/recording-mode.js';
import {aircraftSummary} from '../data-card/aircraft-log.js';
test('independent switches, first OFP carries choice, later flight resets, same OFP preserves',()=>{
 const r=createRecordingMode();assert.deepEqual(r.state(),{f5:false,f6:false});
 assert.throws(()=>r.payload('phase-set',{}));assert.throws(()=>r.payload('save',{}));
 r.set('f5',true);assert.equal(r.canLog(),true);assert.equal(r.canSample(),false);
 assert.deepEqual(r.payload('phase-set',{stage:'off'}),{stage:'off',recordingF5:true,recordingF6:false});
 assert.throws(()=>r.payload('save',{}));r.flight('a');assert.equal(r.canLog(),true);
 r.set('f5',false);r.set('f6',true);assert.equal(r.canPoints(),true);assert.equal(r.canLog(),false);
 assert.equal(r.payload('save',{}).recordingF6,true);r.flight('a');assert.equal(r.canSample(),true);
 r.set('f5',true);assert.deepEqual(r.state(),{f5:true,f6:true});r.flight('b');assert.deepEqual(r.state(),{f5:false,f6:false});
 assert.deepEqual(r.payload('read',{tail:'PS-MBB'}),{tail:'PS-MBB'});
});
test('F5 totals exclude flights without F5 eligibility at both endpoints; legacy retained',()=>{
 const points={off:{utc:'23:00',fuel:2500},on:{utc:'00:30',fuel:1500}};
 const flights=[{flight:'1/SBGL/SBGR/PS-MBB',points},{flight:'2/SBGL/SBGR/PS-MBB',points,f5Off:false,f5On:false},{flight:'3/SBGL/SBGR/PS-MBB',points,f5Off:true,f5On:false},{flight:'4/SBGL/SBGR/PS-MBB',points,f5Off:true,f5On:true}];
 const a=aircraftSummary('PS-MBB',flights,[]);assert.equal(a.completed,2);assert.equal(a.minutes,180);assert.equal(a.fuel,2000);
});
