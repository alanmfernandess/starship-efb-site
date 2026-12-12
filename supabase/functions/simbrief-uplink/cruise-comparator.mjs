// Shared nominal comparator. Does not persist data or authorize regime selection.
export function createCruiseComparator(rcp, projectMnop){
 const bad=(reason,detail={})=>({status:"NOT_EVALUATED",reason,...detail});
 const finite=Number.isFinite, number=x=>typeof x==="number"&&finite(x)?x:typeof x==="string"&&/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(x.trim())&&finite(Number(x))?Number(x):NaN;
 const sec=x=>Number.isSafeInteger(x)&&x>=0;
 function adapt(raw,options={}){
  if(!raw||typeof raw!=="object"||!options||typeof options!=="object")return bad("INVALID_INPUT");
  const {minimumArrivalFuelLb:min=null,antiIce="off",objective="economy",iceAccumulation="none"}=options;
  if(!["economy","speed"].includes(objective)||!["off","on"].includes(antiIce)||iceAccumulation!=="none"||(min!==null&&(!finite(min)||min<0)))return bad("INVALID_OR_UNSUPPORTED_OPTIONS");
  if(String(raw.aircraft?.icaocode??"").trim().toUpperCase()!=="STAR")return bad("AIRCRAFT_MISMATCH");
  const units=String(raw.params?.units??"").toUpperCase(),factor=["KG","KGS"].includes(units)?1/.45359237:["LB","LBS"].includes(units)?1:NaN;
  if(!finite(factor))return bad("UNKNOWN_MASS_UNITS");
  const mass=v=>number(v)*factor;
  const z=mass(raw.weights?.est_zfw),tow=mass(raw.weights?.est_tow),takeoff=mass(raw.fuel?.plan_takeoff),arrival=mass(raw.fuel?.plan_landing),trip=mass(raw.fuel?.enroute_burn);
  if(![z,tow,takeoff,arrival,trip].every(finite)||z<=0||takeoff<=0||trip<=0||arrival<0||Math.abs(tow-z-takeoff)>5||Math.abs(takeoff-trip-arrival)>5)return bad("OFP_MASS_BALANCE");
  const fixes=Array.isArray(raw.navlog)?raw.navlog:raw.navlog?.fix;
  if(!Array.isArray(fixes)||fixes.length>1000||fixes.some(f=>!f||typeof f!=="object"))return bad("INVALID_NAVLOG");
  const tocs=fixes.map((f,i)=>f.ident==="TOC"&&f.type==="ltlg"?i:-1).filter(i=>i>=0),tods=fixes.map((f,i)=>f.ident==="TOD"&&f.type==="ltlg"?i:-1).filter(i=>i>=0);
  if(tocs.length!==1||tods.length!==1||tods[0]<=tocs[0])return bad("AMBIGUOUS_CRUISE_MARKERS");
  const toc=tocs[0],tod=tods[0],tocFuel=mass(fixes[toc].fuel_plan_onboard),todFuel=mass(fixes[tod].fuel_plan_onboard),tocAltitude=number(fixes[toc].altitude_feet);
  if(![tocFuel,todFuel,tocAltitude].every(finite)||tocFuel>takeoff+5||tocFuel<=todFuel||todFuel<arrival||tocAltitude<0||tocAltitude>41000)return bad("OFP_PHASE_BALANCE");
  const plannedSeconds=number(raw.times?.est_time_enroute),tocSeconds=number(fixes[toc].time_total),todSeconds=number(fixes[tod].time_total);
  if(![plannedSeconds,tocSeconds,todSeconds].every(sec)||tocSeconds<=0||todSeconds<=tocSeconds||todSeconds>=plannedSeconds)return bad("OFP_PHASE_TIMES");
  let levelPlanSeconds=0,transitionSeconds=0,transitionBurn=0,levelDistance=0,levelPlanBurn=0;
  const legs=[];
  for(let i=toc+1;i<=tod;i++){
   const f=fixes[i],prev=fixes[i-1],h=number(f.altitude_feet),prevH=number(prev.altitude_feet),distance=number(f.distance),seconds=number(f.time_leg),before=mass(prev.fuel_plan_onboard),after=mass(f.fuel_plan_onboard);
   if(![h,prevH,distance,before,after].every(finite)||h<0||h>41000||prevH<0||prevH>41000||distance<0||distance>2000||!sec(seconds)||before<after||after<0||!["CLB","CRZ","DSC"].includes(f.stage))return bad("INVALID_OFP_LEG",{fixIndex:i});
   const burn=before-after;
   if(h!==prevH||f.stage!=="CRZ"){
    if(distance>0&&seconds===0)return bad("INVALID_TRANSITION_TIME",{fixIndex:i});
    legs.push({kind:"transition",fuelLb:burn,hours:seconds/3600,toAltitudeFt:h});transitionSeconds+=seconds;transitionBurn+=burn;
   }else if(distance>0){
    const t=number(f.oat_isa_dev),track=number(f.track_true),windFrom=number(f.wind_dir),windKt=number(f.wind_spd);
    if(seconds===0||![t,track,windFrom,windKt].every(finite)||track<0||track>360||windFrom<0||windFrom>360||windKt<0)return bad("INVALID_LEVEL_METEOROLOGY_OR_TIME",{fixIndex:i});
    legs.push({kind:"level",distanceNm:distance,altitudeFt:h,isaDeviationC:t,trackTrue:track,windFrom,windKt,antiIce,iceAccumulation:"none"});
    levelPlanSeconds+=seconds;levelDistance+=distance;levelPlanBurn+=burn;
   }else if(seconds!==0||burn!==0)return bad("ZERO_DISTANCE_LEG_WITH_ALLOWANCE",{fixIndex:i});
  }
  if(!legs.some(l=>l.kind==="level")||levelPlanSeconds+transitionSeconds!==todSeconds-tocSeconds)return bad("OFP_CRUISE_TIME_BALANCE");
  if(Math.abs(tocFuel-todFuel-levelPlanBurn-transitionBurn)>1e-6)return bad("OFP_CRUISE_FUEL_BALANCE");
  // Do not infer a reserve from planned landing fuel. No automatic factor or fuel uplift.
  return {status:"ADAPTED",units,objective,antiIce,minimumArrivalFuelLb:min,plan:{arrivalFuelLb:arrival,enrouteSeconds:plannedSeconds,levelPlanSeconds,levelDistanceNm:levelDistance,levelPlanBurnLb:levelPlanBurn,transitionSeconds,transitionBurnLb:transitionBurn,climbFuelLb:takeoff-tocFuel,descentFuelLb:todFuel-arrival,tocFuelLb:tocFuel,zeroFuelWeightLb:z,tocWeightLb:z+tocFuel},input:{zeroFuelWeightLb:z,tocFuelLb:tocFuel,descentFuelLb:todFuel-arrival,minimumArrivalFuelLb:min??0,tocAltitudeFt:tocAltitude,legs}};
 }
 function compare(raw,options={}){
  const a=adapt(raw,options);if(a.status!=="ADAPTED")return a;
  const {plan,minimumArrivalFuelLb:min,objective}=a;
  const classify=(regime,arrivalFuelLb,enrouteSeconds,levelBurnLb,levelSeconds,detail={})=>{
   if(![arrivalFuelLb,enrouteSeconds,levelBurnLb,levelSeconds].every(finite)||enrouteSeconds<=0||levelBurnLb<0||levelSeconds<=0)return {regime,...bad("INVALID_PROJECTION")};
   return {regime,status:"RESEARCH_ESTIMATE",arrivalFuelLb,enrouteSeconds,levelBurnLb,levelSeconds,vsPlanLb:arrivalFuelLb-plan.arrivalFuelLb,vsPlanSeconds:enrouteSeconds-plan.enrouteSeconds,reserveMarginLb:min===null?null:arrivalFuelLb-min,eligibility:arrivalFuelLb<0?"FUEL_SHORTFALL":min===null?"MINIMUM_UNKNOWN":arrivalFuelLb<min?"BELOW_INPUT_MINIMUM":"MEETS_INPUT_MINIMUM",...detail};
  };
  let m=projectMnop(raw,a.antiIce);
  const mnop=m?classify("MNOP",m.arrivalFuelLb,m.enrouteSeconds,m.cruiseBurnLb,m.phaseBasis?.cruise?.seconds,{average:m.average,levels:m.levels}):{regime:"MNOP",...bad("MNOP_PROJECTION_UNAVAILABLE")};
  // Existing MNOP time is rounded by production; match its precision for comparison.
  const r=rcp.project(a.input);
  const rcpResult=r.status==="RESEARCH_ESTIMATE"?classify("RCP",r.arrivalFuelLb,Math.round(plan.enrouteSeconds-plan.levelPlanSeconds+r.levelHours*3600),r.levelBurnLb,Math.round(r.levelHours*3600),{steps:r.steps,average:r.average,levels:r.levels,primaryLevelFt:r.primaryLevelFt}):{regime:"RCP",...r};
  const results=[mnop,rcpResult],eligible=results.filter(x=>x.eligibility==="MEETS_INPUT_MINIMUM");
  let recommendation={status:"NO_RECOMMENDATION",reason:min===null?"MINIMUM_UNKNOWN":"NO_ELIGIBLE_ESTIMATE",regimes:[]};
  const metric=objective==="economy"?"arrivalFuelLb":"enrouteSeconds",tol=1;
  if(eligible.length===1)recommendation={status:"SOLE_ELIGIBLE_ESTIMATE",reason:results.some(x=>x.status!=="RESEARCH_ESTIMATE")?"OTHER_NOT_EVALUATED":"OTHER_BELOW_MINIMUM",regimes:[eligible[0].regime]};
  if(eligible.length===2){
   const d=eligible[1][metric]-eligible[0][metric];const tied=Math.abs(d)<=tol;
   recommendation={status:tied?"TIE":"OBJECTIVE_PREFERENCE",reason:tied?"WITHIN_RESEARCH_TOLERANCE":objective==="economy"?"MAX_ARRIVAL_FUEL":"MIN_ENROUTE_TIME",regimes:tied?eligible.map(x=>x.regime):[(objective==="economy"?d>0:d<0)?eligible[1].regime:eligible[0].regime]};
  }
  const delta=results.every(x=>x.status==="RESEARCH_ESTIMATE")?{rcpMinusMnopFuelLb:rcpResult.arrivalFuelLb-mnop.arrivalFuelLb,rcpMinusMnopSeconds:rcpResult.enrouteSeconds-mnop.enrouteSeconds}:null;
  return {status:"RESEARCH_COMPARISON",objective,plan,minimumArrivalFuelLb:min,results,delta,recommendation,limitations:["NOMINAL_MODELS_NO_PERF_FACTOR","RCP_NOT_APPROVED_FOR_RUNTIME","OFP_LEVELS_ONLY","RESERVE_CHECK_NOT_OPERATIONAL_APPROVAL","NONLEVEL_ALLOWANCES_FROM_OFP"]};
 }
 return {adapt,compare};
}
