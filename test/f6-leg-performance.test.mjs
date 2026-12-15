import test from 'node:test';
import assert from 'node:assert/strict';
import {classifyF6Leg,createF6LegProjector,LEVEL_OFF_CRUISE_PROFILE} from '../data-card/f6-leg-performance.js';
import {createFuelBaseline,forecastFuel} from '../data-card/f6-fuel-tracking.js';
import {CLIMB_CHART_PROFILE,climbChart,descentChart} from '../data-card/f6-phase-charts.js';
import {projectSimBriefCruise} from '../data-card/cruise.js';
import {createRcpMission} from '../data-card/rcp-calibration-mission.js';
import {createRcpPrototype} from '../data-card/rcp-calibration-model.js';
import rcpData from '../data-card/rcp-calibration-data.js';
import {importF6Navlog} from '../supabase/functions/simbrief-uplink/f6-navlog.mjs';
const near=(a,b)=>assert.ok(Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<1e-7,`${a} != ${b}`);
const route=(...ps)=>ps.map((p,sequence)=>({...p,sequence,ident:p.ident??'FIX'+sequence}));
const make=(regime,points,projectLeg,initialFuelLb=2400)=>createFuelBaseline(points,{routeId:'synthetic',regime,modelVersion:'f6-leg-v1',initialFuelLb,projectLeg});
const baseOptions={zeroFuelWeightLb:10600,antiIce:'off'};
const cruisePoint={stage:'CRZ',altitudeFt:29000,isaDeviationC:0,trackTrue:90,windFrom:90,windKt:0,distanceNm:100,timeLegSeconds:1200};
const descentProfile='VMO_MINUS_25_CLEAN';

