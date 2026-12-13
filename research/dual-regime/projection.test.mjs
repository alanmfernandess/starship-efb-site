import test from 'node:test';
import assert from 'node:assert/strict';
import {calibrationInput} from '../../supabase/functions/simbrief-uplink/rcp-calibration-input.mjs';
import {projectRcpSidecar} from '../../supabase/functions/simbrief-uplink/rcp-entry.mjs';
import {calibratedRcp} from '../../data-card/rcp-calibrated-projection.js';
import {readFileSync} from 'node:fs';
const raw=()=>({aircraft:{icaocode:'STAR',reg:'PS-MBB'},params:{units:'LBS',pilot:'PRIVATE'},weights:{est_zfw:10600,est_tow:13600,max_tow:14900,max_ldw:14500},fuel:{plan_takeoff:3000,plan_ramp:3100,taxi:100,plan_landing:1300,enroute_burn:1700,min_takeoff:2300,extra_optional:700,max_tanks:3752},times:{est_time_enroute:7200},navlog:{fix:[{ident:'TOC',type:'ltlg',altitude_feet:29000,fuel_plan_onboard:2700},{ident:'TOD',type:'ltlg',altitude_feet:29000,fuel_plan_onboard:1500,distance:500,stage:'CRZ',oat_isa_dev:0,track_true:90,wind_dir:90,wind_spd:0,time_leg:5400,latitude:123,longitude:456}]}});
test('calibration input is minimal and nominal unchanged',()=>{
 const input=calibrationInput(raw());const json=JSON.stringify(input);
 for(const field of ['PS-MBB','PRIVATE','latitude','longitude','navlog'])assert.ok(!json.includes(field));
 const side=projectRcpSidecar(raw());
 assert.deepEqual(calibratedRcp(side,0,'off'),side.off);
 assert.deepEqual(calibratedRcp(side,3,'on'),side.on);
 const up=calibratedRcp(side,3,'off'),down=calibratedRcp(side,-3,'off');
 assert.equal(up.status,'PROTOTYPE_ONLY');assert.equal(down.status,'PROTOTYPE_ONLY');
 assert.ok(up.arrivalFuelLb<side.off.arrivalFuelLb&&down.arrivalFuelLb>side.off.arrivalFuelLb);
 assert.equal(up.appliedFactor,3);
 assert.notEqual(up.cruiseBurnLb,side.off.cruiseBurnLb*1.03); // variable mass reintegration
 assert.equal(calibratedRcp({...side,calibrationInput:null},3,'off').status,'UNAVAILABLE');
 assert.equal(calibratedRcp({...side,off:{...side.off,arrivalFuelLb:side.off.arrivalFuelLb+1}},3,'off').reason,'RCP CALIBRATION BASIS MISMATCH');
 assert.equal(calibratedRcp(side,6,'off').reason,'INVALID_RCP_FACTOR');
});
test('browser mission integrator identical to canonical server version',()=>{
 const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
 assert.equal(read('../../data-card/rcp-calibration-mission.js'),read('../../supabase/functions/simbrief-uplink/rcp-mission.mjs'));
});
