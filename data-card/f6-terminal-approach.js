// F6 research-only terminal projection. No new waypoint, AFM correction,
// SimBrief fuel or inferred actual approach. Gear/flap drag is NOT modelled.
import {mnopPerformance} from './cruise.js';
import {landingVref,MAX_LANDING_WEIGHT_LB} from './src/landing.js';

export const TOUCHDOWN_BASIS='EXPERIMENTAL_TOUCHDOWN_MNOP_FLOW_PROXY_V1';
const finite=Number.isFinite;
const FT_PER_NM=6076.115485564304;
const GAMMA=3*Math.PI/180;
const fail=reason=>Object.freeze({status:'UNAVAILABLE',reason,basis:TOUCHDOWN_BASIS,burnLb:null,touchdownFuelLb:null,experimental:true});
export function experimentalTouchdown({last,destination,destinationElevationFt,startFuelLb,zeroFuelWeightLb,antiIce}={}){
  // Airport navlog endpoint at altitude is a notional start state only.
  if(!last||!/^[A-Z]{4}$/.test(destination??'')||last.ident!==destination||
    !['APT','AIRPORT'].includes(String(last.type??'').toUpperCase())||
    String(last.stage??'').toUpperCase()!=='DSC')return fail('TERMINAL_ENDPOINT_UNSUPPORTED');
  if(!finite(startFuelLb)||startFuelLb<0)return fail('LAST_FIX_FUEL_UNAVAILABLE');
  if(!finite(zeroFuelWeightLb)||zeroFuelWeightLb<=0)return fail('ZFW_UNAVAILABLE');
  const h0=last.altitudeFt,h1=destinationElevationFt,isa=last.isaDeviationC;
  const weight=zeroFuelWeightLb+startFuelLb;
  // Screening assumptions, not AFM envelope. Pressure altitude minus field
  // elevation is an approximate vertical drop, not a measured AGL.
  if(antiIce!=='off'||![h0,h1,isa,weight].every(finite)||h1<0||h0>10000||
    h0-h1<1500||h0-h1>5000||weight<11000||weight>MAX_LANDING_WEIGHT_LB)
    return fail('EXPERIMENTAL_TERMINAL_OUTSIDE_SCOPE');
  const midAltitudeFt=(h0+h1)/2;
  // Standard troposphere pressure at PA, local temperature at last-fix ISA
  // deviation held constant; approximate KIAS as EAS at approach speeds.
  const theta=1-0.0065*midAltitudeFt*0.3048/288.15;
  const temperatureK=288.15*theta+isa;
  const sigma=Math.pow(theta,9.80665/(287.05287*0.0065))*288.15/temperatureK;
  if(!finite(sigma)||sigma<=0||temperatureK<=0)return fail('TERMINAL_ATMOSPHERE_UNAVAILABLE');
  const pathNm=(h0-h1)/(FT_PER_NM*Math.sin(GAMMA));
  function sample(weightLb){
    const vrefKt=landingVref(weightLb);
    const flow=mnopPerformance({altitudeFt:midAltitudeFt,isaDeviationC:isa,weightLb,antiIce:'off'})?.totalFuelFlowLbH;
    if(!finite(vrefKt)||vrefKt<=0||!finite(flow)||flow<=0)return null;
    const tasKt=vrefKt/Math.sqrt(sigma);
    const timeHours=pathNm/tasKt;
    return {vrefKt,tasKt,timeHours,flow,burnLb:flow*timeHours};
  }
  // Single predictor/midpoint update; no assumed drag multiplier or new
  // calibrated coefficient. Clean MNOP flow is a scenario proxy, NOT
  // configured approach flow, a guaranteed upper bound or actual throttle.
  const first=sample(weight);
  if(!first)return fail('TERMINAL_PROXY_POINT_UNAVAILABLE');
  if(first.burnLb/2>startFuelLb)return fail('FUEL_EXHAUSTED');
  const mid=sample(weight-first.burnLb/2);
  if(!mid)return fail('TERMINAL_PROXY_POINT_UNAVAILABLE');
  if(mid.burnLb>startFuelLb)return fail('FUEL_EXHAUSTED');
  if(weight-mid.burnLb<11000||!sample(weight-mid.burnLb))return fail('TERMINAL_PROXY_POINT_UNAVAILABLE');
  return Object.freeze({status:'AVAILABLE',reason:null,basis:TOUCHDOWN_BASIS,experimental:true,
    planningAssumption:'NOTIONAL_3_DEG_VREF_CALM_WIND_CLEAN_MNOP_FLOW',
    configuredFuelValidated:false,uncertainty:'UNQUANTIFIED_NO_CONFIGURED_FLOW_DATA',
    startFuelLb,touchdownFuelLb:startFuelLb-mid.burnLb,burnLb:mid.burnLb,
    timeSeconds:mid.timeHours*3600,pathNm,verticalDropFt:h0-h1,midAltitudeFt,
    vrefKt:mid.vrefKt,tasKt:mid.tasKt,proxyFlowLbH:mid.flow});
}