test('automatic phase identification preserves order, rejects missing/conflicting stages and terminal legs',()=>{
  const p={stage:'CRZ',altitudeFt:24000};
  assert.equal(classifyF6Leg(p,{stage:'CLB',altitudeFt:26000}),'CLIMB');
  assert.equal(classifyF6Leg(p,{stage:'CRZ',altitudeFt:26000}),'STEP_CLIMB');
  assert.equal(classifyF6Leg({...p,stage:'CLB'},{ident:'TOC',type:'ltlg',stage:'CRZ',altitudeFt:26000}),'CLIMB');
  assert.equal(classifyF6Leg(p,{stage:'DSC',altitudeFt:22000}),'DESCENT');
  assert.equal(classifyF6Leg(p,{stage:'CRZ',altitudeFt:22000}),'STEP_DESCENT');
  assert.equal(classifyF6Leg(p,{stage:'CRZ',altitudeFt:24000}),'CRUISE');
  assert.equal(classifyF6Leg(p,{stage:'CLB',altitudeFt:22000}),'UNKNOWN');
  assert.equal(classifyF6Leg(p,{stage:'DSC',altitudeFt:null}),'UNKNOWN');
  assert.equal(classifyF6Leg(p,{stage:'APP',altitudeFt:22000}),'TERMINAL_UNSUPPORTED');
  assert.equal(classifyF6Leg(p,{stage:'DSC',type:'apt',altitudeFt:0}),'TERMINAL_UNSUPPORTED');
});
function fixture(){
  return {aircraft:{icaocode:'STAR'},params:{units:'LBS'},weights:{est_zfw:10600,est_tow:13600,max_tow:14900,max_ldw:14500},fuel:{plan_takeoff:3000,plan_ramp:3100,taxi:100,plan_landing:1300,enroute_burn:1700,min_takeoff:2300,extra_optional:700,max_tanks:3752},times:{est_time_enroute:7200},navlog:{fix:[{ident:'TOC',type:'ltlg',altitude_feet:29000,fuel_plan_onboard:2700,time_total:900},{ident:'TOD',type:'ltlg',altitude_feet:29000,fuel_plan_onboard:1500,distance:500,stage:'CRZ',oat_isa_dev:0,track_true:90,wind_dir:90,wind_spd:0,time_leg:5400,time_total:6300}]}};
}
test('MNOP and RCP nominal leg burns match the existing mission cruise integrals, OFF and ON',()=>{
  const raw=fixture(),points=importF6Navlog(raw).points;
  for(const antiIce of ['off','on']){
    const p=createF6LegProjector({...baseOptions,antiIce});
    near(make('MNOP',points,p,2700).rows[1].plannedBurnLb,projectSimBriefCruise(raw,antiIce).cruiseBurnLb);
    near(make('RCP',points,p,2700).rows[1].plannedBurnLb,createRcpMission(createRcpPrototype(rcpData))(raw,{antiIce}).cruiseBurnLb);
  }
});
test('F6 does not depend on OFP planned fuel, burn or leg time for nonzero cruise distance',()=>{
  const raw=fixture(),project=createF6LegProjector(baseOptions);
  const expected=make('MNOP',importF6Navlog(raw).points,project,2700).rows;
  raw.navlog.fix[0].fuel_plan_onboard=1;raw.navlog.fix[1].fuel_plan_onboard=99999;raw.navlog.fix[1].time_leg=1;
  assert.deepEqual(make('MNOP',importF6Navlog(raw).points,project,2700).rows,expected);
});
test('variable-mass forecast uses latest AFOB and preserves original EFOB in both regimes',()=>{
  const points=route(cruisePoint,cruisePoint,cruisePoint,cruisePoint),p=createF6LegProjector(baseOptions);
  for(const regime of ['MNOP','RCP']){
    const b=make(regime,points,p),original=JSON.stringify(b);
    const r=forecastFuel(b,new Map([[1,2300],[2,2100]]),p);
    const corrected=forecastFuel(b,new Map([[1,2300],[2,2000]]),p);
    const direct=make(regime,route(points[2],points[3]),p,2000);
    near(corrected[3].pfobLb,direct.rows[1].efobLb);
    assert.notEqual(r[3].forecastBurnLb,corrected[3].forecastBurnLb);
    assert.equal(JSON.stringify(b),original);assert.equal(r[0].afobLb,null);
  }
});
test('unsupported RCP transition, MNOP altitude/weight, missing weather and fuel exhaustion never generate fuel',()=>{
  const p=createF6LegProjector(baseOptions),leg=(from,to,regime='MNOP',startFuelLb=2400)=>p({from,to,regime,startFuelLb});
  for(const [regime,patch] of [['RCP',{altitudeFt:11000}],['MNOP',{altitudeFt:42000}],['MNOP',{windKt:null}]]){
    const to={...cruisePoint,...patch};
    assert.equal(leg(to,to,regime).burnLb,null);
  }
  assert.equal(leg(cruisePoint,cruisePoint,'MNOP',100).burnLb,null);
  assert.equal(createF6LegProjector({...baseOptions,iceAccumulation:true})({from:cruisePoint,to:cruisePoint,regime:'RCP',startFuelLb:2400}).reason,'ICE_ACCUMULATION_UNSUPPORTED');
  const z={...cruisePoint,distanceNm:0,timeLegSeconds:0};
  assert.equal(leg(z,z).burnLb,0);
  assert.equal(leg(z,{...z,timeLegSeconds:1}).burnLb,null);
});
test('climb uses one initial mass over contiguous segments and reanchors at latest AFOB',()=>{
  const points=route({stage:'CLB',altitudeFt:20000,oatC:-5},{stage:'CLB',altitudeFt:24000,oatC:-15},{stage:'CRZ',altitudeFt:26000,oatC:-20});
  const p=createF6LegProjector({...baseOptions,climbProfileForLeg:()=>CLIMB_CHART_PROFILE});
  const chart=(a,b,ta,tb,m)=>climbChart({fromAltitudeFt:a,toAltitudeFt:b,fromOatC:ta,toOatC:tb,initialClimbWeightLb:m,antiIce:'off',profile:CLIMB_CHART_PROFILE});
  for(const regime of ['MNOP','RCP']){
    const b=make(regime,points,p);
    near(b.rows[2].efobLb,2400-chart(20000,26000,-5,-20,13000).burnLb);
    const f=forecastFuel(b,new Map([[1,2200]]),p);
    near(f[2].pfobLb,2200-chart(24000,26000,-15,-20,12800).burnLb);
    assert.notEqual(f[2].forecastBurnLb,b.rows[2].plannedBurnLb);
  }
});
test('OAT from ISA deviation is equivalent to explicit OAT for pressure altitude in chart range',()=>{
  const a={stage:'CLB',altitudeFt:20000,oatC:-5},b={stage:'CLB',altitudeFt:24000,oatC:-15};
  const derived=x=>({stage:x.stage,altitudeFt:x.altitudeFt,isaDeviationC:x.oatC-(15-0.0065*x.altitudeFt*0.3048)});
  const p=createF6LegProjector({...baseOptions,climbProfileForLeg:()=>CLIMB_CHART_PROFILE});
  near(make('MNOP',route(a,b),p).rows[1].efobLb,make('MNOP',route(derived(a),derived(b)),p).rows[1].efobLb);
});
test('descent uses verified profile only, and unsupported terminal blocks onward forecast until a new anchor',()=>{
  const points=route({stage:'CRZ',altitudeFt:26000},{stage:'DSC',altitudeFt:4502},{stage:'APP',altitudeFt:2000},cruisePoint,cruisePoint);
  const p=createF6LegProjector({...baseOptions,descentProfileForLeg:()=>descentProfile});
  const b=make('MNOP',points,p);
  near(b.rows[1].efobLb,2400-descentChart({fromAltitudeFt:26000,toAltitudeFt:4502,profile:descentProfile}).burnLb);
  assert.equal(b.rows[2].efobLb,null);assert.equal(b.rows[3].efobLb,null);
  const f=forecastFuel(b,new Map([[3,1900]]),p);
  assert.ok(f[4].pfobLb<1900);assert.equal(b.rows[4].efobLb,null);
  assert.equal(make('MNOP',points,createF6LegProjector(baseOptions)).rows[1].reason,'DESCENT_PROFILE_UNCONFIRMED');
});
test('climb with unknown profile, missing OAT or quarantined low region remains unavailable',()=>{
  const pts=route({stage:'CLB',altitudeFt:5003,oatC:28},{stage:'CLB',altitudeFt:26000,oatC:-20});
  const p=createF6LegProjector({...baseOptions,climbProfileForLeg:()=>CLIMB_CHART_PROFILE});
  assert.equal(make('RCP',pts,p).rows[1].reason,'CLIMB_WEIGHT_GUIDES_OCCLUDED');
  assert.equal(make('RCP',pts,createF6LegProjector(baseOptions)).rows[1].reason,'CLIMB_PROFILE_UNCONFIRMED');
  assert.equal(make('RCP',route({...pts[0],oatC:null},pts[1]),p).rows[1].reason,'CLIMB_OAT_UNAVAILABLE');
});

