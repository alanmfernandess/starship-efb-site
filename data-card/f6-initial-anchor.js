// F6 candidate: explicit planning anchor, not an AFOB or a SimBrief burn.
// Explicit experimental first-fix projection uses declared takeoff FOB and elapsed planning time only.
import {createFuelBaseline,forecastFuel} from './f6-fuel-tracking.js';
import {createInitialClimbBridge} from './f6-initial-climb-bridge.js';
import {createDescentBridge} from './f6-descent-bridge.js';
import {experimentalFirstFixFuel} from './f6-initial-climb-time.js';
import {CLIMB_CHART_PROFILE} from './f6-phase-charts.js';
import {projectF6DiversionConnector} from './f6-diversion-connector.js';
const finite=Number.isFinite;
const unavailable=reason=>Object.freeze({status:'UNAVAILABLE',reason,initialFuelLb:null,source:null});
const toLb=(value,unit)=>{
  if(!finite(value)||value<0)return null;
  if(unit==='LB'||unit==='LBS')return value;
  if(unit==='KG'||unit==='KGS'){const lb=value/0.45359237;return finite(lb)?lb:null;}
  return null;
};
// Conservative research envelope, not a validated flight envelope. Only an
// initial low-field, OFF anti-ice, <=10k ft climb within the first ruler interval.
const MAX_INITIAL_SECONDS=38*3600/519;
function experimentalAnchor({routeId,first,declared,zeroFuelWeightLb,takeoffFuelLb,antiIce}){
  const tow=declared.takeoffWeightLb,elevation=declared.originElevationFt;
  if(!finite(tow)||Math.abs(tow-zeroFuelWeightLb-takeoffFuelLb)>5)return unavailable('TAKEOFF_MASS_MISMATCH');
  if(tow<11000||tow>14900||antiIce!=='off'||!finite(elevation)||elevation<0||elevation>1000||
    !/^[A-Z]{4}$/.test(declared.origin??'')||first.ident===declared.origin||
    !['WPT','LTLG'].includes(String(first.type??'').toUpperCase())||
    String(first.stage??'').toUpperCase()!=='CLB'||
    !finite(first.altitudeFt)||first.altitudeFt<=elevation||first.altitudeFt>10000||
    !finite(first.distanceNm)||first.distanceNm<=0||
    !finite(first.timeLegSeconds)||first.timeLegSeconds<=0||first.timeLegSeconds>MAX_INITIAL_SECONDS)
    return unavailable('EXPERIMENTAL_INITIAL_CLIMB_OUTSIDE_SCOPE');
  const model=experimentalFirstFixFuel({takeoffFuelLb,toSeconds:first.timeLegSeconds,
    profile:CLIMB_CHART_PROFILE,timeSource:'OFP_PLANNED_TIME',zeroOriginAssumed:true});
  if(model.status!=='RESEARCH_ONLY')return unavailable(model.reason);
  return Object.freeze({status:'AVAILABLE',reason:null,source:'EXPERIMENTAL_INITIAL_CLIMB',experimental:true,
    routeId,sequence:0,fixIdent:first.ident,initialFuelLb:model.estimatedFirstFixFuelLb,
    declaredFuel:declared.fuel,declaredUnit:declared.unit,initialBurnLb:model.burnLb,
    takeoffFuelLb,modelBasis:model.basis,timeSource:model.timeSource,timeSeconds:first.timeLegSeconds});
}
export function resolveF6InitialAnchor({routeId,points,zeroFuelWeightLb,declared,experimentalInitialClimb=false,antiIce}={}){
  if(typeof routeId!=='string'||!routeId.trim()||!Array.isArray(points)||!points.length||
    points.some((p,i)=>!p||p.sequence!==i||typeof p.ident!=='string'||!p.ident.trim()))return unavailable('ROUTE_UNAVAILABLE');
  if(!declared)return unavailable('INITIAL_FUEL_UNAVAILABLE');
  const first=points[0],{source,fuel,unit,fixIdent,sequence}=declared;
  if(declared.routeId!==routeId||sequence!==0||fixIdent!==first.ident)return unavailable('ANCHOR_POINT_MISMATCH');
  if(!finite(zeroFuelWeightLb)||zeroFuelWeightLb<=0)return unavailable('ZFW_UNAVAILABLE');
  if(source==='EXPERIMENTAL_DIVERSION_CONNECTOR'){
    const link=projectF6DiversionConnector({...declared.connector,first,zeroFuelWeightLb,antiIce});
    if(link.status!=='AVAILABLE')return unavailable(link.reason);
    // Reset the subsequent clean-climb ruler coordinate at alternate fix 0.
    // Connector elapsed time is NOT a chart-profile climb time.
    return Object.freeze({status:'AVAILABLE',reason:null,source,experimental:true,
      routeId,sequence:0,fixIdent:first.ident,initialFuelLb:link.firstFixFuelLb,
      initialBurnLb:link.burnLb,modelBasis:link.basis,timeSeconds:0,connector:link});
  }
  const initialFuelLb=toLb(fuel,unit);
  if(initialFuelLb===null||!finite(zeroFuelWeightLb+initialFuelLb))return unavailable('INVALID_INITIAL_FUEL');
  if(source==='OFP_DECLARED_TAKEOFF'){
    if(experimentalInitialClimb===true&&declared.confirmedTakeoffPoint===false&&first.ident!==declared.origin)
      return experimentalAnchor({routeId,first,declared,zeroFuelWeightLb,takeoffFuelLb:initialFuelLb,antiIce});
    // Do not infer OFF from airport ident alone. Require an explicit match of
    // the imported first fix to the takeoff instant, and independent OFP mass consistency.
    if(declared.confirmedTakeoffPoint!==true||typeof declared.origin!=='string'||
      !/^[A-Z]{4}$/.test(declared.origin)||first.ident!==declared.origin||
      !['APT','AIRPORT'].includes(String(first.type??'').toUpperCase())||
      first.distanceNm!==0||first.timeLegSeconds!==0)return unavailable('TAKEOFF_POINT_UNCONFIRMED');
    const tow=declared.takeoffWeightLb;
    if(!finite(tow)||tow<=0||Math.abs(tow-zeroFuelWeightLb-initialFuelLb)>5)return unavailable('TAKEOFF_MASS_MISMATCH');
  }else if(source!=='MANUAL_PLANNED_AT_FIX')return unavailable('INITIAL_FUEL_SOURCE_UNSUPPORTED');
  return Object.freeze({status:'AVAILABLE',reason:null,source,routeId,sequence:0,fixIdent:first.ident,
    initialFuelLb,declaredFuel:fuel,declaredUnit:unit});
}

