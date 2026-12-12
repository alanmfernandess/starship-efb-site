import test from 'node:test';
import assert from 'node:assert/strict';
import {experimentalRcpPlan} from '../data-card/rcp-simulator.js';
import {cruiseComparisonView} from '../data-card/cruise-comparison.js';
import {parseSimBrief} from '../supabase/functions/simbrief-uplink/simbrief.mjs';
const raw=()=>({aircraft:{icaocode:'STAR',reg:'NDEMO'},params:{units:'LBS',time_generated:Math.floor(Date.now()/1000)},
 origin:{icao_code:'KSEA'},destination:{icao_code:'KPDX'},weights:{est_zfw:11500,est_tow:14200,est_ldw:12900},
 fuel:{plan_takeoff:2700,plan_landing:1400,enroute_burn:1300,min_takeoff:1800,extra_optional:900,plan_ramp:2750,taxi:50,max_tanks:4000},
 times:{est_time_enroute:4800},navlog:{fix:[{ident:'TOC',type:'ltlg',altitude_feet:22000,fuel_plan_onboard:2500,time_total:600},
 {ident:'TOD',type:'ltlg',stage:'CRZ',altitude_feet:22000,distance:300,time_leg:3600,time_total:4200,fuel_plan_onboard:1550,oat_isa_dev:0,track_true:0,wind_dir:180,wind_spd:20}]}});
function view(data,antiIce='off',objective='economy'){
 const research=data.cruiseResearch;
 const comparison=cruiseComparisonView({basePlan:data.cruise?.[antiIce],research,antiIce,objective,hasRoute:true});
 return {comparison,plan:experimentalRcpPlan({comparison,research,antiIce,objective}).plan};
}
test('RCP card uses nominal candidate, correct anti-ice row, no factor or invented block fuel',()=>{
 const data=parseSimBrief(raw());
 for(const antiIce of ['off','on'])for(const objective of ['economy','speed']){
 const {comparison,plan}=view(data,antiIce,objective);
 assert.equal(comparison.rcpSelectable,false); // production contract remains locked
 assert.ok(plan);assert.equal(plan.propellerRpm,1600);
 const row=data.cruiseResearch.byAntiIce[antiIce][objective].results.find(r=>r.regime==='RCP');
 assert.equal(plan.arrivalFuelLb,row.arrivalFuelLb);assert.deepEqual(plan.average,row.average);
 assert.equal(plan.suggestedBlockFuelLb,null);
 }
});
test('outside domain, missing minimum, inadequate reserve and malformed detail cannot select RCP',()=>{
 const outside=raw();outside.navlog.fix.forEach(f=>f.altitude_feet=11000);assert.equal(view(parseSimBrief(outside)).plan,null);
 const missing=raw();delete missing.fuel.min_takeoff;assert.equal(view(parseSimBrief(missing)).plan,null);
 const d=parseSimBrief(raw());const r=d.cruiseResearch.byAntiIce.off.economy.results.find(r=>r.regime==='RCP');
 r.arrivalFuelLb=1;assert.equal(view(d).plan,null);
 r.arrivalFuelLb=1200;r.average=null;assert.equal(view(d).plan,null);
});
