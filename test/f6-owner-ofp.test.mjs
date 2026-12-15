import test from 'node:test';
import assert from 'node:assert/strict';
import {importF6Navlog,importF6Routes} from '../supabase/functions/simbrief-uplink/f6-navlog.mjs';
import {classifyF6Leg,createF6LegProjector} from '../data-card/f6-leg-performance.js';
import {createF6FuelPlan} from '../data-card/f6-initial-anchor.js';
import {parseSimBrief} from '../supabase/functions/simbrief-uplink/simbrief.mjs';
// Minimal technical transcription of the owner-supplied SBGL-SBGR / SBKP
// original XML and JSON API response (15 Dec 2026 UTC), verified top-level route containers.
// No account, registration, actual FOB, SimBrief predicted fuel or burn fields.
// Explicit separate arrays: never concatenate or infer a branch point.
const main=[
 ['VURUK','wpt','CLB',6600,11,73,17,211,7,236],
 ['NUXIS','wpt','CLB',9800,5,77,18,200,6,112],
 ['EVRAD','wpt','CLB',14900,8,340,19,244,4,178],
 ['UGROK','wpt','CLB',19000,14,289,17,294,1,216],
 ['ILNIB','wpt','CLB',19000,12,255,17,296,1,126],
 ['LOBEM','wpt','CLB',19000,7,255,17,310,6,74],
 ['LIXEP','wpt','CLB',21300,5,255,18,286,9,81],
 ['TOC','ltlg','CLB',26000,12,255,17,250,12,166],
 ['SIDUR','wpt','CRZ',26000,19,255,17,250,12,188],
 ['ESORU','wpt','CRZ',26000,30,236,17,262,12,297],
 ['TOD','ltlg','CRZ',26000,23,256,17,262,12,228],
 ['EDMUS','wpt','DSC',21900,17,256,17,294,13,170],
 ['NIBVO','wpt','DSC',19600,10,256,17,298,16,100],
 ['POLYP','wpt','DSC',15000,20,253,18,312,11,200],
 ['GR284','wpt','DSC',13500,23,252,18,304,10,252],
 ['GR286','wpt','DSC',11000,11,303,17,290,9,110],
 ['GR283','wpt','DSC',10000,8,303,17,293,11,86],
 ['GR287','wpt','DSC',9000,6,288,17,290,13,67],
 ['GR288','wpt','DSC',8000,6,258,17,291,13,68],
 ['GR289','wpt','DSC',7000,6,228,17,295,13,67],
 ['LOMEN','wpt','DSC',7000,12,123,17,295,13,144],
 ['SBGR','apt','DSC',5000,15,92,18,343,3,304]
];
const alt=[
 ['REORI','wpt','CLB',5100,6,73,18,342,2,111],
 ['GR222','wpt','CLB',7900,4,55,18,283,5,81],
 ['GR217','wpt','CLB',20100,18,57,17,296,17,353],
 ['GR321','wpt','CLB',22700,6,19,16,292,19,76],
 ['TOC','ltlg','CLB',24000,3,6,17,291,19,39],
 ['VUMEV','wpt','CRZ',24000,11,6,17,291,19,136],
 ['TOD','ltlg','CRZ',24000,31,306,17,290,19,402],
 ['ENTIT','wpt','DSC',20200,16,306,17,317,13,170],
 ['KP204','wpt','DSC',15000,23,232,18,304,12,244],
 ['KP226','wpt','DSC',13700,4,205,18,300,10,42],
 ['KP227','wpt','DSC',10600,13,205,17,294,9,138],
 ['KP228','wpt','DSC',8500,7,128,17,288,14,74],
 ['KP209','wpt','DSC',6900,5,128,18,295,13,53],
 ['SBKP','apt','DSC',4700,15,273,17,318,8,323]
];
const asFixes=rows=>rows.map(([ident,type,stage,altitude_feet,distance,track_true,oat_isa_dev,wind_dir,wind_spd,time_leg])=>({ident,type,stage,altitude_feet:String(altitude_feet),distance:String(distance),track_true:String(track_true).padStart(3,'0'),oat_isa_dev:String(oat_isa_dev),wind_dir:String(wind_dir),wind_spd:String(wind_spd).padStart(2,'0'),time_leg:String(time_leg)}));
const raw={origin:{icao_code:'SBGL'},destination:{icao_code:'SBGR'},alternate:{icao_code:'SBKP'},navlog:{fix:asFixes(main)},alternate_navlog:{fix:asFixes(alt)}};
const imported=importF6Routes(raw),route=imported.main.points,alternate=imported.alternate.points;
const zfw=5388/0.45359237;
const options={routeId:'ofp-main-test',modelVersion:'f6-leg-v1',zeroFuelWeightLb:zfw,antiIce:'off'};
test('XML-derived main and alternate navlogs retain independent markers and endpoints',()=>{
  assert.equal(imported.main.status,'AVAILABLE');assert.equal(imported.alternate.status,'AVAILABLE');
  assert.equal(imported.alternate.origin,'SBGR');assert.equal(imported.alternate.destination,'SBKP');
  assert.deepEqual(imported.main.points,importF6Navlog(raw).points);
  assert.equal(route[8].trackTrue,255);assert.equal(route[9].trackTrue,236);assert.equal(alternate[6].trackTrue,306);
  assert.equal(route.reduce((a,b)=>a+b.distanceNm,0),280);assert.equal(alternate.reduce((a,b)=>a+b.distanceNm,0),162);
  assert.equal(route.length,22);assert.equal(alternate.length,14);
  assert.equal(route[7].ident,'TOC');assert.equal(route[10].ident,'TOD');
  assert.equal(alternate[4].ident,'TOC');assert.equal(alternate[6].ident,'TOD');
  assert.equal(route[21].ident,'SBGR');assert.equal(alternate[13].ident,'SBKP');
  assert.equal(route.slice(8,11).reduce((a,b)=>a+b.distanceNm,0),72);
  assert.equal(alternate.slice(5,7).reduce((a,b)=>a+b.distanceNm,0),42);
});
test('actual OFP level-offs cannot become cruise or zero fuel merely because altitudes match',()=>{
  const p=createF6LegProjector({zeroFuelWeightLb:zfw,antiIce:'off'});
  for(const [i,phase] of [[4,'CLIMB_LEVEL_OFF'],[5,'CLIMB_LEVEL_OFF'],[20,'DESCENT_LEVEL_OFF']]){
    assert.equal(classifyF6Leg(route[i-1],route[i]),phase);
    for(const regime of ['MNOP','RCP']){
      const x=p({from:route[i-1],to:route[i],regime,startFuelLb:1500});
      assert.equal(x.phase,phase);assert.equal(x.reason,'LEVEL_OFF_PROFILE_UNAVAILABLE');assert.equal(x.burnLb,null);
    }
  }
  assert.equal(classifyF6Leg(route[20],route[21]),'TERMINAL_UNSUPPORTED');
  assert.equal(classifyF6Leg(alternate[12],alternate[13]),'TERMINAL_UNSUPPORTED');
});
test('declared takeoff quantity cannot anchor VURUK or alternate first fix',()=>{
  const declared={source:'OFP_DECLARED_TAKEOFF',routeId:options.routeId,sequence:0,fixIdent:'VURUK',origin:'SBGL',confirmedTakeoffPoint:true,fuel:797,unit:'KG',takeoffWeightLb:6185/0.45359237};
  for(const regime of ['MNOP','RCP']){
    const p=createF6FuelPlan(route,{...options,regime,declared});
    assert.equal(p.anchor.reason,'TAKEOFF_POINT_UNCONFIRMED');
    assert.ok(p.baseline.rows.every(x=>x.efobLb===null));
    const a=createF6FuelPlan(alternate,{...options,routeId:'ofp-alt-test',regime,declared});
    assert.equal(a.anchor.reason,'ANCHOR_POINT_MISMATCH');
  }
});
test('hypothetical TOC measurement (not OFP fuel) restores both cruise regimes at real FL260 weather',()=>{
  for(const regime of ['MNOP','RCP']){
    const p=createF6FuelPlan(route,{...options,regime});
    const f=p.forecast(new Map([[7,1500]]));
    assert.equal(f[7].pfobLb,1500);
    for(let i=8;i<=10;i++){assert.ok(Number.isFinite(f[i].pfobLb),f[i].forecastReason);assert.ok(f[i].pfobLb<f[i-1].pfobLb);}
    assert.equal(f[11].forecastReason,'DESCENT_PROFILE_UNCONFIRMED');
    assert.equal(f[21].pfobLb,null);
    assert.ok(f.every(x=>x.efobLb===null));
    const correction=p.forecast(new Map([[7,1400]]));
    assert.ok(correction[10].pfobLb<f[10].pfobLb);
  }
});

