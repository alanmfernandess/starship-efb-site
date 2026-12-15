// Experimental time-based climb surrogate for Black Square Starship simulation.
// Independent of the AFM altitude/mass nomogram evaluator; never an AFM estimate.
// Source: chart 2000-960-163, identical readable x-axis fuel/time rulers in
// data-card/f6-phase-charts.js. No SimBrief fuel, no 110-lb ground allowance.
import {CLIMB_CHART_PROFILE} from '../../data-card/f6-phase-charts.js';
const ruler=Object.freeze([[915,0],[953,100],[1004,200],[1062,300],[1129,400],[1215,500],[1316,600],[1422,700]].map(Object.freeze));
const finite=Number.isFinite;
const fail=reason=>({status:'UNAVAILABLE',reason,burnLb:null});
const basis='EXPERIMENTAL_CLIMB_TIME_RULER_V1';
export const MAX_CLIMB_RULER_SECONDS=(1422-915)*3600/(1434-915);
function cumulative(seconds){
  if(!finite(seconds)||seconds<0||seconds>MAX_CLIMB_RULER_SECONDS)return null;
  const x=915+seconds*(1434-915)/3600;
  const i=ruler.findIndex(([p])=>p>=x);
  if(i<0)return null;
  if(i===0||ruler[i][0]===x)return ruler[i][1];
  const [a,u]=ruler[i-1],[b,v]=ruler[i];
  return u+(v-u)*(x-a)/(b-a);
}
// Chart profile and zero-origin interpretation are explicit modeling assumptions.
// Planned leg time is a kinematic input, not a measured elapsed time or fuel estimate.
// High-field departure, acceleration and configuration differences are not modeled.
export function experimentalClimbBurn({fromSeconds=0,toSeconds,profile,timeSource,zeroOriginAssumed}={}){
  if(profile!==CLIMB_CHART_PROFILE||zeroOriginAssumed!==true)
    return fail('EXPERIMENTAL_CLIMB_ASSUMPTIONS_UNCONFIRMED');
  if(!['OFP_PLANNED_TIME','MEASURED_TIME'].includes(timeSource))return fail('CLIMB_TIME_SOURCE_UNAVAILABLE');
  if(!finite(fromSeconds)||!finite(toSeconds)||fromSeconds<0||toSeconds<=fromSeconds)
    return fail('CLIMB_TIME_ORDER');
  const a=cumulative(fromSeconds),b=cumulative(toSeconds);
  if(a===null||b===null)return fail('CLIMB_TIME_OUTSIDE_RULER');
  return {status:'RESEARCH_ONLY',basis,timeSource,fromSeconds,toSeconds,burnLb:b-a,
    meanFuelFlowLbH:(b-a)*3600/(toSeconds-fromSeconds)};
}
export function experimentalFirstFixFuel({takeoffFuelLb,...conditions}={}){
  if(!finite(takeoffFuelLb)||takeoffFuelLb<=0)return fail('DECLARED_TAKEOFF_FUEL_UNAVAILABLE');
  const r=experimentalClimbBurn({...conditions,fromSeconds:0});
  if(r.status!=='RESEARCH_ONLY')return r;
  if(r.burnLb>takeoffFuelLb)return fail('FUEL_EXHAUSTED');
  return {...r,takeoffFuelLb,estimatedFirstFixFuelLb:takeoffFuelLb-r.burnLb};
}
