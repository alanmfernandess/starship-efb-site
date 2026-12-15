import test from 'node:test';
import assert from 'node:assert/strict';
import {createF6WaypointSession} from '../data-card/f6-waypoint-session.js';
import {importF6Routes,importF6Navlog} from '../supabase/functions/simbrief-uplink/f6-navlog.mjs';
const f=(ident,type='wpt',stage='CRZ',altitude_feet=26000,distance=20)=>({ident,type,stage,altitude_feet,distance,track_true:90,oat_isa_dev:0,wind_dir:90,wind_spd:0,time_leg:200});
const raw={origin:{icao_code:'KSEA'},destination:{icao_code:'KSFO'},alternate:{icao_code:'KLAX'},
  navlog:{fix:[f('DUP'),f('DUP'),f('TOD','ltlg'),f('KSFO','apt','DSC',5000)]},
  alternate_navlog:{fix:[f('TOC','ltlg'),f('TOD','ltlg'),f('KLAX','apt','DSC',5000)]}};
const data={origin:'KSEA',destination:'KSFO',registration:'N123TEST',generatedAt:1800000000,zeroFuelWeightLb:10600,
  f6Navlog:importF6Navlog(raw),f6Routes:importF6Routes(raw)};
const options={regime:'MNOP',antiIce:'off',routeOptions:{MAIN:{initialFuelLb:2400}}};
test('UI session locks planned basis and retains duplicate fixes, actuals and independent alternate',()=>{
  for(const regime of ['MNOP','RCP']){
    const s=createF6WaypointSession(data,{...options,regime});
    const before=s.snapshot('MAIN'),alt=s.snapshot('ALTERNATE');
    assert.deepEqual(before.rows.map(x=>x.ident),['DUP','DUP','TOD','KSFO']);
    assert.deepEqual(before.rows.map(x=>x.afobLb),[null,null,null,null]);
    assert.equal(before.rows[0].efobLb,2400);
    assert.ok(before.rows[2].efobLb<2400);
    assert.equal(before.lastFixPfobLb,null);
    const a=s.setActual('MAIN',1,2200);
    assert.equal(a.rows[1].afobLb,2200);assert.ok(a.rows[2].pfobLb<2200);
    assert.deepEqual(a.rows.map(x=>x.efobLb),before.rows.map(x=>x.efobLb));
    assert.deepEqual(s.snapshot('ALTERNATE'),alt);
    s.setActual('MAIN',2,2100);
    assert.throws(()=>s.setActual('MAIN',1,2000),/CHECK FOB POINT ORDER/);
    assert.equal(s.snapshot('MAIN').rows[1].afobLb,2200);
    assert.equal(s.snapshot('MAIN').rows[2].actualSegmentBurnLb,100);
    assert.equal(s.setActual('MAIN',2,null).rows[2].afobLb,null);
    assert.ok(s.setActual('ALTERNATE',0,1800).rows[1].pfobLb<1800);
    assert.equal(s.snapshot('MAIN').rows[0].afobLb,null);
  }
});
test('legacy uplink only offers main route; missing initial anchor never becomes estimated or actual fuel',()=>{
  const {f6Routes,...legacy}=data;
  const s=createF6WaypointSession(legacy,{regime:'MNOP',antiIce:'off'});
  assert.equal(s.snapshot('ALTERNATE').status,'UNAVAILABLE');
  assert.ok(s.snapshot('MAIN').rows.every(x=>x.efobLb===null&&x.afobLb===null));
  assert.ok(s.setActual('MAIN',0,2400).rows[1].pfobLb<2400);
  assert.equal(s.snapshot('MAIN').rows[1].efobLb,null);
  assert.throws(()=>s.setActual('MAIN',99,null),/INVALID FIX/);
  assert.throws(()=>s.setActual('ALTERNATE',0,1000),/ROUTE UNAVAILABLE/);
});
test('session input identity, profile validation and flight isolation',()=>{
  assert.throws(()=>createF6WaypointSession({...data,registration:null},options),/IMPORT VALID OFP/);
  assert.throws(()=>createF6WaypointSession(data,{...options,antiIce:null}),/CONFIRM REGIME/);
  assert.throws(()=>createF6WaypointSession(data,{...options,routeOptions:{MAIN:{initialFuelLb:-1}}}),/INVALID_INITIAL_FUEL/);
  assert.throws(()=>createF6WaypointSession(data,{...options,routeOptions:{MAIN:{climbSequences:[1]}}}),/INVALID LEG PROFILE/);
  const a=createF6WaypointSession(data,options),b=createF6WaypointSession({...data,generatedAt:data.generatedAt+1},options);
  a.setActual('MAIN',0,2400);
  assert.notEqual(a.flightId,b.flightId);assert.equal(b.snapshot('MAIN').rows[0].afobLb,null);
  const changed=a.snapshot('MAIN');changed.rows[0].afobLb=0;
  assert.equal(a.snapshot('MAIN').rows[0].afobLb,2400);
  const bad=createF6WaypointSession({...data,f6Routes:{...data.f6Routes,alternate:{...data.f6Routes.alternate,destination:'KDEN'}}},options);
  assert.equal(bad.snapshot('MAIN').status,'AVAILABLE');assert.equal(bad.snapshot('ALTERNATE').status,'UNAVAILABLE');
});
