// F6-only candidate. Existing nominal cruise evaluators, no OFP fuel allowances.
// Profiles must certify the entire leg; stage/altitude alone cannot certify chart conditions.
import {mnopPerformance,plannedGroundSpeed} from './cruise.js';
import {createRcpPrototype} from './rcp-calibration-model.js';
import rcpData from './rcp-calibration-data.js';
import {climbChart,descentChart,CLIMB_CHART_PROFILE} from './f6-phase-charts.js';
const evaluateRcp=createRcpPrototype(rcpData);
// Explicit confirmation of the selected nominal cruise setting for the entire level-off.
// This does not reclassify a climb/descent level-off as a cruise sample.
export const LEVEL_OFF_CRUISE_PROFILE='SELECTED_NOMINAL_CRUISE_1600_RPM';
const finite=Number.isFinite;
const fail=reason=>({status:'UNAVAILABLE',reason,burnLb:null});
const stage=p=>typeof p?.stage==='string'?p.stage.trim().toUpperCase():'';
const airport=p=>['APT','AIRPORT'].includes(typeof p?.type==='string'?p.type.trim().toUpperCase():'');
const terminal=p=>['APP','APPROACH','LDG','LANDING','GA','GOAROUND','GO-AROUND','MISSED','BALKED','TAXI','TO','TAKEOFF'].includes(stage(p));
const climbing=phase=>phase==='CLIMB'||phase==='STEP_CLIMB';
const descending=phase=>phase==='DESCENT'||phase==='STEP_DESCENT';

export function classifyF6Leg(from,to){
  if(!from||!to)return 'UNKNOWN';
  if(airport(to)||terminal(to)||terminal(from))return 'TERMINAL_UNSUPPORTED';
  if(!finite(from.altitudeFt)||!finite(to.altitudeFt))return 'UNKNOWN';
  const delta=to.altitudeFt-from.altitudeFt,s=stage(to);
  if(s==='CLB'&&delta>0)return 'CLIMB';
  if(s==='DSC'&&delta<0)return 'DESCENT';
  // Equal endpoint altitudes in CLB/DSC are not proof of a level cruise leg.
  if(s==='CLB'&&delta===0)return 'CLIMB_LEVEL_OFF';
  if(s==='DSC'&&delta===0)return 'DESCENT_LEVEL_OFF';
  if(s==='CRZ'){
    if(delta===0)return 'CRUISE';
    // Preserve initial climb into a genuine OFP TOC marker, not a user fix named TOC.
    if(delta>0&&to.type==='ltlg'&&to.ident==='TOC'&&stage(from)==='CLB')return 'CLIMB';
    // A net altitude change does not prove a pure step-climb/descent profile.
    return delta>0?'STEP_CLIMB':'STEP_DESCENT';
  }
  return 'UNKNOWN';
}

// ISA temperature at pressure altitude: 6.5 K/km to 11 km, then isothermal
// in the chart's altitude range. OFP ISA deviation is not a fuel estimate.
function oat(p){
  if(finite(p?.oatC))return p.oatC;
  if(!finite(p?.altitudeFt)||!finite(p?.isaDeviationC))return null;
  return Math.max(-56.5,15-0.0065*p.altitudeFt*0.3048)+p.isaDeviationC;
}

function cruiseLeg({to,startFuelLb,regime,zeroFuelWeightLb,antiIce}){
  const {altitudeFt,isaDeviationC,trackTrue,windFrom,windKt,distanceNm,timeLegSeconds}=to;
  if(!finite(distanceNm)||distanceNm<0||distanceNm>2000)return fail('CRUISE_DISTANCE_UNAVAILABLE');
  if(distanceNm===0){
    return timeLegSeconds===0?{status:'AVAILABLE',basis:'ZERO_DISTANCE_ZERO_TIME',burnLb:0,timeMinutes:0}:fail('ZERO_DISTANCE_TIME_UNCONFIRMED');
  }
  if(![isaDeviationC,trackTrue,windFrom,windKt].every(finite))return fail('CRUISE_WEATHER_UNAVAILABLE');
  const read=weightLb=>{
    if(weightLb<=zeroFuelWeightLb)return fail('FUEL_EXHAUSTED');
    let flow,tas;
    if(regime==='MNOP'){
      const p=mnopPerformance({altitudeFt,isaDeviationC,weightLb,antiIce});
      if(!p)return fail('MNOP_POINT_UNAVAILABLE');
      flow=p.totalFuelFlowLbH;tas=p.tasKt;
    }else{
      const p=evaluateRcp({pressure_alt_ft:altitudeFt,weight_lb:weightLb,isa_delta_c:isaDeviationC,rpm:1600,anti_ice:false,ice_accumulation:false});
      if(p.status!=='PROTOTYPE_ONLY')return fail(p.reason??'RCP_POINT_UNAVAILABLE');
      // Existing approved RCP note 2 correction; no ice accumulation or PERF FACTOR.
      flow=p.fuel_flow_lb_hr_total*(antiIce==='on'?0.9:1);
      tas=p.tas_kt-(antiIce==='on'?35:0);
    }
    const speed=plannedGroundSpeed(tas,trackTrue,windFrom,windKt);
    if(speed===null||!finite(flow)||flow<=0)return fail('CRUISE_PERFORMANCE_INVALID');
    return {flow,speed};
  };
  const steps=Math.ceil(distanceNm/10),dx=distanceNm/steps;
  let weight=zeroFuelWeightLb+startFuelLb,burnLb=0,timeHours=0;
  for(let i=0;i<steps;i++){
    const a=read(weight);if(a.status)return a;
    const m=read(weight-a.flow*dx/a.speed/2);if(m.status)return m;
    const dt=dx/m.speed,df=m.flow*dt;
    weight-=df;burnLb+=df;timeHours+=dt;
    const end=read(weight);if(end.status)return end;
  }
  return {status:'AVAILABLE',basis:regime+'_NOMINAL_1600_RPM',burnLb,timeMinutes:timeHours*60,distanceNm};
}

