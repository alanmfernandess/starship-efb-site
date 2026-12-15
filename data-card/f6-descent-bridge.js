// F6 experimental descent/arrival-navlog planning, not approach or touchdown.
// Equivalent chart descent + extra time at a nominal clean MNOP flow proxy.
// No AFM model modifications; no SimBrief fuel; no inference of actual level-offs.
import {descentChart} from './f6-phase-charts.js';
import {mnopPerformance} from './cruise.js';
import {classifyF6Leg,createF6LegProjector,LEVEL_OFF_CRUISE_PROFILE} from './f6-leg-performance.js';
const finite=Number.isFinite;
const stage=p=>String(p?.stage??'').toUpperCase();
const airport=p=>['APT','AIRPORT'].includes(String(p?.type??'').toUpperCase());
const fail=reason=>({status:'UNAVAILABLE',reason,burnLb:null});
const PROFILE='VMO_MINUS_25_CLEAN';
export const ARRIVAL_FIX_BASIS='EXPERIMENTAL_ARRIVAL_FIX_DESCENT_V1';
export const DESCENT_TIME_BASIS='EXPERIMENTAL_DESCENT_EQUIVALENT_TIME_V1';
export const LOW_ARRIVAL_FIX_BASIS='EXPERIMENTAL_LOW_ARRIVAL_FIX_V1';