test('alternate absence and endpoint mismatch remain isolated from primary route',()=>{
  for(const patch of [{alternate_navlog:undefined},{alternate_navlog:{fix:[]}},{alternate:{icao_code:'XXXX'}},{alternate:undefined}]){
    const x=importF6Routes({...raw,...patch});assert.deepEqual(x.main,imported.main);assert.equal(x.alternate.status,'UNAVAILABLE');assert.deepEqual(x.alternate.points,[]);
  }
  const x=importF6Routes({...raw,alternate_navlog:raw.navlog});
  assert.equal(x.alternate.reason,'OFP_ALTERNATE_ENDPOINT_MISMATCH');
  const a=importF6Routes({...raw,alternate_navlog:raw.alternate_navlog.fix});assert.deepEqual(a,imported);
});
test('both groups ignore OFP planned fuel, magnetic track and estimates',()=>{
  const poison=fix=>({...fix,track_mag:'999',fuel_flow:'999999',fuel_leg:'999999',fuel_plan_onboard:'999999',fuel_totalused:'999999',fuel_min_onboard:'999999',true_airspeed:'999',groundspeed:'999'});
  const x=importF6Routes({...raw,navlog:{fix:raw.navlog.fix.map(poison)},alternate_navlog:{fix:raw.alternate_navlog.fix.map(poison)}});
  assert.deepEqual(x,imported);
});
test('alternate independent hypothetical AFOB at TOC restores cruise without connecting routes',()=>{
  for(const regime of ['MNOP','RCP']){
    const p=createF6FuelPlan(alternate,{...options,routeId:'ofp-alt-test',regime});
    const f=p.forecast(new Map([[4,1500]]));
    assert.equal(f[4].pfobLb,1500);assert.ok(f[5].pfobLb<1500);assert.ok(f[6].pfobLb<f[5].pfobLb);
    assert.equal(f[7].pfobLb,null);assert.equal(f[13].pfobLb,null);assert.ok(f.every(x=>x.efobLb===null));
  }
});

