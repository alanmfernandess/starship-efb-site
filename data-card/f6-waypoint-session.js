// F6 waypoint UI state, separate from F5 flight events and AFM calibration.
// No storage, RPC, automatic route joining or SimBrief fuel estimates.
import {createF6FuelPlan} from './f6-initial-anchor.js';
import {classifyF6Leg,LEVEL_OFF_CRUISE_PROFILE} from './f6-leg-performance.js';
import {CLIMB_CHART_PROFILE} from './f6-phase-charts.js';
import {ARRIVAL_FIX_BASIS} from './f6-descent-bridge.js';
import {experimentalTouchdown} from './f6-terminal-approach.js';

const kinds=['MAIN','ALTERNATE'];
const icao=v=>typeof v==='string'&&/^[A-Z]{4}$/.test(v);
const validPoints=p=>Array.isArray(p)&&p.length>0&&p.length<=1000&&p.every((v,i)=>
  v&&v.sequence===i&&typeof v.ident==='string'&&v.ident.trim().length>0&&v.ident.length<=64);
const unavailable=reason=>({status:'UNAVAILABLE',reason,rows:[]});

// Explicit confirmation lists are incoming leg sequence numbers, never inferred
// from OFP stage, speed, time or planned burn.
function confirmationSet(values,points,phases){
  if(values===undefined)return new Set();
  if(!Array.isArray(values)||values.some(i=>!Number.isInteger(i)||i<1||i>=points.length||
    !phases.includes(classifyF6Leg(points[i-1],points[i]))))throw Error('INVALID LEG PROFILE CONFIRMATION');
  return new Set(values);
}
export function createF6WaypointSession(data,{regime,antiIce,routeOptions={}}={}){
  if(!data||!Number.isFinite(data.generatedAt)||data.generatedAt<=0||
    !icao(data.origin)||!icao(data.destination)||data.origin===data.destination||
    typeof data.registration!=='string'||!/^[A-Z0-9][A-Z0-9-]{0,15}$/.test(data.registration))
    throw Error('IMPORT VALID OFP');
  if(!['MNOP','RCP'].includes(regime)||!['on','off'].includes(antiIce))
    throw Error('CONFIRM REGIME AND ANTI-ICE');
  const flightId=[data.generatedAt,data.origin,data.destination,data.registration].join('/');
  const modern=data.f6Routes?.schema==='F6_ROUTES_V1';
  const legacy={...data.f6Navlog,origin:data.origin,destination:data.destination,routeKind:'MAIN'};
  const sources={MAIN:modern?data.f6Routes.main:legacy,ALTERNATE:modern?data.f6Routes.alternate:null};
  const routes=new Map();
  for(const kind of kinds){
    const raw=sources[kind],origin=kind==='MAIN'?data.origin:data.destination;
    if(raw?.schema!=='F6_NAVLOG_V1'||raw.status!=='AVAILABLE'){
      routes.set(kind,unavailable(raw?.reason??'OFP NAVLOG UNAVAILABLE'));continue;
    }
    if(raw.routeKind!==kind||raw.origin!==origin||!icao(raw.destination)||raw.destination===origin||
      (kind==='MAIN'&&raw.destination!==data.destination)||!validPoints(raw.points)||
      (kind==='ALTERNATE'&&(raw.points.at(-1).ident!==raw.destination||
        !['APT','AIRPORT'].includes(String(raw.points.at(-1).type).toUpperCase())))){
      routes.set(kind,unavailable('INVALID OFP ROUTE'));continue;
    }
    const points=raw.points.map(p=>({...p}));
    const options=routeOptions[kind]??{};
    const climb=confirmationSet(options.climbSequences,points,['CLIMB','STEP_CLIMB']);
    const descent=confirmationSet(options.descentSequences,points,['DESCENT','STEP_DESCENT']);
    const level=confirmationSet(options.levelOffSequences,points,['CLIMB_LEVEL_OFF','DESCENT_LEVEL_OFF']);
    const routeId=flightId+'/'+kind+'/'+raw.destination;
    const fuel=options.initialFuelLb;
    // Manual first-fix planning override remains explicit; alternate never inherits takeoff FOB.
    const automatic=kind==='MAIN'&&modern&&raw.declaredTakeoff?.source==='OFP_DECLARED_TAKEOFF'&&raw.declaredTakeoff.origin===origin
      ? {...raw.declaredTakeoff,routeId,sequence:0,fixIdent:points[0].ident}:undefined;
    const declared=fuel==null?automatic:{source:'MANUAL_PLANNED_AT_FIX',routeId,sequence:0,fixIdent:points[0].ident,fuel,unit:'LB'};
    const plan=createF6FuelPlan(points,{routeId,regime,modelVersion:'f6-leg-v1',declared,
      zeroFuelWeightLb:data.zeroFuelWeightLb,antiIce,experimentalInitialClimb:kind==='MAIN'&&fuel==null,
      destination:raw.destination,destinationElevationFt:raw.destinationElevationFt,
      climbProfileForLeg:({to})=>climb.has(to.sequence)?CLIMB_CHART_PROFILE:null,
      descentProfileForLeg:({to})=>descent.has(to.sequence)?'VMO_MINUS_25_CLEAN':null,
      levelOffProfileForLeg:({to})=>level.has(to.sequence)?LEVEL_OFF_CRUISE_PROFILE:null});
    if(fuel!=null&&plan.anchor.status!=='AVAILABLE')throw Error(plan.anchor.reason);
    routes.set(kind,{status:'AVAILABLE',origin,destination:raw.destination,destinationElevationFt:raw.destinationElevationFt,plan,actuals:new Map()});
  }
  function snapshot(kind){
    if(!kinds.includes(kind))throw Error('INVALID ROUTE KIND');
    const r=routes.get(kind);
    if(r.status!=='AVAILABLE')return {...r,rows:[]};
    const rows=r.plan.forecast(r.actuals).map((row,i)=>{
      const point=r.plan.baseline.points[i];
      return {...row,
        altitudeFt:point.altitudeFt,distanceNm:point.distanceNm,
        phase:i===0?'FIRST_FIX':row.plannedBasis===ARRIVAL_FIX_BASIS||row.forecastBasis===ARRIVAL_FIX_BASIS?'ARRIVAL_FIX_DESCENT':classifyF6Leg(r.plan.baseline.points[i-1],point)};
    });
    const lastRow=rows.at(-1);
    const terminalInput={last:r.plan.baseline.points.at(-1),destination:r.destination,
      destinationElevationFt:r.destinationElevationFt,zeroFuelWeightLb:data.zeroFuelWeightLb,antiIce};
    const touchdown=Object.freeze({
      planned:experimentalTouchdown({...terminalInput,startFuelLb:lastRow.efobLb}),
      forecast:experimentalTouchdown({...terminalInput,startFuelLb:lastRow.pfobLb})
    });
    return {status:r.status,origin:r.origin,destination:r.destination,anchor:r.plan.anchor,rows,
      // Separate research projection, never a waypoint or actual landing event.
      lastFixPfobLb:lastRow.pfobLb,touchdown};
  }
  function setActual(kind,sequence,fuelLb){
    if(!kinds.includes(kind))throw Error('INVALID ROUTE KIND');
    const r=routes.get(kind);
    if(r.status!=='AVAILABLE')throw Error('ROUTE UNAVAILABLE');
    const candidate=new Map(r.actuals);
    if(fuelLb===null)candidate.delete(sequence);else candidate.set(sequence,fuelLb);
    if(!Number.isInteger(sequence)||sequence<0||sequence>=r.plan.baseline.points.length)throw Error('INVALID FIX');
    r.plan.forecast(candidate); // validate all actuals before committing.
    r.actuals=candidate;
    return snapshot(kind);
  }
  return Object.freeze({flightId,regime,antiIce,snapshot,setActual});
}