// Stateless: the bookkeeping context provides a read-only lookup of already
// projected fuels. Contiguous climb legs share the initial climb mass, never
// the mass of each individual leg. A new actual anchor starts a new projection.
function climbStart(leg){
  const {from,points,anchorSequence,fuelAtSequence}=leg;
  if(!Array.isArray(points)||!Number.isInteger(anchorSequence)||anchorSequence<0||
    typeof fuelAtSequence!=='function'||!Number.isInteger(from.sequence)||from.sequence<anchorSequence)return null;
  let start=from.sequence;
  while(start>anchorSequence&&climbing(classifyF6Leg(points[start-1],points[start])))start--;
  return fuelAtSequence(start);
}

export function createF6LegProjector({zeroFuelWeightLb=null,antiIce,iceAccumulation=false,
  climbProfileForLeg=()=>null,descentProfileForLeg=()=>null,levelOffProfileForLeg=()=>null}={}){
  if(typeof climbProfileForLeg!=='function'||typeof descentProfileForLeg!=='function'||typeof levelOffProfileForLeg!=='function')throw TypeError('INVALID PROFILE RESOLVER');
  return leg=>{
    const {from,to,startFuelLb,regime}=leg;
    const phase=classifyF6Leg(from,to);
    const unavailable=reason=>({...fail(reason),phase});
    if(!['MNOP','RCP'].includes(regime))return unavailable('REGIME_UNAVAILABLE');
    if(!finite(startFuelLb)||startFuelLb<0)return unavailable('INITIAL_FUEL_UNAVAILABLE');
    if(phase==='TERMINAL_UNSUPPORTED')return unavailable('TERMINAL_FUEL_MODEL_UNAVAILABLE');
    if(phase==='UNKNOWN')return unavailable('PHASE_UNAVAILABLE');
    const levelOff=phase==='CLIMB_LEVEL_OFF'||phase==='DESCENT_LEVEL_OFF';
    if(levelOff&&levelOffProfileForLeg(leg)!==LEVEL_OFF_CRUISE_PROFILE)return unavailable('LEVEL_OFF_PROFILE_UNAVAILABLE');
    if(!['on','off'].includes(antiIce))return unavailable('ANTI_ICE_UNCONFIRMED');
    if(iceAccumulation!==false)return unavailable('ICE_ACCUMULATION_UNSUPPORTED');
    let result;
    if(descending(phase)){
      result=descentChart({fromAltitudeFt:from.altitudeFt,toAltitudeFt:to.altitudeFt,profile:descentProfileForLeg(leg)});
    }else{
      if(!finite(zeroFuelWeightLb)||zeroFuelWeightLb<=0)return unavailable('ZFW_UNAVAILABLE');
      if(climbing(phase)){
        const profile=climbProfileForLeg(leg);
        if(profile!==CLIMB_CHART_PROFILE)return unavailable('CLIMB_PROFILE_UNCONFIRMED');
        const fromOatC=oat(from),toOatC=oat(to),fuel=climbStart(leg);
        if(!finite(fromOatC)||!finite(toOatC))return unavailable('CLIMB_OAT_UNAVAILABLE');
        if(!finite(fuel)||fuel<0)return unavailable('CLIMB_ANCHOR_UNAVAILABLE');
        result=climbChart({fromAltitudeFt:from.altitudeFt,toAltitudeFt:to.altitudeFt,
          fromOatC,toOatC,initialClimbWeightLb:zeroFuelWeightLb+fuel,antiIce,profile});
      }else result=cruiseLeg({...leg,zeroFuelWeightLb,antiIce});
    }
    return {...result,phase};
  };
}
