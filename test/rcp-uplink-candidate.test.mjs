import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {handleUplink} from '../supabase/functions/simbrief-uplink/uplink.mjs';
import {parseSimBrief} from '../supabase/functions/simbrief-uplink/simbrief.mjs';
import {createQualifiedRcpModel} from '../supabase/functions/simbrief-uplink/rcp-model.mjs';
import {projectSimBriefCruise} from '../data-card/cruise.js';
import {cruiseComparisonView,qualifiedRcpView} from '../data-card/cruise-comparison.js';
import {createRcpComparisonBuilder} from '../supabase/functions/simbrief-uplink/rcp-uplink.mjs';

const base=new URL('../supabase/functions/simbrief-uplink/data/',import.meta.url);
const rawBytes=readFileSync(new URL('rcp-raw.json',base));
const raw=JSON.parse(rawBytes),policy=JSON.parse(readFileSync(new URL('rcp-validated.json',base)));
function fixture(){
 return {aircraft:{icaocode:'STAR',reg:'NDEMO'},params:{units:'LBS',time_generated:Math.floor(Date.now()/1000)},
 origin:{icao_code:'KSEA'},destination:{icao_code:'KPDX'},
 weights:{est_zfw:11500,est_tow:14200,est_ldw:12900,max_tow:14900,max_ldw:14500},
 fuel:{plan_takeoff:2700,plan_landing:1400,enroute_burn:1300,min_takeoff:1800,extra_optional:900,plan_ramp:2750,taxi:50,max_tanks:4000},
 times:{est_time_enroute:4800},navlog:{fix:[{ident:'TOC',type:'ltlg',altitude_feet:22000,fuel_plan_onboard:2500,time_total:600},
 {ident:'TOD',type:'ltlg',stage:'CRZ',altitude_feet:22000,distance:300,time_leg:3600,time_total:4200,fuel_plan_onboard:1550,oat_isa_dev:0,track_true:0,wind_dir:180,wind_spd:20}]}};
}
test('RCP candidate bundles exact existing dataset and unapproved policy',()=>{
 const expected=readFileSync(new URL('../docs/performance/rcp/rcp-raw.json',import.meta.url));
 const originalPolicy=readFileSync(new URL('../docs/performance/rcp/rcp-validated.json',import.meta.url));
 assert.deepEqual(rawBytes,expected);
 assert.deepEqual(readFileSync(new URL('rcp-validated.json',base)),originalPolicy);
 assert.equal(createHash('sha1').update('blob '+rawBytes.length+'\0').update(rawBytes).digest('hex'),policy.rawGitBlob);
 assert.throws(()=>createQualifiedRcpModel(raw,policy),/RCP DATA NOT APPROVED/);
});
test('qualified model only uses explicitly approved nonquarantined vertices (synthetic approval fixture)',()=>{
 const approved={...policy,status:'APPROVED_FOR_RUNTIME',releaseVersion:'TEST_ONLY',approvedPoints:['0/12000/22000']};
 const model=createQualifiedRcpModel(raw,approved);
 const point=(weightLb,altitudeFt=22000)=>model.point({weightLb,altitudeFt,isaDeviationC:0});
 assert.equal(point(12000).status,'RESEARCH_ESTIMATE');
 assert.equal(point(12500).reason,'UNQUALIFIED_VERTEX');
 assert.equal(point(12000,24000).reason,'UNQUALIFIED_VERTEX');
 assert.throws(()=>createQualifiedRcpModel(raw,{...approved,approvedPoints:['0/13000/18000']}),/RCP DATA NOT APPROVED/);
});
test('actual uplink handler returns RCP comparison from SimBrief JSON and unchanged MNOP projections',async()=>{
 const ofp=fixture(),before=JSON.stringify(ofp),original=globalThis.fetch;
 let calls=0;
 try{
  globalThis.fetch=async url=>{calls++;assert.equal(new URL(url).searchParams.get('json'),'1');return Response.json(ofp);};
  const response=await handleUplink(new Request('https://fixture.invalid',{method:'POST',body:JSON.stringify({pilotId:'12345'})}));
  assert.equal(response.status,200);const {ok,data}=await response.json();assert.equal(ok,true);assert.equal(calls,1);
  for(const antiIce of ['off','on']){
   assert.deepEqual(data.cruise[antiIce],projectSimBriefCruise(ofp,antiIce));
   const v=cruiseComparisonView({basePlan:data.cruise[antiIce],research:data.cruiseResearch,hasRoute:true,antiIce,objective:'speed'});
   assert.equal(v.researchAvailable,true);assert.equal(v.modes[1].status,'RESEARCH_ESTIMATE');
   assert.ok(v.modes[1].arrivalFuelLb>500);assert.equal(v.activeMode,'MNOP');assert.equal(v.rcpSelectable,false);
  }
  assert.equal(data.cruiseResearch.rcpApproved,false);assert.equal(JSON.stringify(ofp),before);
  assert.equal(Object.hasOwn(data,'navlog'),false);
 }finally{globalThis.fetch=original;}
});
test('RCP unavailable in excluded region or without minimum; legacy uplink stays valid',()=>{
 const a=fixture();a.navlog.fix.forEach(f=>f.altitude_feet=11000);
 const d=parseSimBrief(a);assert.equal(d.cruiseResearch.byAntiIce.off.economy.results[1].status,'NOT_EVALUATED');
 const b=fixture();delete b.fuel.min_takeoff;const e=parseSimBrief(b);
 assert.equal(e.cruiseResearch.minimumArrivalFuelLb,null);
 const v=cruiseComparisonView({basePlan:e.cruise.off,research:e.cruiseResearch,hasRoute:true});
 assert.equal(v.researchPreference,null);assert.equal(v.rcpSelectable,false);
});

