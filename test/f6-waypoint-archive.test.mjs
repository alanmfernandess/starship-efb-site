import test from 'node:test';
import assert from 'node:assert/strict';
import {createF6WaypointSession,restoreF6WaypointSession} from '../data-card/f6-waypoint-session.js';
import {importF6Routes} from '../supabase/functions/simbrief-uplink/f6-navlog.mjs';
import {DIVERSION_PROFILE} from '../data-card/f6-diversion-connector.js';
const f=(ident,type,stage,altitude_feet,distance,time_leg)=>({ident,type,stage,altitude_feet,distance,time_leg,oat_isa_dev:18,track_true:90,wind_dir:90,wind_spd:0,fuel_leg:999999});
const raw={origin:{icao_code:'SBGL'},destination:{icao_code:'SBGR',elevation:2461},alternate:{icao_code:'SBKP',elevation:2170},
  navlog:{fix:[f('DUP','wpt','CRZ',26000,0,0),f('DUP','wpt','CRZ',26000,20,200),f('SBGR','apt','DSC',5000,60,500)]},
  alternate_navlog:{fix:[f('REORI','wpt','CLB',5100,6,111),f('NEXT','wpt','CLB',7900,4,81),f('SBKP','apt','DSC',5000,50,400)]}};
const data={origin:'SBGL',destination:'SBGR',registration:'N123TEST',generatedAt:1800000000,zeroFuelWeightLb:11878,f6Routes:importF6Routes(raw),secret:'DO_NOT_ARCHIVE'};
const confirmation={confirmed:true,profile:DIVERSION_PROFILE,distanceNm:6,timeSeconds:111};
const run=(regime='MNOP',input=data)=>createF6WaypointSession(input,{regime,antiIce:'off',routeOptions:{MAIN:{initialFuelLb:1000}}});
const copy=x=>JSON.parse(JSON.stringify(x));
test('unlocked draft and preview do not create a persisted record; duplicate fixes and corrections round trip',()=>{
  for(const regime of ['MNOP','RCP']){
    const s=run(regime);
    assert.throws(()=>s.exportArchive(),/BASIS NOT LOCKED/);
    s.setActual('MAIN',0,999.125);s.setActual('MAIN',1,900.25);s.setActual('MAIN',1,875.125);s.setActual('MAIN',2,800);
    s.setActual('MAIN',1,null);
    const before=s.exportArchive();
    assert.equal(before.events.length,5);
    assert.equal(before.routes.MAIN.rows[0].ident,before.routes.MAIN.rows[1].ident);
    assert.equal(before.routes.MAIN.actuals[0][1],999.125);
    assert.ok(!JSON.stringify(before).includes('DO_NOT_ARCHIVE'));
    assert.ok(!JSON.stringify(before).includes('pfobLb'));
    assert.ok(!JSON.stringify(before).includes('fuel_leg'));
    const r=restoreF6WaypointSession(copy(before),{currentData:data});
    for(const kind of ['MAIN','ALTERNATE'])assert.deepEqual(r.snapshot(kind),s.snapshot(kind));
    r.setActual('MAIN',2,790);
    assert.deepEqual(r.snapshot('MAIN').rows.map(x=>x.efobLb),s.snapshot('MAIN').rows.map(x=>x.efobLb));
    assert.equal(s.snapshot('MAIN').rows[2].afobLb,800);
    const mutable=s.exportArchive();mutable.routes.MAIN.rows[0].efobLb=0;
    assert.deepEqual(s.exportArchive(),before);
  }
});
test('late diversion, cleared measurements and precedence are preserved across JSON round trip',()=>{
  const s=run();s.setActual('MAIN',2,900);
  const before=s.exportArchive();
  s.previewDiversion(confirmation);
  assert.deepEqual(s.exportArchive(),before);
  s.activateDiversion(confirmation);s.setActual('ALTERNATE',0,850);s.setActual('MAIN',2,800);
  const r=restoreF6WaypointSession(copy(s.exportArchive()));
  assert.deepEqual(r.snapshot('ALTERNATE'),s.snapshot('ALTERNATE'));
  assert.deepEqual(r.snapshot('MAIN'),s.snapshot('MAIN'));
  assert.ok(r.snapshot('ALTERNATE').rows.every(x=>x.efobLb===null));
  r.setActual('ALTERNATE',0,null);s.setActual('ALTERNATE',0,null);
  assert.deepEqual(r.snapshot('ALTERNATE'),s.snapshot('ALTERNATE'));
  const t=run();t.setActual('MAIN',2,900);t.setActual('MAIN',2,null);
  assert.ok(restoreF6WaypointSession(copy(t.exportArchive())).snapshot('MAIN').rows.every(x=>x.afobLb===null));
});
test('reject conflicting OFP, corrupt baselines, inconsistent journal, and unsupported schema',()=>{
  const s=run();s.setActual('MAIN',0,900);s.setActual('MAIN',2,800);
  const a=s.exportArchive();
  assert.throws(()=>restoreF6WaypointSession(a,{currentData:{...data,zeroFuelWeightLb:11879}}),/OFP INPUT CONFLICT/);
  const altered=copy(a);altered.routes.MAIN.rows[0].efobLb=1001;
  assert.throws(()=>restoreF6WaypointSession(altered),/BASIS MISMATCH/);
  const mismatch=copy(a);mismatch.events[0].fuelLb=999;
  assert.throws(()=>restoreF6WaypointSession(mismatch),/INVALID WAYPOINT ARCHIVE/);
  const schema=copy(a);schema.schema='F6_WAYPOINT_ARCHIVE_V999';
  assert.throws(()=>restoreF6WaypointSession(schema),/INVALID WAYPOINT ARCHIVE/);
});
test('older model keeps authoritative EFOB and AFOB but cannot project or edit',()=>{
  const s=run();s.setActual('MAIN',0,900);s.setActual('MAIN',2,800);
  const a=s.exportArchive();a.model='OLDER_MODEL';
  const r=restoreF6WaypointSession(a);
  assert.equal(r.readOnly,true);
  assert.deepEqual(r.snapshot('MAIN').rows.map(x=>x.efobLb),s.snapshot('MAIN').rows.map(x=>x.efobLb));
  assert.deepEqual(r.snapshot('MAIN').rows.map(x=>x.afobLb),s.snapshot('MAIN').rows.map(x=>x.afobLb));
  assert.ok(r.snapshot('MAIN').rows.every(x=>x.pfobLb===null));
  assert.throws(()=>r.setActual('MAIN',0,800),/MODEL VERSION UNAVAILABLE/);
  assert.throws(()=>r.activateDiversion(confirmation),/MODEL VERSION UNAVAILABLE/);
  assert.deepEqual(r.exportArchive(),a);
});
test('session owns normalized OFP; external mutation cannot change the archive',()=>{
  const input=copy(data),s=run('MNOP',input);
  input.zeroFuelWeightLb=999999;input.f6Routes.main.points[0].ident='POISON';
  s.setActual('MAIN',0,900);
  assert.equal(s.exportArchive().input.zeroFuelWeightLb,11878);
  assert.equal(s.exportArchive().routes.MAIN.rows[0].ident,'DUP');
});
