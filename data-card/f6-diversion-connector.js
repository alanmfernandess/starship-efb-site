// F6 experimental airborne diversion, simulation only. No missed approach,
// runway departure, touchdown, SimBrief burn or invented waypoint.
import {mnopPerformance} from './cruise.js';
export const DIVERSION_PROFILE='AIRBORNE_CLEAN_SHALLOW';
export const DIVERSION_BASIS='EXPERIMENTAL_DIVERSION_CLEAN_MNOP_TIME_V1';
const finite=Number.isFinite;
const fail=reason=>Object.freeze({status:'UNAVAILABLE',reason,burnLb:null,firstFixFuelLb:null});
export function projectF6DiversionConnector({confirmation,from,first,origin,fieldElevationFt,startFuelLb,zeroFuelWeightLb,antiIce}={}){
  // Operator must establish that the connection begins at the airborne
  // main endpoint and ends at alternate fix 0. OFP alternate first-leg
  // time/distance are NOT automatically reused from a different origin state.
  if(confirmation?.profile!==DIVERSION_PROFILE||confirmation.confirmed!==true)return fail('DIVERSION_PROFILE_UNCONFIRMED');
  if(!from||!first||!/^[A-Z]{4}$/.test(origin??'')||from.ident!==origin||
    !['APT','AIRPORT'].includes(String(from.type??'').toUpperCase())||
    String(from.stage??'').toUpperCase()!=='DSC'||first.sequence!==0||
    !['WPT','LTLG'].includes(String(first.type??'').toUpperCase())||
    String(first.stage??'').toUpperCase()!=='CLB'||first.ident===origin)
    return fail('DIVERSION_ENDPOINT_UNSUPPORTED');
  if(!finite(startFuelLb)||startFuelLb<=0)return fail('DIVERSION_START_FUEL_UNAVAILABLE');
  const t=confirmation.timeSeconds,d=confirmation.distanceNm,h0=from.altitudeFt,h1=first.altitudeFt;
  const weight=zeroFuelWeightLb+startFuelLb,delta=h1-h0;
  // Research screens, not AFM limits. Shallow airborne clean connection only.
  if(antiIce!=='off'||![t,d,h0,h1,fieldElevationFt,zeroFuelWeightLb,weight,from.isaDeviationC,first.isaDeviationC].every(finite)||
    zeroFuelWeightLb<=0||weight<11000||weight>14500||fieldElevationFt<0||
    h0-fieldElevationFt<1500||h1-fieldElevationFt<1500||h0>10000||h1>10000||
    delta<0||delta>1000||t<30||t>300||d<=0||d*3600/t<100||d*3600/t>300||delta*60/t>500)
    return fail('EXPERIMENTAL_DIVERSION_OUTSIDE_SCOPE');
  const common={altitudeFt:(h0+h1)/2,isaDeviationC:(from.isaDeviationC+first.isaDeviationC)/2,antiIce:'off'};
  const read=weightLb=>mnopPerformance({...common,weightLb})?.totalFuelFlowLbH;
  const hours=t/3600,flow0=read(weight);
  if(!finite(flow0)||flow0<=0)return fail('DIVERSION_PROXY_POINT_UNAVAILABLE');
  if(flow0*hours/2>startFuelLb)return fail('FUEL_EXHAUSTED');
  const flow=read(weight-flow0*hours/2),burnLb=flow*hours;
  if(!finite(flow)||flow<=0)return fail('DIVERSION_PROXY_POINT_UNAVAILABLE');
  if(burnLb>=startFuelLb)return fail('FUEL_EXHAUSTED');
  if(!finite(read(weight-burnLb)))return fail('DIVERSION_PROXY_POINT_UNAVAILABLE');
  return Object.freeze({status:'AVAILABLE',reason:null,basis:DIVERSION_BASIS,experimental:true,
    startFuelLb,burnLb,firstFixFuelLb:startFuelLb-burnLb,timeSeconds:t,distanceNm:d,
    altitudeDeltaFt:delta,meanGroundSpeedKt:d*3600/t,proxyFlowLbH:flow,
    uncertainty:'UNQUANTIFIED_CLEAN_LEVEL_FLOW_PROXY'});
}