test('actual JSON-shaped route input is exposed additively by the existing SimBrief parser',()=>{
  // Sanitized technical fixture: current timestamp solely to satisfy the existing
  // freshness check. No raw account data, registration or planned burn.
  const payload={...raw,aircraft:{icaocode:'STAR'},params:{units:'kgs',time_generated:String(Math.floor(Date.now()/1000))},weights:{est_zfw:'5388',est_tow:'6185'}};
  const parsed=parseSimBrief(payload);
  assert.deepEqual(parsed.f6Navlog,importF6Navlog(raw));
  assert.deepEqual(parsed.f6Routes,imported);
  assert.equal(parsed.origin,'SBGL');assert.equal(parsed.destination,'SBGR');
  assert.ok(Math.abs(parsed.zeroFuelWeightLb-zfw)<1e-9);
  assert.equal(parsed.f6Routes.main.points.length,22);
  assert.equal(parsed.f6Routes.alternate.points.length,14);
  assert.equal(parsed.cruise,null);
});
test('additive route contract isolates missing alternate and ignores OFP burn fields',()=>{
  const payload={...raw,aircraft:{icaocode:'STAR'},params:{units:'kgs',time_generated:String(Math.floor(Date.now()/1000))},weights:{est_zfw:'5388',est_tow:'6185'}};
  const parsed=parseSimBrief(payload);
  const missing=parseSimBrief({...payload,alternate_navlog:{}});
  assert.deepEqual(missing.f6Navlog,parsed.f6Navlog);
  assert.deepEqual(missing.f6Routes.main,parsed.f6Routes.main);
  assert.equal(missing.f6Routes.alternate.status,'UNAVAILABLE');
  const poison=f=>({...f,fuel_flow:'999999',fuel_leg:'999999',fuel_plan_onboard:'999999',fuel_totalused:'999999',fuel_min_onboard:'999999'});
  const changed=parseSimBrief({...payload,navlog:{fix:raw.navlog.fix.map(poison)},alternate_navlog:{fix:raw.alternate_navlog.fix.map(poison)}});
  assert.deepEqual(changed.f6Routes,parsed.f6Routes);
});

