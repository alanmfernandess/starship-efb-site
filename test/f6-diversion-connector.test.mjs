import test from 'node:test';
import assert from 'node:assert/strict';
import {projectF6DiversionConnector,DIVERSION_PROFILE} from '../data-card/f6-diversion-connector.js';
import {createF6WaypointSession} from '../data-card/f6-waypoint-session.js';
import {importF6Routes} from '../supabase/functions/simbrief-uplink/f6-navlog.mjs';
const from={ident:'SBGR',type:'apt',stage:'DSC',altitudeFt:5000,isaDeviationC:18};
const first={ident:'REORI',sequence:0,type:'wpt',stage:'CLB',altitudeFt:5100,isaDeviationC:18,distanceNm:999,timeLegSeconds:999};
const confirmation={confirmed:true,profile:DIVERSION_PROFILE,distanceNm:6,timeSeconds:111};
const input={confirmation,from,first,origin:'SBGR',fieldElevationFt:2461,startFuelLb:800,zeroFuelWeightLb:11878,antiIce:'off'};
test('explicit airborne connector conserves fuel, uses confirmed time not navlog first leg',()=>{
  const x=projectF6DiversionConnector(input);
  assert.equal(x.status,'AVAILABLE',x.reason);
  assert.ok(x.burnLb>0&&x.burnLb<100);
  assert.equal(x.firstFixFuelLb,800-x.burnLb);
  assert.ok(Math.abs(x.burnLb-x.proxyFlowLbH*111/3600)<1e-9);
  assert.equal(x.timeSeconds,111);
  assert.deepEqual(projectF6DiversionConnector({...input,first:{...first,timeLegSeconds:12,fuel_leg:999999}}),x);
});
test('connector fails closed without confirmed airborne shallow path or supported fuel/mass',()=>{
  for(const patch of [{confirmation:null},{confirmation:{...confirmation,confirmed:false}},
    {confirmation:{...confirmation,timeSeconds:0}},{confirmation:{...confirmation,distanceNm:20}},
    {first:{...first,altitudeFt:9000}},{from:{...from,altitudeFt:2461}},{origin:'SBKP'},
    {first:{...first,stage:'CRZ'}},{antiIce:'on'},{fieldElevationFt:null},{startFuelLb:null},
    {startFuelLb:1},{startFuelLb:3000},{zeroFuelWeightLb:10000}]){
    assert.equal(projectF6DiversionConnector({...input,...patch}).status,'UNAVAILABLE',JSON.stringify(patch));
  }
});
const f=(ident,type,stage,altitude_feet,distance,time_leg)=>({ident,type,stage,altitude_feet,distance,time_leg,oat_isa_dev:18,track_true:90,wind_dir:90,wind_spd:0});
const raw={origin:{icao_code:'SBGL'},destination:{icao_code:'SBGR',elevation:2461},alternate:{icao_code:'SBKP',elevation:2170},
  navlog:{fix:[f('SBGR','apt','DSC',5000,12,180)]},
  alternate_navlog:{fix:[f('REORI','wpt','CLB',5100,6,111),f('NEXT','wpt','CLB',7900,4,81),f('TOC','ltlg','CLB',24000,18,350),f('TOD','ltlg','CRZ',24000,20,250),f('SBKP','apt','DSC',5000,50,400)]}};