test('explicit nominal level-off profile reuses selected cruise evaluator but preserves phase',()=>{
  const p=createF6LegProjector({...baseOptions,levelOffProfileForLeg:()=>LEVEL_OFF_CRUISE_PROFILE});
  for(const regime of ['MNOP','RCP'])for(const stage of ['CLB','DSC'])for(const antiIce of ['off','on']){
    const project=createF6LegProjector({...baseOptions,antiIce,levelOffProfileForLeg:()=>LEVEL_OFF_CRUISE_PROFILE});
    const from={...cruisePoint,stage},to={...from,distanceNm:12,timeLegSeconds:9999};
    const leg={from,to,regime,startFuelLb:2400};
    const x=project(leg),y=project({...leg,to:{...to,stage:'CRZ'}});
    assert.equal(x.phase,stage==='CLB'?'CLIMB_LEVEL_OFF':'DESCENT_LEVEL_OFF');
    assert.equal(x.status,'AVAILABLE',x.reason);near(x.burnLb,y.burnLb);near(x.timeMinutes,y.timeMinutes);
    assert.ok(x.burnLb>0);
    near(x.burnLb,project({...leg,to:{...to,timeLegSeconds:1}}).burnLb);
    assert.equal(createF6LegProjector(baseOptions)(leg).reason,'LEVEL_OFF_PROFILE_UNAVAILABLE');
    assert.equal(p({...leg,to:{...to,windKt:null}}).burnLb,null);
  }
});
test('level-off confirmation is not a domain override or confirmation of terminal/vertical phases',()=>{
  const p=createF6LegProjector({...baseOptions,levelOffProfileForLeg:()=>LEVEL_OFF_CRUISE_PROFILE});
  const leg=(from,to,regime='RCP')=>p({from,to,regime,startFuelLb:2400});
  const gap={...cruisePoint,stage:'CLB',altitudeFt:11000};
  assert.equal(leg(gap,gap).reason,'TRANSITION_UNRESOLVED');
  const outside={...cruisePoint,stage:'DSC',altitudeFt:42000};
  assert.equal(leg(outside,outside,'MNOP').burnLb,null);
  const from={...cruisePoint,stage:'CLB'};
  assert.equal(leg(from,{...from,altitudeFt:31000}).reason,'CLIMB_PROFILE_UNCONFIRMED');
  assert.equal(leg(from,{...from,stage:'APP'}).reason,'TERMINAL_FUEL_MODEL_UNAVAILABLE');
  assert.equal(createF6LegProjector({...baseOptions,levelOffProfileForLeg:()=>true})({from,to:from,regime:'MNOP',startFuelLb:2400}).reason,'LEVEL_OFF_PROFILE_UNAVAILABLE');
  assert.throws(()=>createF6LegProjector({...baseOptions,levelOffProfileForLeg:null}),/INVALID PROFILE RESOLVER/);
});
test('level-off after latest actual allows forward projection without changing immutable baseline',()=>{
  const pts=route({...cruisePoint,stage:'CLB'},{...cruisePoint,stage:'CLB',distanceNm:12},{...cruisePoint,stage:'CRZ',distanceNm:30});
  for(const regime of ['MNOP','RCP']){
    const p=createF6LegProjector({...baseOptions,levelOffProfileForLeg:()=>LEVEL_OFF_CRUISE_PROFILE});
    const b=make(regime,pts,p,null),f=forecastFuel(b,new Map([[0,2400]]),p);
    assert.ok(f[1].pfobLb<2400);assert.ok(f[2].pfobLb<f[1].pfobLb);
    assert.ok(b.rows.every(x=>x.efobLb===null));assert.ok(f.every(x=>x.efobLb===null));
  }
});