test('actual owner route with declared takeoff fuel cannot automatically seed VURUK or alternate',async()=>{
  const {createF6WaypointSession}=await import('../data-card/f6-waypoint-session.js');
  const payload={...raw,aircraft:{icaocode:'STAR',reg:'N123TEST'},params:{units:'kgs',time_generated:String(Math.floor(Date.now()/1000))},
    weights:{est_zfw:'5388',est_tow:'6185'},fuel:{plan_takeoff:'797',enroute_burn:'999999'}};
  const parsed=parseSimBrief(payload);
  const s=createF6WaypointSession(parsed,{regime:'MNOP',antiIce:'off'});
  assert.equal(s.snapshot('MAIN').rows[0].ident,'VURUK');
  assert.equal(s.snapshot('MAIN').anchor.reason,'EXPERIMENTAL_INITIAL_CLIMB_OUTSIDE_SCOPE');
  assert.ok(s.snapshot('MAIN').rows.every(x=>x.efobLb===null));
  assert.equal(s.snapshot('ALTERNATE').anchor.initialFuelLb,null);
  const f=s.setActual('MAIN',7,1500);
  assert.ok(Number.isFinite(f.rows[10].pfobLb));
  assert.ok(f.rows.every(x=>x.efobLb===null));
});

test('owner route kinematics with elevation fixtures yield experimental EFOB to last imported fix',async()=>{
  const {createF6WaypointSession}=await import('../data-card/f6-waypoint-session.js');
  // Low-field elevation supplied as a test input, not an observed measurement.
  const payload={...raw,origin:{...raw.origin,elevation:28},destination:{...raw.destination,elevation:2461},aircraft:{icaocode:'STAR',reg:'N123TEST'},
    params:{units:'kgs',time_generated:String(Math.floor(Date.now()/1000))},weights:{est_zfw:'5388',est_tow:'6185'},
    fuel:{plan_takeoff:'797',enroute_burn:'999999'}};
  for(const regime of ['MNOP','RCP']){
    const s=createF6WaypointSession(parseSimBrief(payload),{regime,antiIce:'off'});
    const before=s.snapshot('MAIN');
    assert.equal(before.anchor.source,'EXPERIMENTAL_INITIAL_CLIMB');
    assert.equal(before.rows[0].ident,'VURUK');
    assert.ok(Math.abs(before.rows[0].efobLb-1667.549141894176)<1e-8);
    assert.equal(before.rows[0].experimentalEfob,true);
    for(let i=1;i<=7;i++){
      assert.ok(Number.isFinite(before.rows[i].efobLb),before.rows[i].reason);
      assert.ok(before.rows[i].efobLb<before.rows[i-1].efobLb);
      assert.equal(before.rows[i].experimentalPlanLeg,true);
    }
    for(let i=8;i<=10;i++)assert.ok(Number.isFinite(before.rows[i].efobLb),before.rows[i].reason);
    for(let i=11;i<before.rows.length;i++){
      assert.ok(Number.isFinite(before.rows[i].efobLb),before.rows[i].reason);
      assert.ok(before.rows[i].efobLb<before.rows[i-1].efobLb);
      assert.equal(before.rows[i].experimentalPlanLeg,true);
    }
    assert.equal(before.rows.at(-1).phase,'ARRIVAL_FIX_DESCENT');
    assert.equal(before.rows.at(-1).plannedBasis,'EXPERIMENTAL_ARRIVAL_FIX_DESCENT_V1');
    assert.equal(before.lastFixPfobLb,before.rows.at(-1).efobLb);
    assert.equal(before.touchdown.planned.status,'AVAILABLE',before.touchdown.planned.reason);
    assert.deepEqual(before.touchdown.planned,before.touchdown.forecast);
    assert.ok(before.touchdown.planned.touchdownFuelLb<before.lastFixPfobLb);
    const forecast=s.setActual('MAIN',7,1500);
    assert.ok(Number.isFinite(forecast.rows[10].pfobLb));
    assert.ok(Number.isFinite(forecast.lastFixPfobLb));
    assert.equal(forecast.rows[10].experimentalPfob,false);
    assert.equal(forecast.rows.at(-1).experimentalPfob,true);
    assert.deepEqual(forecast.touchdown.planned,before.touchdown.planned);
    assert.equal(forecast.touchdown.forecast.status,'AVAILABLE',forecast.touchdown.forecast.reason);
    assert.ok(forecast.touchdown.forecast.touchdownFuelLb<forecast.lastFixPfobLb);
    const corrected=s.setActual('MAIN',21,800);
    assert.deepEqual(corrected.touchdown.planned,before.touchdown.planned);
    assert.equal(corrected.touchdown.forecast.startFuelLb,800);
    assert.ok(corrected.touchdown.forecast.touchdownFuelLb<800);
    assert.equal(corrected.rows.length,22);
    assert.equal(s.snapshot('ALTERNATE').touchdown.forecast.status,'UNAVAILABLE');
    assert.deepEqual(forecast.rows.map(x=>x.efobLb),before.rows.map(x=>x.efobLb));
    assert.equal(s.snapshot('ALTERNATE').anchor.initialFuelLb,null);
  }
});