export function experimentalDescentBurn({from,to,startFuelLb,zeroFuelWeightLb,antiIce}={}){
  const h0=from?.altitudeFt,h1=to?.altitudeFt,t=to?.timeLegSeconds;
  const weight=zeroFuelWeightLb+startFuelLb;
  // Research screens, not demonstrated aircraft envelope.
  if(antiIce!=='off'||![h0,h1,t,startFuelLb,zeroFuelWeightLb,weight].every(finite)||
    startFuelLb<=0||zeroFuelWeightLb<=0||weight<11000||weight>14500||
    h1<5000||h0>39000||h0<=h1||t<=0||t>600||
    !finite(to?.distanceNm)||to.distanceNm<=0||
    !finite(from?.isaDeviationC)||!finite(to?.isaDeviationC))
    return fail('EXPERIMENTAL_DESCENT_OUTSIDE_SCOPE');
  const chart=descentChart({fromAltitudeFt:h0,toAltitudeFt:h1,profile:PROFILE});
  if(chart.status!=='AVAILABLE')return chart;
  const extraSeconds=t-chart.timeMinutes*60;
  if(extraSeconds < -1e-8||extraSeconds>300)return fail('EXPERIMENTAL_DESCENT_TIME_OUTSIDE_SCOPE');
  if(chart.burnLb>=startFuelLb)return fail('FUEL_EXHAUSTED');
  const extraHours=Math.max(0,extraSeconds)/3600;
  let extraBurnLb=0;
  if(extraHours>0){
    // Common MNOP clean level proxy for the descent, independent of chosen
    // cruise regime. Mid-altitude and mean ISA, one mass-midpoint update.
    const common={altitudeFt:(h0+h1)/2,isaDeviationC:(from.isaDeviationC+to.isaDeviationC)/2,antiIce:'off'};
    const read=weightLb=>mnopPerformance({...common,weightLb})?.totalFuelFlowLbH;
    const start=weight-chart.burnLb/2,flow0=read(start);
    if(!finite(flow0)||flow0<=0)return fail('DESCENT_PROXY_POINT_UNAVAILABLE');
    const flow=read(start-flow0*extraHours/2);
    if(!finite(flow)||flow<=0)return fail('DESCENT_PROXY_POINT_UNAVAILABLE');
    extraBurnLb=flow*extraHours;
    if(!finite(read(weight-chart.burnLb-extraBurnLb)))return fail('DESCENT_PROXY_POINT_UNAVAILABLE');
  }
  const burnLb=chart.burnLb+extraBurnLb;
  if(burnLb>startFuelLb)return fail('FUEL_EXHAUSTED');
  return {status:'AVAILABLE',basis:DESCENT_TIME_BASIS,experimental:true,
    planningAssumption:'EQUIVALENT_CLEAN_DESCENT_AND_LEVEL_TIME',burnLb,timeMinutes:t/60,
    chartBurnLb:chart.burnLb,chartTimeSeconds:chart.timeMinutes*60,extraBurnLb,extraSeconds:Math.max(0,extraSeconds)};
}
// Separate low airborne arrival scenario. The published clean descent
// chart is evaluated ONLY to 5000 ft; the remaining planned time is a
// clean MNOP level-flow proxy, not a chart extension or configured final.
export function experimentalLowArrivalBurn({from,to,destination,destinationElevationFt,startFuelLb,zeroFuelWeightLb,antiIce}={}){
  const h0=from?.altitudeFt,h1=to?.altitudeFt,t=to?.timeLegSeconds,d=to?.distanceNm;
  const weight=zeroFuelWeightLb+startFuelLb;
  if(!airport(to)||to.ident!==destination||stage(from)!=='DSC'||stage(to)!=='DSC'||
    antiIce!=='off'||![h0,h1,t,d,destinationElevationFt,startFuelLb,zeroFuelWeightLb,weight,from?.isaDeviationC,to?.isaDeviationC].every(finite)||
    destinationElevationFt<0||h1-destinationElevationFt<1500||h1<4000||h1>=5000||
    h0<=5000||h0>10000||startFuelLb<=0||zeroFuelWeightLb<=0||weight<11000||weight>14500||
    t<=0||t>600||d<=0||d*3600/t<100||d*3600/t>300)
    return fail('EXPERIMENTAL_LOW_ARRIVAL_OUTSIDE_SCOPE');
  const chart=descentChart({fromAltitudeFt:h0,toAltitudeFt:5000,profile:PROFILE});
  if(chart.status!=='AVAILABLE')return chart;
  const chartSeconds=chart.timeMinutes*60,extraSeconds=t-chartSeconds;
  // Remaining time must accommodate the residual altitude loss at an
  // assumed average rate no greater than 1000 ft/min. No wind or actual
  // lateral profile is inferred; distance is only a mean-GS screen.
  if(extraSeconds<=0||extraSeconds>300||(5000-h1)*60/extraSeconds>1000)
    return fail('EXPERIMENTAL_LOW_ARRIVAL_TIME_OUTSIDE_SCOPE');
  if(chart.burnLb>=startFuelLb)return fail('FUEL_EXHAUSTED');
  const common={altitudeFt:(5000+h1)/2,isaDeviationC:(from.isaDeviationC+to.isaDeviationC)/2,antiIce:'off'};
  const read=weightLb=>mnopPerformance({...common,weightLb})?.totalFuelFlowLbH;
  const start=weight-chart.burnLb,hours=extraSeconds/3600,flow0=read(start);
  if(!finite(flow0)||flow0<=0)return fail('LOW_ARRIVAL_PROXY_POINT_UNAVAILABLE');
  if(flow0*hours/2>=startFuelLb-chart.burnLb)return fail('FUEL_EXHAUSTED');
  const flow=read(start-flow0*hours/2);
  if(!finite(flow)||flow<=0)return fail('LOW_ARRIVAL_PROXY_POINT_UNAVAILABLE');
  const extraBurnLb=flow*hours,burnLb=chart.burnLb+extraBurnLb;
  if(burnLb>=startFuelLb)return fail('FUEL_EXHAUSTED');
  if(!finite(read(weight-burnLb)))return fail('LOW_ARRIVAL_PROXY_POINT_UNAVAILABLE');
  return {status:'AVAILABLE',basis:LOW_ARRIVAL_FIX_BASIS,experimental:true,
    planningAssumption:'CLEAN_DESCENT_TO_5000_AND_LOW_ALTITUDE_TIME_PROXY',
    burnLb,timeMinutes:t/60,chartBurnLb:chart.burnLb,chartTimeSeconds:chartSeconds,
    chartEndAltitudeFt:5000,extraBurnLb,extraSeconds,proxyFlowLbH:flow,
    uncertainty:'UNQUANTIFIED_NO_CONFIGURED_FLOW_DATA'};
}
export function createDescentBridge({points,anchor,destination,destinationElevationFt,projectLeg,zeroFuelWeightLb,...options}){
  if(anchor.experimental!==true||options.antiIce!=='off'||options.iceAccumulation===true)return projectLeg;
  const levelProject=createF6LegProjector({zeroFuelWeightLb,...options,levelOffProfileForLeg:()=>LEVEL_OFF_CRUISE_PROFILE});
  const last=points.at(-1);
  const eligibleArrival=last&&airport(last)&&last.ident===destination&&stage(last)==='DSC'&&
    finite(destinationElevationFt)&&destinationElevationFt>=0&&
    finite(last.altitudeFt)&&last.altitudeFt>=4000&&last.altitudeFt-destinationElevationFt>=1500;
  return leg=>{
    const nominal=projectLeg(leg);
    if(nominal.status==='AVAILABLE')return nominal;
    const {from,to}=leg,phase=classifyF6Leg(from,to);
    const arrival=eligibleArrival&&to.sequence===last.sequence&&to.ident===last.ident&&
      stage(from)==='DSC'&&from.altitudeFt>to.altitudeFt;
    if(phase==='DESCENT_LEVEL_OFF'&&nominal.reason==='LEVEL_OFF_PROFILE_UNAVAILABLE'&&
      stage(from)==='DSC'&&to.altitudeFt>=5000&&to.altitudeFt<=39000&&finite(to.timeLegSeconds)&&to.timeLegSeconds>0&&
      finite(to.distanceNm)&&to.distanceNm>0){
      const r=levelProject(leg);
      return r.status==='AVAILABLE'?{...r,experimental:true,planningAssumption:'DESCENT_LEVEL_OFF_PROFILE_ASSUMED'}:r;
    }
    if(!(arrival||phase==='DESCENT'&&nominal.reason==='DESCENT_PROFILE_UNCONFIRMED'))return nominal;
    if(!['CRZ','DSC'].includes(stage(from))||stage(to)!=='DSC')return nominal;
    if(arrival&&to.altitudeFt<5000){
      const r=experimentalLowArrivalBurn({...leg,destination,destinationElevationFt,zeroFuelWeightLb,antiIce:options.antiIce});
      return {...r,phase:'ARRIVAL_FIX_DESCENT'};
    }
    const r=experimentalDescentBurn({...leg,zeroFuelWeightLb,antiIce:options.antiIce});
    return {...r,phase:arrival?'ARRIVAL_FIX_DESCENT':phase,
      ...(arrival&&r.status==='AVAILABLE'?{basis:ARRIVAL_FIX_BASIS}:{})};
  };
}
