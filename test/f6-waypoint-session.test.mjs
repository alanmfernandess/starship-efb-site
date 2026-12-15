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

test('automatic planned takeoff anchor only at coincident origin; never an actual or alternate seed',()=>{
  const source={...raw,params:{units:'kgs'},weights:{est_tow:13000*0.45359237},
    fuel:{plan_takeoff:2400*0.45359237,plan_landing:999999,enroute_burn:999999},
    navlog:{fix:[{...f('KSEA','apt','CLB',0,0),time_leg:0},f('TOC','ltlg','CLB')]}};
  const session=raw=>createF6WaypointSession({...data,f6Routes:importF6Routes(raw)},{regime:'MNOP',antiIce:'off'});
  const a=session(source),before=a.snapshot('MAIN');
  assert.equal(before.anchor.source,'OFP_DECLARED_TAKEOFF');
  assert.ok(Math.abs(before.rows[0].efobLb-2400)<1e-9);
  assert.equal(before.rows[0].afobLb,null);
  assert.equal(before.rows[1].efobLb,null);
  assert.equal(before.rows[1].reason,'CLIMB_PROFILE_UNCONFIRMED');
  assert.equal(a.snapshot('ALTERNATE').anchor.initialFuelLb,null);
  a.setActual('MAIN',0,2300);
  assert.equal(a.snapshot('MAIN').rows[0].efobLb,before.rows[0].efobLb);
  assert.equal(a.snapshot('MAIN').rows[0].pfobLb,2300);
  const manual=createF6WaypointSession({...data,f6Routes:importF6Routes(source)},options);
  assert.equal(manual.snapshot('MAIN').anchor.source,'MANUAL_PLANNED_AT_FIX');
  for(const patch of [{ident:'VURUK'},{type:'wpt'},{stage:'CRZ'},{distance:1},{time_leg:1},{distance:undefined}]){
    const bad=session({...source,navlog:{fix:[{...source.navlog.fix[0],...patch},source.navlog.fix[1]]}});
    assert.ok(['TAKEOFF_POINT_UNCONFIRMED','EXPERIMENTAL_INITIAL_CLIMB_OUTSIDE_SCOPE'].includes(bad.snapshot('MAIN').anchor.reason));
    assert.ok(bad.snapshot('MAIN').rows.every(x=>x.efobLb===null&&x.afobLb===null));
  }
  const inconsistent=session({...source,weights:{est_tow:14000*0.45359237}});
  assert.equal(inconsistent.snapshot('MAIN').anchor.reason,'TAKEOFF_MASS_MISMATCH');
  for(const fuel of [{plan_takeoff:null},{plan_takeoff:-1},{fuel_plan_onboard:2400},{plan_takeoff:'invalid'}]){
    assert.equal(session({...source,fuel}).snapshot('MAIN').anchor.reason,'INITIAL_FUEL_UNAVAILABLE');
  }
  const poison=source.navlog.fix.map(x=>({...x,fuel_plan_onboard:999999,fuel_leg:999999,fuel_flow:999999}));
  assert.deepEqual(session({...source,navlog:{fix:poison}}).snapshot('MAIN'),before);
});

test('provisional first fix uses time-based model automatically, with provenance, never as actual',()=>{
  const source={...raw,origin:{icao_code:'KSEA',elevation:433},params:{units:'LBS'},weights:{est_tow:13000},
    fuel:{plan_takeoff:2400},navlog:{fix:[{...f('VURUK','wpt','CLB',6600,11),time_leg:236},
      {...f('FIX2','wpt','CLB',9000,5),time_leg:100}]}};
  const run=(raw,antiIce='off')=>createF6WaypointSession({...data,f6Routes:importF6Routes(raw)},{regime:'MNOP',antiIce});
  const s=run(source),before=s.snapshot('MAIN'),burn=236*519/3600*100/38;
  assert.equal(before.anchor.source,'EXPERIMENTAL_INITIAL_CLIMB');assert.equal(before.anchor.experimental,true);
  assert.ok(Math.abs(before.anchor.initialBurnLb-burn)<1e-9);
  assert.ok(Math.abs(before.rows[0].efobLb-(2400-burn))<1e-9);
  assert.equal(before.rows[0].experimentalEfob,true);assert.equal(before.rows[0].afobLb,null);
  assert.ok(before.rows[1].efobLb<before.rows[0].efobLb);
  assert.equal(before.rows[1].experimentalEfob,true);assert.equal(before.rows[1].experimentalPlanLeg,true);
  assert.ok(before.rows[1].plannedBasis);
  s.setActual('MAIN',0,2300);
  assert.equal(s.snapshot('MAIN').rows[0].efobLb,before.rows[0].efobLb);
  assert.equal(s.snapshot('MAIN').rows[0].pfobLb,2300);
  assert.equal(s.snapshot('MAIN').rows[0].experimentalPfob,false);
  assert.equal(s.snapshot('MAIN').rows[1].experimentalPfob,true);
  assert.equal(s.snapshot('ALTERNATE').anchor.initialFuelLb,null);
  for(const patch of [{time_leg:null},{time_leg:0},{time_leg:300},{distance:0},{altitude_feet:11000},{stage:'CRZ'},{type:'apt'}]){
    const b=run({...source,navlog:{fix:[{...source.navlog.fix[0],...patch},source.navlog.fix[1]]}});
    assert.equal(b.snapshot('MAIN').rows[0].efobLb,null);
  }
  assert.equal(run(source,'on').snapshot('MAIN').rows[0].efobLb,null);
  assert.equal(run({...source,origin:{icao_code:'KSEA',elevation:5000}}).snapshot('MAIN').rows[0].efobLb,null);
  assert.equal(run({...source,origin:{icao_code:'KSEA'}}).snapshot('MAIN').rows[0].efobLb,null);
  assert.equal(run({...source,weights:{est_tow:13100}}).snapshot('MAIN').anchor.reason,'TAKEOFF_MASS_MISMATCH');
  const poison=source.navlog.fix.map(x=>({...x,fuel_leg:999999,fuel_plan_onboard:999999}));
  assert.deepEqual(run({...source,navlog:{fix:poison}}).snapshot('MAIN'),before);
});
