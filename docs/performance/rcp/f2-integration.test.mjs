import {readFileSync} from "node:fs";
import {createRcpPrototype} from "./rcp-prototype.mjs";
import {createCruiseComparator} from "./cruise-comparator.mjs";
import {createResearchPayload} from "./cruise-research-payload.mjs";
import {projectSimBriefCruise} from "../../../data-card/cruise.js";
import {cruiseComparisonView} from "../../../data-card/cruise-comparison.js";
function integrationTests(rcp,cmp,projectMnop,payload,view){
 const tests=[];const check=(name,f)=>{try{f();tests.push({name,pass:true})}catch(e){tests.push({name,pass:false,error:String(e)})}},assert=(v,m="assertion failed")=>{if(!v)throw Error(m)},near=(x,y,t=1e-7)=>assert(Number.isFinite(x)&&Math.abs(x-y)<=t,`${x} != ${y}`),clone=x=>JSON.parse(JSON.stringify(x));
 const fixture=()=>({aircraft:{icaocode:"STAR"},params:{units:"LBS"},weights:{est_zfw:11500,est_tow:14200},fuel:{plan_takeoff:2700,plan_landing:1400,enroute_burn:1300,min_takeoff:1800,extra_optional:900},times:{est_time_enroute:4800},navlog:{fix:[{ident:"TOC",type:"ltlg",altitude_feet:22000,fuel_plan_onboard:2500,time_total:600},{ident:"TOD",type:"ltlg",stage:"CRZ",altitude_feet:22000,distance:300,time_leg:3600,time_total:4200,fuel_plan_onboard:1550,oat_isa_dev:0,track_true:0,wind_dir:180,wind_spd:20}]}});
 const f=fixture(),b=projectMnop(f),p=payload(f,cmp),v=(extra={})=>view({basePlan:b,research:p,hasRoute:true,...extra});
 check("minimum reconciled with server v17",()=>{near(b.minimumArrivalFuelLb,500);near(b.vsPlanLb,b.arrivalFuelLb-500)});
 check("missing or inconsistent minimum remains null",()=>{for(const mut of [x=>delete x.fuel.min_takeoff,x=>x.fuel.extra_optional=800]){const x=fixture();mut(x);assert(projectMnop(x).minimumArrivalFuelLb===null);assert(payload(x,cmp).minimumArrivalFuelLb===null)}});
 check("payload produces independent min and four projections",()=>{near(p.minimumArrivalFuelLb,500);for(const a of ["on","off"])for(const o of ["economy","speed"])assert(p.byAntiIce[a][o].status==="RESEARCH_COMPARISON")});
 check("RCP averages time weighted, consistent fuel and distance",()=>{const r=p.byAntiIce.off.economy.results[1];assert(r.levels.length===1);const l=r.levels[0];near(r.average.gs,300/l.timeHours);near(r.average.fuelFlow,r.levelBurnLb/l.timeHours);near(r.average.gs-r.average.tas,20);near(r.average.torque,89);near(r.average.isa,0);near(r.average.ias,l.average.ias)});
 check("anti-ice IAS not invented",()=>{assert(p.byAntiIce.on.economy.results[1].average.ias===null)});
 check("multilevel RCP aggregates conserve burn and time",()=>{const x=fixture(),[toc,tod]=x.navlog.fix;x.navlog.fix=[toc,{...tod,ident:"A",distance:100,time_leg:1200,time_total:1800,fuel_plan_onboard:2200},{...tod,ident:"B",stage:"CLB",altitude_feet:24000,distance:10,time_leg:120,time_total:1920,fuel_plan_onboard:2160},{...tod,altitude_feet:24000,distance:190,time_leg:2280}];const r=payload(x,cmp).byAntiIce.off.economy.results[1];assert(r.levels.length===2);near(r.levels.reduce((a,l)=>a+l.burnLb,0),r.levelBurnLb);near(r.levels.reduce((a,l)=>a+l.distanceNm,0),290);near(r.average.tas,r.levels.reduce((a,l)=>a+l.average.tas*l.timeHours,0)/r.levels.reduce((a,l)=>a+l.timeHours,0));assert(r.primaryLevelFt===24000)});
 check("legacy uplink shows MNOP nominal and RCP locked",()=>{const x=v({research:null});assert(x.modes[0].status==="RESEARCH_ESTIMATE"&&x.modes[1].status==="NOT_EVALUATED"&&!x.rcpSelectable&&x.suggestedMode===null)});
 check("research preferences never select or suggest RCP",()=>{assert(v().researchPreference==="MNOP");const x=v({objective:"speed"});assert(x.researchPreference==="RCP"&&x.activeMode==="MNOP"&&!x.rcpSelectable&&x.suggestedMode===null)});
 check("no route clears stale results",()=>{const x=v({hasRoute:false});assert(x.modes.every(r=>r.status==="NOT_EVALUATED")&&!x.researchAvailable)});
 check("unknown minimum suppresses preference",()=>{const x=fixture();delete x.fuel.min_takeoff;const a=view({hasRoute:true,basePlan:projectMnop(x),research:payload(x,cmp)});assert(a.researchPreference===null&&a.minimumArrivalFuelLb===null)});
 check("bad payload and attempted approval fail closed",()=>{for(const bad of [{...p,schemaVersion:2},{...p,rcpApproved:true},{...p,basis:"APPROVED"}])assert(!v({research:bad}).researchAvailable);const q=clone(p);q.byAntiIce.off.economy.results[1].arrivalFuelLb="1000";assert(!v({research:q}).researchAvailable)});
 check("mismatched minimum rejects comparison",()=>{const q=clone(p);q.byAntiIce.off.economy.minimumArrivalFuelLb=800;assert(!v({research:q}).researchAvailable)});
 check("payload leaves raw untouched",()=>{const before=JSON.stringify(f);payload(f,cmp);assert(before===JSON.stringify(f))});
 return {tests,passed:tests.filter(t=>t.pass).length,failed:tests.filter(t=>!t.pass).length,example:p.byAntiIce.off.economy.results[1]};
}
const load=n=>JSON.parse(readFileSync(new URL(n,import.meta.url),"utf8"));
const rcp=createRcpPrototype(load("./rcp-raw.json"),load("./rcp-validated.json"));
const r=integrationTests(rcp,createCruiseComparator(rcp,projectSimBriefCruise),projectSimBriefCruise,createResearchPayload,cruiseComparisonView);console.log(JSON.stringify(r,null,2));if(r.failed)process.exitCode=1;
