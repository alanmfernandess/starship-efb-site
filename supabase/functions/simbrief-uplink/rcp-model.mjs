// RCP kernel shared by the uplink candidate and regression suite.
// The mathematical model and exclusions are unchanged. Qualification is an independent input.
export function createRcpPrototype(raw,policy){
 return createModel(raw,policy,false);
}
export function createQualifiedRcpModel(raw,policy){
 return createModel(raw,policy,true);
}
function createModel(raw,policy,qualified){
 const H=[0,2000,4000,6000,8000,10000,12000,14000,16000,18000,20000,22000,24000,26000,28000,29000,31000,33000,35000,37000,39000,41000],W=[11000,12000,13000,14500],T=[-30,-20,-10,0,10,20,30,37];
 const finite=Number.isFinite, key=(t,w,h)=>`${t}/${w}/${h}`,bad=(reason,detail={})=>({status:"NOT_EVALUATED",reason,...detail});
 const nodes=new Map(), blocked=new Set(policy.quarantined.map(x=>x.key)),candidates=new Set(policy.prototypeCandidateKeys),groups=new Set();
 if(raw.regime!=="RCP"||raw.rpm!==1600||raw.tables.length!==16||!Array.isArray(policy.approvedPoints))throw Error("Unexpected RCP data policy");
 if(qualified){
  if(policy.status!=="APPROVED_FOR_RUNTIME"||typeof policy.releaseVersion!=="string"||!policy.releaseVersion.trim()||
   !policy.approvedPoints.length||new Set(policy.approvedPoints).size!==policy.approvedPoints.length||
   policy.approvedPoints.some(k=>!candidates.has(k)||blocked.has(k)))throw Error("RCP DATA NOT APPROVED");
 }else if(policy.status!=="NOT_APPROVED_FOR_RUNTIME"||policy.approvedPoints.length!==0)throw Error("Unexpected research data policy");
 const allowed=qualified?new Set(policy.approvedPoints):candidates;
 for(const table of raw.tables)for(const [i,w] of table.weightsLb.entries()){
  const t=table.isaDeviationC,g=`${t}/${w}`;
  if(!T.includes(t)||!W.includes(w)||groups.has(g))throw Error("Invalid group");
  groups.add(g);
  for(const [j,row] of table.rows.entries()){
   const h=row[0],v=row[3+i],k=key(t,w,h);
   if(h!==H[j])throw Error("Invalid altitude grid");
   if(v===null)continue;
   if(nodes.has(k)||!Array.isArray(v)||v.length!==4||v.some(x=>!finite(x)||x<=0)||v[0]>100)throw Error("Invalid node");
   nodes.set(k,v.slice());
  }
 }
 if(nodes.size!==628||groups.size!==32||blocked.size!==11||candidates.size!==617||[...nodes.keys()].some(k=>blocked.has(k)===candidates.has(k))||[...blocked,...candidates].some(k=>!nodes.has(k)))throw Error("Policy does not partition data");
 function bracket(grid,x){
  if(!finite(x)||x<grid[0]||x>grid.at(-1))return null;
  const j=grid.findIndex(y=>y>=x);
  if(grid[j]===x)return [[x,1]];
  const a=grid[j-1],b=grid[j],f=(x-a)/(b-a);
  return [[a,1-f],[b,f]];
 }
 function point(input={}){
  if(!input||typeof input!=="object")return bad("INVALID_INPUT");
  const {altitudeFt:h,weightLb:w,isaDeviationC:t,antiIce="off",iceAccumulation="none"}=input;
  if(!["off","on"].includes(antiIce)||!["none","normal"].includes(iceAccumulation))return bad("INVALID_ICE_STATE");
  // Model the documented normal-ice penalty separately. Avoid extrapolating to ice with anti-ice off.
  if(iceAccumulation==="normal"&&antiIce!=="on")return bad("ICE_CONFIGURATION_UNMODELED");
  const hb=bracket(H,h),wb=bracket(W,w),tb=bracket(T,t);
  if(!hb||!wb||!tb)return bad("OUTSIDE_GRID_OR_INVALID_INPUT");
  if(h>10000&&h<12000)return bad("POWER_TRANSITION_UNRESOLVED");
  if(h>31000&&tb.some(([x])=>x===-30))return bad("COLD_EDGE_UNRESOLVED");
  const v=[0,0,0,0],vertices=[];
  for(const [ti,tf] of tb)for(const [wi,wf] of wb)for(const [hi,hf] of hb){
   const k=key(ti,wi,hi),n=nodes.get(k);
   if(!n)return bad("MISSING_VERTEX",{vertex:k});
   if(!allowed.has(k))return bad(blocked.has(k)?"QUARANTINED_VERTEX":"UNQUALIFIED_VERTEX",{vertex:k});
   const f=tf*wf*hf;
   for(let i=0;i<4;i++)v[i]+=f*n[i];
   vertices.push({key:k,coefficient:f});
  }
  const ai=antiIce==="on",iced=iceAccumulation==="normal",tas=v[3]-(ai?35:0)-(iced?40:0);
  if(tas<=0)return bad("NONPOSITIVE_TAS");
  return {status:"RESEARCH_ESTIMATE",regime:"RCP",rpm:1600,torquePercent:v[0]*(ai?.8:1),totalFuelFlowLbH:v[1]*(ai?.9:1),fuelFlowPerEngineLbH:v[1]*(ai?.9:1)/2,iasKt:ai||iced?null:v[2],tasKt:tas,baselineIasKt:v[2],antiIce,iceAccumulation,vertices};
 }
 function groundSpeed(tas,track,from,wind){
  if(![tas,track,from,wind].every(finite)||tas<=0||track<0||track>360||from<0||from>360||wind<0)return null;
  const theta=(from-track)*Math.PI/180,cross=wind*Math.sin(theta);
  if(Math.abs(cross)>=tas)return null;
  const gs=Math.sqrt(tas**2-cross**2)-wind*Math.cos(theta);
  return gs>0?gs:null;
 }
 // Explicit research inputs in lb, nm, hours, true degrees. Not an OFP parser.
 function project(input={}){
  if(!input||typeof input!=="object")return bad("INVALID_ROUTE");
  const {zeroFuelWeightLb:z,tocFuelLb:f,descentFuelLb:d,minimumArrivalFuelLb:min,legs,maxStepNm=10}=input;
  if(![z,f,d,min,maxStepNm].every(finite)||z<=0||f<=0||d<0||min<0||maxStepNm<.1||maxStepNm>10||!Array.isArray(legs)||!legs.length||legs.length>1000)return bad("INVALID_ROUTE");
  let weight=z+f,levelBurn=0,transitionBurn=0,levelHours=0,transitionHours=0,distance=0,steps=0;
  const byLevel=new Map();
  const newIntegral=()=>({hours:0,distanceNm:0,burnLb:0,tasHours:0,torqueHours:0,isaHours:0,iasHours:0,iasKnown:true});
  const total=newIntegral();
  function accumulate(o,m,leg,dt,ds,burn){o.hours+=dt;o.distanceNm+=ds;o.burnLb+=burn;o.tasHours+=m.tasKt*dt;o.torqueHours+=m.torquePercent*dt;o.isaHours+=leg.isaDeviationC*dt;if(m.iasKt===null)o.iasKnown=false;else o.iasHours+=m.iasKt*dt;}
  function average(o){return {gs:o.distanceNm/o.hours,fuelFlow:o.burnLb/o.hours,tas:o.tasHours/o.hours,torque:o.torqueHours/o.hours,isa:o.isaHours/o.hours,ias:o.iasKnown?o.iasHours/o.hours:null};}
  let previousAltitude=input.tocAltitudeFt??null;
  if(previousAltitude!==null&&(!finite(previousAltitude)||previousAltitude<0||previousAltitude>41000))return bad("INVALID_TOC_ALTITUDE");
  const partial=(reason,index,detail={})=>bad(reason,{legIndex:index,partial:{distanceNm:distance,levelBurnLb:levelBurn,transitionBurnLb:transitionBurn,levelHours,transitionHours,weightLb:weight},...detail});
  for(const [i,leg] of legs.entries()){
   if(!leg||typeof leg!=="object")return partial("INVALID_LEG",i);
   if(leg.kind==="transition"){
    if(![leg.fuelLb,leg.hours,leg.toAltitudeFt].every(finite)||leg.fuelLb<0||leg.hours<0||leg.toAltitudeFt<0||leg.toAltitudeFt>41000||previousAltitude===null)return partial("INVALID_TRANSITION",i);
    if(weight-leg.fuelLb<=z)return partial("FUEL_EXHAUSTED",i);
    weight-=leg.fuelLb;transitionBurn+=leg.fuelLb;transitionHours+=leg.hours;previousAltitude=leg.toAltitudeFt;continue;
   }
   if(leg.kind!=="level"||!finite(leg.distanceNm)||leg.distanceNm<=0||leg.distanceNm>2000||!finite(leg.altitudeFt))return partial("INVALID_LEG",i);
   if(previousAltitude!==null&&previousAltitude!==leg.altitudeFt)return partial("TRANSITION_REQUIRED",i);
   previousAltitude=leg.altitudeFt;
   const n=Math.ceil(leg.distanceNm/maxStepNm),ds=leg.distanceNm/n;
   if(steps+n>100000)return partial("STEP_BUDGET",i);
   function sample(w){
    const p=point({...leg,weightLb:w});
    if(p.status!=="RESEARCH_ESTIMATE")return p;
    const gs=groundSpeed(p.tasKt,leg.trackTrue,leg.windFrom,leg.windKt);
    return gs===null?bad("WIND_OR_GS_INVALID"):{...p,gs};
   }
   for(let k=0;k<n;k++){
    const a=sample(weight);
    if(a.status!=="RESEARCH_ESTIMATE")return partial(a.reason,i,{sample:"start",vertex:a.vertex});
    const midWeight=weight-a.totalFuelFlowLbH*ds/a.gs/2;
    if(midWeight<=z)return partial("FUEL_EXHAUSTED",i);
    const m=sample(midWeight);
    if(m.status!=="RESEARCH_ESTIMATE")return partial(m.reason,i,{sample:"midpoint",vertex:m.vertex});
    const dt=ds/m.gs,burn=dt*m.totalFuelFlowLbH,endWeight=weight-burn;
    if(![dt,burn,endWeight].every(finite)||endWeight<=z)return partial("FUEL_EXHAUSTED",i);
    // Check every weight-grid boundary across the entire sampled interval, even for very low GS.
    const low=Math.min(midWeight,endWeight);
    const checkpoints=[endWeight,...W.filter(w=>w>low&&w<weight)];
    for(const w of checkpoints){
     const b=sample(w);
     if(b.status!=="RESEARCH_ESTIMATE")return partial(b.reason,i,{sample:"weight_path",vertex:b.vertex});
    }
    if(!byLevel.has(leg.altitudeFt))byLevel.set(leg.altitudeFt,newIntegral());
    accumulate(total,m,leg,dt,ds,burn);accumulate(byLevel.get(leg.altitudeFt),m,leg,dt,ds,burn);
    weight=endWeight;levelBurn+=burn;levelHours+=dt;distance+=ds;steps++;
   }
  }
  if(!steps)return bad("NO_LEVEL_CRUISE");
  const arrivalFuel=weight-z-d;
  if(arrivalFuel<0)return partial("FUEL_EXHAUSTED_DURING_DESCENT",legs.length);
  const levels=[...byLevel].map(([altitudeFt,o])=>({altitudeFt,average:average(o),timeHours:o.hours,distanceNm:o.distanceNm,burnLb:o.burnLb}));
  const primaryLevelFt=levels.reduce((a,b)=>b.timeHours>a.timeHours?b:a).altitudeFt;
  return {status:"RESEARCH_ESTIMATE",regime:"RCP",average:average(total),levels,primaryLevelFt,levelDistanceNm:distance,levelBurnLb:levelBurn,transitionBurnLb:transitionBurn,levelHours,transitionHours,tocToTodHours:levelHours+transitionHours,todWeightLb:weight,arrivalFuelLb:arrivalFuel,minimumArrivalFuelLb:min,reserveMarginLb:arrivalFuel-min,reserveStatus:arrivalFuel>=min?"MEETS_INPUT_MINIMUM":"BELOW_INPUT_MINIMUM",steps};
 }
 return {point,groundSpeed,project};
}