test('qualified v2 uplink uses only approved vertices; F2 additionally requires current F6 capability',()=>{
 const ofp=fixture();
 const approved={...policy,status:'APPROVED_FOR_RUNTIME',releaseVersion:'TEST_ONLY',approvedPoints:policy.prototypeCandidateKeys};
 const payload=createRcpComparisonBuilder(raw,approved)(ofp);
 assert.equal(payload.schemaVersion,2);
 assert.equal(payload.basis,'QUALIFIED_NOMINAL');
 assert.equal(payload.releaseVersion,'TEST_ONLY');
 const basePlan=projectSimBriefCruise(ofp,'off');
 const context={book:'synthetic-book',generation:7};
 const capability={status:'READY',calibrationProtocol:2,tail:'NDEMO',flightId:payload.flightId,releaseVersion:'TEST_ONLY',...context};
 const options={basePlan,payload,hasRoute:true,tail:'NDEMO',flightId:payload.flightId,context,capability};
 const result=qualifiedRcpView(options);
 assert.equal(result.selectable,true);
 assert.equal(result.plan.regime,'RCP');
 assert.equal(result.plan.propellerRpm,1600);
 assert.equal(result.plan.suggestedBlockFuelLb,null);
 assert.equal(result.plan.releaseVersion,'TEST_ONLY');
 for(const stale of [null,{...capability,calibrationProtocol:1},{...capability,releaseVersion:'OLD'},{...capability,generation:6},{...capability,book:'other'},{...capability,tail:'OTHER'},{...capability,flightId:'other'}]){
  const rejected=qualifiedRcpView({...options,capability:stale});
  assert.equal(rejected.selectable,false);assert.equal(rejected.plan,null);
 }
 for(const bad of [{...payload,schemaVersion:1},{...payload,rcpApproved:false},{...payload,flightId:'other'},{...payload,minimumArrivalFuelLb:123}]){
  assert.equal(qualifiedRcpView({...options,payload:bad}).plan,null);
 }
 assert.equal(qualifiedRcpView({...options,payload:createRcpComparisonBuilder(raw,policy)(ofp)}).plan,null);
 assert.equal(qualifiedRcpView({...options,hasRoute:false}).plan,null);
 const outside=fixture();outside.navlog.fix.forEach(f=>f.altitude_feet=11000);
 const excluded=createRcpComparisonBuilder(raw,approved)(outside);
 assert.equal(qualifiedRcpView({...options,payload:excluded}).plan,null);
});
