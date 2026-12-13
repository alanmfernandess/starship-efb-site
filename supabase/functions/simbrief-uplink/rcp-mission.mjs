// Independent, offline Starship simulation research. Never an aircraft flight tool.
const finite = Number.isFinite;
const num = x => typeof x === 'number' ? (finite(x) ? x : NaN)
  : typeof x === 'string' && /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(x.trim()) ? Number(x) : NaN;
const fail = (reason, detail={}) => ({status:'UNAVAILABLE',reason,...detail});
const validTime = x => Number.isSafeInteger(x) && x > 0;
const heading = x => finite(x) && x>=0 && x<=360;
const gs = (tas,track,windFrom,wind) => {
  if (!(tas>0) || !heading(track) || !heading(windFrom) || !finite(wind) || wind<0) return NaN;
  const angle=(windFrom-track)*Math.PI/180, cross=wind*Math.sin(angle);
  if(Math.abs(cross)>=tas) return NaN;
  const speed=Math.sqrt(tas*tas-cross*cross)-wind*Math.cos(angle);
  return speed>0?speed:NaN;
};
function basis(raw) {
  if(String(raw?.aircraft?.icaocode??'').trim().toUpperCase()!=='STAR')return fail('STARSHIP_REQUIRED');
  const unit=String(raw?.params?.units??'').toUpperCase();
  const factor=['KG','KGS'].includes(unit)?1/0.45359237:['LB','LBS'].includes(unit)?1:NaN;
  if(!finite(factor))return fail('OFP_UNITS_UNAVAILABLE');
  const mass=x=>num(x)*factor, f=raw.fuel??{}, w=raw.weights??{};
  const zfw=mass(w.est_zfw), tow=mass(w.est_tow), takeoff=mass(f.plan_takeoff), arrivalPlan=mass(f.plan_landing), trip=mass(f.enroute_burn);
  if(![zfw,tow,takeoff,arrivalPlan,trip].every(finite)||zfw<=0||takeoff<=0||trip<=0||arrivalPlan<0||Math.abs(tow-zfw-takeoff)>5||Math.abs(takeoff-trip-arrivalPlan)>5)return fail('OFP_FUEL_BALANCE');
  const minimumTakeoff=mass(f.min_takeoff), optional=mass(f.extra_optional);
  const minimum=minimumTakeoff>=trip&&minimumTakeoff<=takeoff&&(!finite(optional)||(optional>=0&&Math.abs(takeoff-minimumTakeoff-optional)<=5))?minimumTakeoff-trip:null;
  const fixes=Array.isArray(raw.navlog)?raw.navlog:raw.navlog?.fix;
  if(!Array.isArray(fixes)||fixes.length>1000)return fail('OFP_NAVLOG_UNAVAILABLE');
  const marker=(x,n)=>x?.ident===n&&x.type==='ltlg';
  const toc=fixes.findIndex(x=>marker(x,'TOC')), tod=fixes.findLastIndex(x=>marker(x,'TOD'));
  if(toc<0||tod<=toc)return fail('OFP_TOC_TOD_UNAVAILABLE');
  const tocFuel=mass(fixes[toc].fuel_plan_onboard),todFuel=mass(fixes[tod].fuel_plan_onboard);
  if(![tocFuel,todFuel].every(finite)||tocFuel>takeoff+5||tocFuel<=todFuel||todFuel<arrivalPlan)return fail('OFP_PHASE_FUEL_BALANCE');
  const block=mass(f.plan_ramp), taxi=mass(f.taxi), maxTakeoff=mass(w.max_tow), maxLanding=mass(w.max_ldw), tankCapacity=mass(f.max_tanks);
  const limits=[block,taxi,maxTakeoff,maxLanding,tankCapacity].every(finite)&&taxi>=0&&maxTakeoff>0&&maxLanding>0&&tankCapacity>0&&Math.abs(block-takeoff-taxi)<=5?{block,taxi,maxTakeoff,maxLanding,tankCapacity}:null;
  const enroute=num(raw.times?.est_time_enroute);
  return {zfw,tow,takeoff,arrivalPlan,trip,minimum,fixes,toc,tod,tocFuel,todFuel,mass,limits,enroute};
}
export function createRcpMission(evaluate) {
  if(typeof evaluate!=='function')throw new TypeError('RCP evaluator required');
  return function project(raw,{antiIce='off',iceAccumulation=false,stepNm=10}={}) {
    if(!['off','on'].includes(antiIce)||iceAccumulation!==false)return fail('UNVALIDATED_CONFIGURATION');
    if(!finite(stepNm)||stepNm<=0||stepNm>10||stepNm<0.1)return fail('INVALID_INTEGRATION_STEP');
    const b=basis(raw);if(b.status)return b;
    function integrate(extra=0){
      let weight=b.zfw+b.tocFuel+extra, hours=0,burn=0,distance=0,tasHours=0,torqueHours=0,isaHours=0,replaced=0,transitionBurn=0;
      const levelIntegrals=new Map();
      for(let i=b.toc+1;i<=b.tod;i++){
        const leg=b.fixes[i],prev=b.fixes[i-1],alt=num(leg?.altitude_feet),prevAlt=num(prev?.altitude_feet),d=num(leg?.distance);
        if(![alt,prevAlt,d].every(finite)||d<0||d>2000)return fail('OFP_LEG_INVALID',{leg:i});
        if(alt!==prevAlt||leg.stage!=='CRZ'){
          const fuel=b.mass(prev.fuel_plan_onboard)-b.mass(leg.fuel_plan_onboard);
          if(!finite(fuel)||fuel<0||!['CLB','CRZ','DSC'].includes(leg.stage))return fail('OFP_TRANSITION_INVALID',{leg:i});
          weight-=fuel;transitionBurn+=fuel;if(weight<=b.zfw)return fail('FUEL_EXHAUSTED',{leg:i});continue;
        }
        if(d===0)continue;
        const isa=num(leg.oat_isa_dev),track=num(leg.track_true),from=num(leg.wind_dir),wind=num(leg.wind_spd),seconds=num(leg.time_leg);
        if(!finite(isa)||!heading(track)||!heading(from)||!finite(wind)||wind<0)return fail('OFP_CRUISE_WEATHER_INVALID',{leg:i});
        if(!validTime(seconds))return fail('OFP_LEG_TIME_UNAVAILABLE',{leg:i});
        const read=w=>{
          const p=evaluate({pressure_alt_ft:alt,weight_lb:w,isa_delta_c:isa,rpm:1600,anti_ice:false,ice_accumulation:false});
          if(p?.status!=='PROTOTYPE_ONLY')return fail(p?.reason??'RCP_POINT_UNAVAILABLE',{leg:i,weightLb:w,altitudeFt:alt,isaDeviationC:isa,missing:p?.missing,quarantined:p?.quarantined});
          // RECOMMENDED CRUISE POWER, note 2 (owner-provided excerpt 2026-12-12).
          // Correct the nominal chart point at every integration evaluation, including midpoint.
          // Engine anti-ice alone; note 3 (ice accumulation) is a separate, unsupported condition.
          const tas=antiIce==='on'?p.tas_kt-35:p.tas_kt;
          const flow=antiIce==='on'?p.fuel_flow_lb_hr_total*0.90:p.fuel_flow_lb_hr_total;
          const torque=antiIce==='on'?p.torque_pct_per_engine*0.80:p.torque_pct_per_engine;
          const speed=gs(tas,track,from,wind);
          if(!finite(speed)||!finite(flow)||flow<=0||!finite(torque))return fail('RCP_PERFORMANCE_INVALID',{leg:i});
          return {speed,flow,tas,torque};
        };
        const n=Math.ceil(d/stepNm),dx=d/n;
        for(let j=0;j<n;j++){
          const start=read(weight);if(start.status)return start;
          const mid=read(weight-start.flow*dx/start.speed/2);if(mid.status)return mid;
          const dt=dx/mid.speed,df=mid.flow*dt;
          weight-=df;if(weight<=b.zfw)return fail('FUEL_EXHAUSTED',{leg:i});
          const end=read(weight);if(end.status)return end;
          hours+=dt;burn+=df;distance+=dx;tasHours+=mid.tas*dt;torqueHours+=mid.torque*dt;isaHours+=isa*dt;
          const lv=levelIntegrals.get(alt)??{hours:0,distance:0,burn:0,tasHours:0,torqueHours:0,isaHours:0};
          lv.hours+=dt;lv.distance+=dx;lv.burn+=df;lv.tasHours+=mid.tas*dt;lv.torqueHours+=mid.torque*dt;lv.isaHours+=isa*dt;
          levelIntegrals.set(alt,lv);
        }
        replaced+=seconds;
      }
      if(!(hours>0)||!validTime(b.enroute)||replaced>b.enroute)return fail('OFP_TIME_BASIS_UNAVAILABLE');
      const arrivalFuelLb=weight-b.zfw-(b.todFuel-b.arrivalPlan),enrouteSeconds=Math.round(b.enroute-replaced+hours*3600);
      if(!finite(arrivalFuelLb)||arrivalFuelLb<0)return fail('FUEL_EXHAUSTED');
      if(!validTime(enrouteSeconds))return fail('OFP_TIME_BASIS_UNAVAILABLE');
      const levels=[...levelIntegrals].map(([altitudeFt,v])=>({altitudeFt,average:{tas:v.tasHours/v.hours,gs:v.distance/v.hours,fuelFlow:v.burn/v.hours,torque:v.torqueHours/v.hours,isa:v.isaHours/v.hours}}));
      const primaryLevelFt=[...levelIntegrals.keys()].reduce((a,b)=>levelIntegrals.get(b).hours>levelIntegrals.get(a).hours?b:a);
      return {status:'PROTOTYPE_ONLY',basis:'RCP_NOMINAL_1600_RPM',propellerRpm:1600,primaryLevelFt,levels,arrivalFuelLb,tripBurnLb:b.takeoff+extra-arrivalFuelLb,cruiseBurnLb:burn,transitionBurnLb:transitionBurn,cruiseSeconds:hours*3600,enrouteSeconds,distanceNm:distance,endCruiseWeightLb:weight,minimumArrivalFuelLb:b.minimum,plannedArrivalFuelLb:b.arrivalPlan,vsPlanLb:arrivalFuelLb-(b.minimum??b.arrivalPlan),average:{tas:tasHours/hours,gs:distance/hours,fuelFlow:burn/hours,torque:torqueHours/hours,isa:isaHours/hours},assumptions:['FIXED_OFP_NONLEVEL_ALLOWANCES','NO_ICE_ACCUMULATION','NO_MNOP_FACTOR',...(antiIce==='on'?['RCP_ENGINE_ANTI_ICE_NOTE_2_APPROXIMATE']:[])]};
    }
    const result=integrate();if(result.status!=='PROTOTYPE_ONLY')return result;
    let suggestedBlockFuelLb=null;
    if(b.limits&&b.minimum!==null){let extra=0,projection=result;const l=b.limits;
      for(let i=0;i<12;i++){
        if(projection.status!=='PROTOTYPE_ONLY'||l.block+extra>l.tankCapacity||b.tow+extra>l.maxTakeoff||b.zfw+projection.arrivalFuelLb>l.maxLanding)break;
        if(projection.arrivalFuelLb>=b.minimum){suggestedBlockFuelLb=l.block+extra;break;}
        extra+=Math.ceil(b.minimum-projection.arrivalFuelLb);projection=integrate(extra);
      }
    }
    return {...result,suggestedBlockFuelLb};
  };
}
// Minimal numeric basis for an additive uplink payload; never send the raw OFP.
export function comparisonBasis(raw) {
  const b=basis(raw);if(b.status)return b;
  return {zfw:b.zfw,tow:b.tow,takeoff:b.takeoff,minimum:b.minimum,limits:b.limits};
}
// Both forecasts must be generated from the SAME OFP; MNOP passed through unchanged.
export function compareCruise(raw, mnop, rcp, mnopAdjusted=mnop) {
  return compareCruiseBasis(comparisonBasis(raw),mnop,rcp,mnopAdjusted);
}
export function compareCruiseBasis(b, mnop, rcp, mnopAdjusted=mnop) {
  if(!b||b.status)return b??fail('OFP_BASIS_UNAVAILABLE');
  const no=(reason,detail={})=>({status:'NO_RECOMMENDATION',reason,...detail});
  if(rcp?.status!=='PROTOTYPE_ONLY'||!mnop||!mnopAdjusted)return no('PROJECTION_UNAVAILABLE',{rcpReason:rcp?.reason});
  if(b.minimum===null)return no('OFP_MINIMUM_UNAVAILABLE');
  if(!b.limits)return no('OFP_LIMITS_UNAVAILABLE');
  if(mnop.minimumArrivalFuelLb!==b.minimum||rcp.minimumArrivalFuelLb!==b.minimum||mnopAdjusted.minimumArrivalFuelLb!==b.minimum)return no('INCONSISTENT_OFP_MINIMUM');
  const l=b.limits;
  if(l.block>l.tankCapacity||b.tow>l.maxTakeoff)return no('OFP_DEPARTURE_LIMIT_EXCEEDED');
  const summarize=p=>{
    if(!finite(p.arrivalFuelLb)||p.arrivalFuelLb<0||p.arrivalFuelLb>b.takeoff||!validTime(p.enrouteSeconds))return null;
    return {arrivalFuelLb:p.arrivalFuelLb,tripBurnLb:b.takeoff-p.arrivalFuelLb,enrouteSeconds:p.enrouteSeconds,reserveMarginLb:p.arrivalFuelLb-b.minimum,eligible:p.arrivalFuelLb>=b.minimum&&b.zfw+p.arrivalFuelLb<=l.maxLanding};
  };
  const m=summarize(mnop),a=summarize(mnopAdjusted),r=summarize(rcp);
  if(!m||!a||!r)return no('INCOMPLETE_PROJECTION');
  const choose=(x,y)=>{
    if(!x.eligible&&!y.eligible)return null;
    if(!x.eligible)return 'RCP';if(!y.eligible)return 'MNOP';
    // Quantization is display resolution, not an accuracy claim.
    const fuel=Math.round(y.tripBurnLb)-Math.round(x.tripBurnLb);
    if(fuel!==0)return fuel<0?'RCP':'MNOP';
    const time=Math.round(y.enrouteSeconds/60)-Math.round(x.enrouteSeconds/60);
    return time===0?null:time<0?'RCP':'MNOP';
  };
  const nominal=choose(m,r),current=choose(a,r),detail={mnopNominal:m,mnopCurrent:a,rcp:r,minimumArrivalFuelLb:b.minimum,deltaFuelLb:r.tripBurnLb-a.tripBurnLb,deltaTimeSeconds:r.enrouteSeconds-a.enrouteSeconds};
  if(nominal!==current)return no('MNOP_FACTOR_CHANGES_DECISION',detail);
  if(!current)return no(!a.eligible&&!r.eligible?'NEITHER_MEETS_LIMITS':'NO_CLEAR_ADVANTAGE',detail);
  return {status:'PROTOTYPE_RECOMMENDATION',recommended:current,...detail};
}