// Encapsulate one model basis and preserve EFOB even when actuals are corrected.
// An unavailable baseline may recover a forward PFOB from a subsequent AFOB.
export function createF6FuelPlan(points,{routeId,regime,modelVersion,declared,zeroFuelWeightLb,experimentalInitialClimb=false,destination,destinationElevationFt,...modelOptions}={}){
  const anchor=resolveF6InitialAnchor({routeId,points,zeroFuelWeightLb,declared,experimentalInitialClimb,antiIce:modelOptions.antiIce});
  const initialProject=createInitialClimbBridge({points,anchor,zeroFuelWeightLb,...modelOptions});
  const projectLeg=createDescentBridge({points,anchor,destination,destinationElevationFt,projectLeg:initialProject,zeroFuelWeightLb,...modelOptions});
  const baseline=createFuelBaseline(points,{routeId,regime,modelVersion:anchor.source==='EXPERIMENTAL_DIVERSION_CONNECTOR'?'f6-diversion-v1':anchor.experimental?'f6-hybrid-v1':modelVersion,initialFuelLb:anchor.initialFuelLb,initialExperimental:anchor.experimental===true,projectLeg});
  return Object.freeze({anchor,baseline,forecast:actuals=>forecastFuel(baseline,actuals,projectLeg)});
}
