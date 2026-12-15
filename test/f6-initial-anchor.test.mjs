import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveF6InitialAnchor,createF6FuelPlan} from '../data-card/f6-initial-anchor.js';
import {importF6Navlog} from '../supabase/functions/simbrief-uplink/f6-navlog.mjs';
import {CLIMB_CHART_PROFILE} from '../data-card/f6-phase-charts.js';
const opt={routeId:'synthetic-A',regime:'MNOP',modelVersion:'f6-leg-v1',zeroFuelWeightLb:10600,antiIce:'off'};
const fix={ident:'KSEA',type:'apt',stage:'CLB',altitude_feet:0,distance:0,time_leg:0};
const cruise={ident:'TOC',type:'ltlg',stage:'CRZ',altitude_feet:26000,distance:50,time_leg:900,oat_isa_dev:0,track_true:90,wind_dir:90,wind_spd:0};
const originPoints=importF6Navlog({navlog:[fix,cruise]}).points;
const anchor=(points=originPoints,declared={})=>resolveF6InitialAnchor({...opt,points,declared});
const takeoff={source:'OFP_DECLARED_TAKEOFF',routeId:opt.routeId,sequence:0,fixIdent:'KSEA',origin:'KSEA',confirmedTakeoffPoint:true,fuel:2400,unit:'LB',takeoffWeightLb:13000};
const manual={source:'MANUAL_PLANNED_AT_FIX',routeId:opt.routeId,sequence:0,fixIdent:'KSEA',fuel:2400,unit:'LB'};
test('planned first-fix quantity has provenance and never becomes an actual',()=>{
  const p=createF6FuelPlan(originPoints,{...opt,declared:manual});
  assert.equal(p.anchor.initialFuelLb,2400);assert.equal(p.anchor.source,manual.source);
  assert.equal(p.baseline.rows[0].efobLb,2400);assert.equal(p.forecast(new Map())[0].afobLb,null);
  assert.ok(Object.isFrozen(p.anchor));assert.ok(Object.isFrozen(p.baseline));
});
test('declared OFP takeoff fuel allowed only at explicitly confirmed coincident origin',()=>{
  assert.equal(anchor(originPoints,takeoff).initialFuelLb,2400);
  for(const patch of [{confirmedTakeoffPoint:false},{origin:'KSFO'},{takeoffWeightLb:13100},{routeId:'other'},{sequence:1},{fixIdent:'TOC'}])
    assert.equal(anchor(originPoints,{...takeoff,...patch}).initialFuelLb,null);
  for(const patch of [{type:'wpt'},{distance:1},{time_leg:1},{distance:undefined},{time_leg:undefined}]){
    const points=importF6Navlog({navlog:[{...fix,...patch},cruise]}).points;
    assert.equal(anchor(points,takeoff).initialFuelLb,null);
  }
  const toc=importF6Navlog({navlog:[cruise]}).points;
  assert.equal(anchor(toc,{...takeoff,fixIdent:'TOC'}).initialFuelLb,null);
});
test('unit conversion once, missing quantities rejected, zero is not missing',()=>{
  const kg=anchor(originPoints,{...manual,fuel:2400*0.45359237,unit:'KG'});
  assert.ok(Math.abs(kg.initialFuelLb-2400)<1e-9);
  for(const patch of [{fuel:null},{fuel:'2400'},{fuel:-1},{fuel:Infinity},{unit:'UNKNOWN'},{source:'OFP_WAYPOINT_ESTIMATE'}])
    assert.equal(anchor(originPoints,{...manual,...patch}).initialFuelLb,null);
  assert.equal(anchor(originPoints,{...manual,fuel:0}).initialFuelLb,0);
});
test('no planned fuel at first fix: latest AFOB restores supported forecast without rewriting EFOB',()=>{
  const points=importF6Navlog({navlog:[cruise,{...cruise,ident:'FIX2',distance:100},{...cruise,ident:'TOD',distance:100}]}).points;
  for(const regime of ['MNOP','RCP']){
    const p=createF6FuelPlan(points,{...opt,regime});
    assert.deepEqual(p.baseline.rows.map(x=>x.efobLb),[null,null,null]);
    const f=p.forecast(new Map([[1,2200]]));assert.ok(f[2].pfobLb<2200);assert.equal(f[2].efobLb,null);
    const corrected=p.forecast(new Map([[1,2100]]));assert.ok(corrected[2].pfobLb<f[2].pfobLb);
  }
});
test('representative synthetic mixed-phase route with duplicate ident, wind and unsupported approach',()=>{
  const raw={navlog:{fix:[
    {ident:'A',type:'wpt',stage:'CLB',altitude_feet:20000,oat_isa_dev:19.624,distance:0,time_leg:0},
    {ident:'A',type:'wpt',stage:'CLB',altitude_feet:24000,oat_isa_dev:17.548,distance:12,time_leg:200},
    {...cruise,ident:'TOC',oat_isa_dev:16.5108},
    {...cruise,ident:'TOD',distance:180,wind_dir:270,wind_spd:35},
    {ident:'DSC',type:'wpt',stage:'DSC',altitude_feet:5000,distance:55,time_leg:660},
    {ident:'KSFO',type:'apt',stage:'APP',altitude_feet:13,distance:12,time_leg:300}
  ]}};
  const points=importF6Navlog(raw).points;
  for(const regime of ['MNOP','RCP']){
    const p=createF6FuelPlan(points,{...opt,regime,declared:{...manual,fixIdent:'A'},
      climbProfileForLeg:()=>CLIMB_CHART_PROFILE,descentProfileForLeg:()=>'VMO_MINUS_25_CLEAN'});
    const b=p.baseline.rows;
    assert.deepEqual(b.map(x=>x.ident),['A','A','TOC','TOD','DSC','KSFO']);
    for(let i=1;i<=4;i++){assert.ok(Number.isFinite(b[i].efobLb),b[i].reason);assert.ok(b[i].efobLb<b[i-1].efobLb);}
    assert.equal(b[5].efobLb,null);assert.equal(b[5].reason,'TERMINAL_FUEL_MODEL_UNAVAILABLE');
    const actual=p.forecast(new Map([[2,2100]]));assert.ok(actual[4].pfobLb<2100);assert.equal(actual[5].pfobLb,null);
    assert.equal(actual[4].efobLb,b[4].efobLb);
  }
});
test('unconfirmed initial climb profile and invalid route anchor cannot fabricate a baseline',()=>{
  const p=createF6FuelPlan(originPoints,{...opt,declared:takeoff});
  assert.equal(p.baseline.rows[0].efobLb,2400);assert.equal(p.baseline.rows[1].efobLb,null);
  assert.equal(p.baseline.rows[1].reason,'CLIMB_PROFILE_UNCONFIRMED');
  assert.equal(createF6FuelPlan(originPoints,{...opt,declared:{...manual,routeId:'wrong'}}).baseline.rows[0].efobLb,null);
});
