import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {createRcpPrototype} from "./rcp-prototype.mjs";
function runTests(create,raw,policy,chart){
 const m=create(raw,policy),tests=[];const check=(name,f)=>{try{f();tests.push({name,pass:true})}catch(e){tests.push({name,pass:false,error:String(e)})}};
 const assert=(x,msg="assertion failed")=>{if(!x)throw Error(msg)}, near=(a,b,t=1e-8)=>assert(Number.isFinite(a)&&Math.abs(a-b)<=t,`${a} != ${b} ± ${t}`);
 const p=(t,w,h,extra={})=>m.point({isaDeviationC:t,weightLb:w,altitudeFt:h,...extra});
 const q=new Set(policy.quarantined.map(x=>x.key));
 check("all 617 candidate nodes exact; all 11 flagged nodes rejected",()=>{
  let good=0,bad=0;
  for(const t of raw.tables)for(const r of t.rows)for(const [i,v] of r.slice(3).entries()){
   if(!v)continue;const k=`${t.isaDeviationC}/${t.weightsLb[i]}/${r[0]}`,a=p(t.isaDeviationC,t.weightsLb[i],r[0]);
   if(q.has(k)){assert(a.status==="NOT_EVALUATED",k);bad++;continue}
   assert(a.status==="RESEARCH_ESTIMATE",k);[a.torquePercent,a.totalFuelFlowLbH,a.iasKt,a.tasKt].forEach((x,j)=>near(x,v[j]));assert(a.vertices.length===1);good++;
  }assert(good===617&&bad===11);
 });
 check("eight-corner trilinear manual midpoint",()=>{const a=p(15,13750,17000);assert(a.vertices.length===8);const corners=[];for(const t of [10,20])for(const w of [13000,14500])for(const h of [16000,18000])corners.push(p(t,w,h));for(const k of ["torquePercent","totalFuelFlowLbH","iasKt","tasKt"])near(a[k],corners.reduce((s,c)=>s+c[k],0)/8);near(a.vertices.reduce((s,c)=>s+c.coefficient,0),1)});
 check("irregular ISA and weight coefficients",()=>{const a=p(34,14000,14000);assert(a.status==="RESEARCH_ESTIMATE");near(a.vertices.find(v=>v.key==="37/14500/14000").coefficient,4/7*2/3)});
 for(const [n,t,w,h,reason] of [["low weight",0,10999,20000,"OUTSIDE_GRID_OR_INVALID_INPUT"],["high weight",0,14501,20000,"OUTSIDE_GRID_OR_INVALID_INPUT"],["cold extrapolation",-31,12500,20000,"OUTSIDE_GRID_OR_INVALID_INPUT"],["hot extrapolation",38,12500,20000,"OUTSIDE_GRID_OR_INVALID_INPUT"],["negative altitude",0,12500,-1,"OUTSIDE_GRID_OR_INVALID_INPUT"],["high altitude",0,12500,42000,"OUTSIDE_GRID_OR_INVALID_INPUT"],["blank source cell",-20,14500,41000,"MISSING_VERTEX"],["missing interior vertex",-20,14000,40000,"MISSING_VERTEX"],["quarantine interpolation",37,12500,2000,"QUARANTINED_VERTEX"],["quarantine adjacent altitude",0,13000,19000,"QUARANTINED_VERTEX"],["transition",0,12500,11000,"POWER_TRANSITION_UNRESOLVED"],["cold edge",-25,12000,32000,"COLD_EDGE_UNRESOLVED"],["NaN",NaN,12000,20000,"OUTSIDE_GRID_OR_INVALID_INPUT"],["numeric strings",0,"12000",20000,"OUTSIDE_GRID_OR_INVALID_INPUT"]])check(n,()=>assert(p(t,w,h).reason===reason,JSON.stringify(p(t,w,h))));
 check("exact boundary nodes need no rejected neighbors",()=>{assert(p(0,12000,18000).status==="RESEARCH_ESTIMATE");assert(p(0,12000,10000).status==="RESEARCH_ESTIMATE");assert(p(0,12000,12000).status==="RESEARCH_ESTIMATE")});
 check("cold FL200 chart cross-check correctly blocked",()=>assert(p(-30,12500,20000).reason==="QUARANTINED_VERTEX"));
 for(const [t,i] of [[0,1],[37,2]])check(`chart cross-check ISA ${t}`,()=>{const row=chart.rows.find(r=>r.pressureAltitudeFt===20000);near(p(t,12500,20000).tasKt,row.recalibratedTasKt[i],2)});
 check("anti-ice relative torque and fuel, separate TAS penalty and IAS unknown",()=>{const b=p(0,12000,20000),a=p(0,12000,20000,{antiIce:"on"}),c=p(0,12000,20000,{antiIce:"on",iceAccumulation:"normal"});near(a.torquePercent,.8*b.torquePercent);near(a.totalFuelFlowLbH,.9*b.totalFuelFlowLbH);near(a.tasKt,b.tasKt-35);near(c.tasKt,b.tasKt-75);assert(a.iasKt===null&&c.iasKt===null)});
 check("ice with anti-ice off and invalid flags refused",()=>{assert(p(0,12000,20000,{iceAccumulation:"normal"}).reason==="ICE_CONFIGURATION_UNMODELED");assert(p(0,12000,20000,{antiIce:true}).reason==="INVALID_ICE_STATE")});
 check("wind vector tail/head/cross",()=>{near(m.groundSpeed(300,0,180,50),350);near(m.groundSpeed(300,0,0,50),250);near(m.groundSpeed(300,0,90,100),Math.sqrt(80000));assert(m.groundSpeed(300,0,90,300)===null);assert(m.groundSpeed(300,0,0,300)===null)});
 const level={kind:"level",altitudeFt:22000,isaDeviationC:10,distanceNm:300,trackTrue:0,windFrom:180,windKt:20};
 const route={zeroFuelWeightLb:11500,tocFuelLb:2500,descentFuelLb:150,minimumArrivalFuelLb:500,legs:[level]};
 check("midpoint integration conservation and reserve",()=>{const x=m.project(route);assert(x.status==="RESEARCH_ESTIMATE",JSON.stringify(x));near(x.arrivalFuelLb,2500-x.levelBurnLb-150);near(x.todWeightLb,14000-x.levelBurnLb);near(x.reserveMarginLb,x.arrivalFuelLb-500);near(x.levelDistanceNm,300);assert(x.reserveStatus==="MEETS_INPUT_MINIMUM")});
 check("step convergence 10 / 5 / 1 NM",()=>{const a=m.project(route),b=m.project({...route,maxStepNm:5}),c=m.project({...route,maxStepNm:1});near(a.levelBurnLb,c.levelBurnLb,.1);near(b.levelBurnLb,c.levelBurnLb,.1);near(a.levelHours,c.levelHours,.0001)});
 check("transition accounting and explicit altitude changes",()=>{const x=m.project({...route,legs:[{...level,distanceNm:100},{kind:"transition",fuelLb:40,hours:.1,toAltitudeFt:24000},{...level,altitudeFt:24000,distanceNm:100}]});assert(x.status==="RESEARCH_ESTIMATE");near(x.transitionBurnLb,40);near(x.transitionHours,.1);near(x.arrivalFuelLb,2500-x.levelBurnLb-40-150);assert(m.project({...route,legs:[level,{...level,altitudeFt:24000}]}).reason==="TRANSITION_REQUIRED")});
 check("reserve shortfall explicit, no hidden reserve addition",()=>{const x=m.project({...route,minimumArrivalFuelLb:2400});assert(x.status==="RESEARCH_ESTIMATE"&&x.reserveStatus==="BELOW_INPUT_MINIMUM")});
 check("route stops at rejected vertex, no global projection",()=>{const x=m.project({...route,zeroFuelWeightLb:11000,tocFuelLb:2000,legs:[{...level,altitudeFt:18000,isaDeviationC:0}]});assert(x.status==="NOT_EVALUATED"&&x.reason==="QUARANTINED_VERTEX"&&!Object.hasOwn(x,"arrivalFuelLb"))});
 check("fuel exhaustion in descent",()=>assert(m.project({...route,descentFuelLb:2500}).reason==="FUEL_EXHAUSTED_DURING_DESCENT"));
 check("GS invalid blocks route",()=>assert(m.project({...route,legs:[{...level,windFrom:0,windKt:500}]}).reason==="WIND_OR_GS_INVALID"));
 check("input immutability",()=>{const before=JSON.stringify(route);m.project(route);assert(before===JSON.stringify(route))});
 check("invalid dataset policy fails closed",()=>{let threw=false;try{create(raw,{...policy,prototypeCandidateKeys:policy.prototypeCandidateKeys.slice(1)})}catch{threw=true}assert(threw)});
 check("constant local fields synthetic exact analytical solution",()=>{const copy=JSON.parse(JSON.stringify(raw));for(const t of copy.tables)for(const r of t.rows)for(const v of r.slice(3))if(v){v[0]=75;v[1]=800;v[2]=220;v[3]=300}const s=create(copy,policy),x=s.project(route);assert(x.status==="RESEARCH_ESTIMATE");near(x.levelHours,300/320);near(x.levelBurnLb,750);near(x.arrivalFuelLb,1600)});
 check("starting weight interpolation touching quarantined vertex fails closed",()=>{const x=m.project({zeroFuelWeightLb:10000,tocFuelLb:3500,descentFuelLb:0,minimumArrivalFuelLb:0,legs:[{kind:"level",altitudeFt:18000,isaDeviationC:0,distanceNm:10,trackTrue:0,windFrom:0,windKt:0}]});assert(x.status==="NOT_EVALUATED"&&x.reason==="QUARANTINED_VERTEX")});
 const examples={point:p(15,13750,17000),cruise:m.project(route),convergence:[10,5,1].map(maxStepNm=>{const x=m.project({...route,maxStepNm});return {maxStepNm,burnLb:x.levelBurnLb,hours:x.levelHours}}),chart:[-30,0,37].map(t=>({isa:t,result:p(t,12500,20000)}))};
 return {tests,passed:tests.filter(t=>t.pass).length,failed:tests.filter(t=>!t.pass).length,examples};
}
const load=name=>JSON.parse(readFileSync(new URL(name,import.meta.url),"utf8"));
const rawBytes=readFileSync(new URL("./rcp-raw.json",import.meta.url));
const policy=load("./rcp-validated.json");
const hash=createHash("sha1").update(`blob ${rawBytes.length}\0`).update(rawBytes).digest("hex");
if(hash!==policy.rawGitBlob)throw Error("raw Git blob mismatch");
const result=runTests(createRcpPrototype,JSON.parse(rawBytes),policy,load("./rcp-speed-profile.json"));
console.log(JSON.stringify(result,null,2));
if(result.failed)process.exitCode=1;