const data={origin:'SBGL',destination:'SBGR',registration:'N123TEST',generatedAt:1800000000,zeroFuelWeightLb:11878,f6Routes:importF6Routes(raw)};
test('diversion plan and forecast remain distinct; latest alternate AFOB takes precedence',()=>{
  for(const regime of ['MNOP','RCP']){
    const routeOptions={MAIN:{initialFuelLb:1000},ALTERNATE:{diversion:confirmation}};
    const s=createF6WaypointSession(data,{regime,antiIce:'off',routeOptions});
    const before=s.snapshot('ALTERNATE'),main=s.snapshot('MAIN');
    assert.equal(before.anchor.status,'AVAILABLE',before.anchor.reason);
    assert.equal(before.rows.length,5);
    assert.equal(before.rows[0].efobLb,1000-before.anchor.connector.burnLb);
    assert.ok(before.rows[0].experimentalEfob);
    assert.equal(before.rows[0].afobLb,null);
    assert.equal(before.rows[0].pfobLb,before.rows[0].efobLb);
    assert.equal(main.rows[0].efobLb,1000);
    s.setActual('MAIN',0,900);
    const after=s.snapshot('ALTERNATE');
    assert.equal(after.rows[0].efobLb,before.rows[0].efobLb);
    assert.equal(after.diversion.forecast.connector.startFuelLb,900);
    assert.ok(after.rows[0].pfobLb<before.rows[0].pfobLb);
    assert.equal(after.rows[0].afobLb,null);
    s.setActual('ALTERNATE',0,850);
    const measured=s.snapshot('ALTERNATE');
    assert.equal(measured.rows[0].pfobLb,850);
    assert.ok(measured.diversion.alternateActualsOverride);
    s.setActual('MAIN',0,800);
    assert.equal(s.snapshot('ALTERNATE').rows[0].pfobLb,850);
    assert.equal(s.snapshot('MAIN').rows[0].efobLb,1000);
    s.setActual('ALTERNATE',0,null);
    assert.ok(s.snapshot('ALTERNATE').rows[0].pfobLb<800);
    assert.equal(s.snapshot('ALTERNATE').rows[0].efobLb,before.rows[0].efobLb);
    const independent=createF6WaypointSession(data,{regime,antiIce:'off',routeOptions:{MAIN:{initialFuelLb:1000}}});
    assert.equal(independent.snapshot('ALTERNATE').anchor.initialFuelLb,null);
    assert.throws(()=>createF6WaypointSession(data,{regime,antiIce:'off',routeOptions:{MAIN:{initialFuelLb:1000},ALTERNATE:{diversion:confirmation,initialFuelLb:500}}}),/DIVERSION CONFLICTS/);
  }
});
test('absent planned main fuel may recover alternate forecast but never rewrite EFOB',()=>{
  const s=createF6WaypointSession(data,{regime:'MNOP',antiIce:'off',routeOptions:{ALTERNATE:{diversion:confirmation}}});
  assert.equal(s.snapshot('ALTERNATE').rows[0].efobLb,null);
  s.setActual('MAIN',0,800);
  const a=s.snapshot('ALTERNATE');
  assert.equal(a.rows[0].efobLb,null);
  assert.ok(a.rows[0].pfobLb<800);
  assert.equal(a.rows[0].afobLb,null);
  assert.equal(data.f6Routes.alternate.destinationElevationFt,2170);
});

test('runtime diversion preview and activation after AFOB lock preserve both original EFOBs',()=>{
  for(const regime of ['MNOP','RCP']){
    const s=createF6WaypointSession(data,{regime,antiIce:'off',routeOptions:{MAIN:{initialFuelLb:1000}}});
    const a=s.snapshot('ALTERNATE');
    s.setActual('MAIN',0,900);
    const m=s.snapshot('MAIN'),p=s.previewDiversion(confirmation);
    assert.ok(p.anchor.connector.firstFixFuelLb<900);
    assert.deepEqual(s.snapshot('ALTERNATE'),a);
    assert.throws(()=>s.activateDiversion({...confirmation,timeSeconds:0}),/OUTSIDE_SCOPE/);
    assert.deepEqual(s.snapshot('ALTERNATE'),a);
    const active=s.activateDiversion(confirmation);
    assert.deepEqual(active.rows.map(x=>x.efobLb),a.rows.map(x=>x.efobLb));
    assert.equal(active.rows[0].pfobLb,p.anchor.connector.firstFixFuelLb);
    assert.equal(active.rows[0].afobLb,null);
    assert.deepEqual(s.snapshot('MAIN'),m);
    s.setActual('ALTERNATE',0,850);
    assert.equal(s.snapshot('ALTERNATE').rows[0].pfobLb,850);
    assert.ok(s.snapshot('ALTERNATE').rows[1].pfobLb<850);
    s.setActual('MAIN',0,800);
    assert.equal(s.snapshot('ALTERNATE').rows[0].pfobLb,850);
    assert.throws(()=>s.activateDiversion(confirmation),/ALREADY ACTIVE/);
    s.setActual('ALTERNATE',0,null);
    assert.ok(s.snapshot('ALTERNATE').rows[0].pfobLb<800);
    assert.deepEqual(s.snapshot('ALTERNATE').rows.map(x=>x.efobLb),a.rows.map(x=>x.efobLb));
  }
});
test('before AFOB activation may set alternate EFOB; cleared AFOB still freezes baseline',()=>{
  const run=()=>createF6WaypointSession(data,{regime:'MNOP',antiIce:'off',routeOptions:{MAIN:{initialFuelLb:1000}}});
  const s=run(),a=s.activateDiversion(confirmation);
  assert.ok(a.rows[0].efobLb>0);assert.equal(a.rows[0].efobLb,a.rows[0].pfobLb);
  const t=run();t.setActual('MAIN',0,900);t.setActual('MAIN',0,null);
  assert.equal(t.activateDiversion(confirmation).rows[0].efobLb,null);
  const u=run();u.setActual('ALTERNATE',0,850);u.setActual('ALTERNATE',0,null);
  assert.throws(()=>u.activateDiversion(confirmation),/AFOB ALREADY RECORDED/);
});