test('owner SBKP terminal fix and touchdown recover from alternate penultimate AFOB with confirmed diversion basis',async()=>{
  const {createF6WaypointSession}=await import('../data-card/f6-waypoint-session.js');
  const {DIVERSION_PROFILE}=await import('../data-card/f6-diversion-connector.js');
  const payload={...raw,origin:{...raw.origin,elevation:28},destination:{...raw.destination,elevation:2461},
    alternate:{...raw.alternate,elevation:2170},aircraft:{icaocode:'STAR',reg:'N123TEST'},
    params:{units:'kgs',time_generated:String(Math.floor(Date.now()/1000))},
    weights:{est_zfw:'5388',est_tow:'6185'},fuel:{plan_takeoff:'797',enroute_burn:'999999'}};
  // Synthetic confirmed connector scenario, NOT evidence that the OFP
  // airport endpoint and first alternate leg form this real trajectory.
  const routeOptions={ALTERNATE:{diversion:{confirmed:true,profile:DIVERSION_PROFILE,distanceNm:6,timeSeconds:111}}};
  for(const regime of ['MNOP','RCP']){
    const s=createF6WaypointSession(parseSimBrief(payload),{regime,antiIce:'off',routeOptions});
    const before=s.snapshot('ALTERNATE');
    assert.equal(before.anchor.status,'AVAILABLE',before.anchor.reason);
    const main=s.snapshot('MAIN');
    const a=s.setActual('ALTERNATE',12,800);
    assert.equal(a.rows.length,14);
    assert.equal(a.rows[12].afobLb,800);
    assert.equal(a.rows[13].ident,'SBKP');
    assert.equal(a.rows[13].phase,'ARRIVAL_FIX_DESCENT');
    assert.equal(a.rows[13].forecastBasis,'EXPERIMENTAL_LOW_ARRIVAL_FIX_V1');
    assert.ok(a.lastFixPfobLb<800&&a.lastFixPfobLb>0);
    assert.equal(a.touchdown.forecast.status,'AVAILABLE',a.touchdown.forecast.reason);
    assert.ok(a.touchdown.forecast.touchdownFuelLb<a.lastFixPfobLb);
    assert.deepEqual(a.rows.map(x=>x.efobLb),before.rows.map(x=>x.efobLb));
    assert.deepEqual(s.snapshot('MAIN'),main);
  }
});
