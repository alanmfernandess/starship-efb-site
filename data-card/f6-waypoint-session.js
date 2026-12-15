// F6 waypoint UI state, separate from F5 flight events and AFM calibration.
// No storage, RPC, implicit route joining or SimBrief fuel estimates.
import {createF6FuelPlan} from './f6-initial-anchor.js';
import {classifyF6Leg,LEVEL_OFF_CRUISE_PROFILE} from './f6-leg-performance.js';
import {CLIMB_CHART_PROFILE} from './f6-phase-charts.js';
import {ARRIVAL_FIX_BASIS,LOW_ARRIVAL_FIX_BASIS} from './f6-descent-bridge.js';
const arrivalBases=new Set([ARRIVAL_FIX_BASIS,LOW_ARRIVAL_FIX_BASIS]);
import {experimentalTouchdown} from './f6-terminal-approach.js';
import {F6_ARCHIVE_SCHEMA,F6_ARCHIVE_MODEL,archiveInput,archiveOptions,archiveDiversion,cloneF6,sameF6,validateF6Archive} from './f6-waypoint-archive.js';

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
  // Own the normalized inputs; later changes to the OFP object cannot change a frozen plan.
  data=archiveInput(data);routeOptions=archiveOptions(routeOptions);
  const flightId=[data.generatedAt,data.origin,data.destination,data.registration].join('/');
  const events=[];
  const modern=data.f6Routes?.schema==='F6_ROUTES_V1';
  const legacy={...data.f6Navlog,origin:data.origin,destination:data.destination,routeKind:'MAIN'};
  const sources={MAIN:modern?data.f6Routes.main:legacy,ALTERNATE:modern?data.f6Routes.alternate:null};
  const routes=new Map();
  let basisLocked=false;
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
    const diversion=kind==='ALTERNATE'&&options.diversion!=null?Object.freeze({...options.diversion}):null;
    if(diversion&&fuel!=null)throw Error('DIVERSION CONFLICTS WITH MANUAL FIRST FIX FOB');
    const main=routes.get('MAIN');
    const declaredFor=(startFuelLb,connection)=>connection?{
      source:'EXPERIMENTAL_DIVERSION_CONNECTOR',routeId,sequence:0,fixIdent:points[0].ident,
      connector:{confirmation:connection,from:main?.plan?.baseline.points.at(-1),origin,
        fieldElevationFt:main?.destinationElevationFt,startFuelLb}
    }:fuel==null?automatic:{source:'MANUAL_PLANNED_AT_FIX',routeId,sequence:0,fixIdent:points[0].ident,fuel,unit:'LB'};
    const makePlan=(startFuelLb,connection=diversion)=>createF6FuelPlan(points,{routeId,regime,modelVersion:'f6-leg-v1',declared:declaredFor(startFuelLb,connection),
      zeroFuelWeightLb:data.zeroFuelWeightLb,antiIce,experimentalInitialClimb:kind==='MAIN'&&fuel==null,
      destination:raw.destination,destinationElevationFt:raw.destinationElevationFt,
      climbProfileForLeg:({to})=>climb.has(to.sequence)?CLIMB_CHART_PROFILE:null,
      descentProfileForLeg:({to})=>descent.has(to.sequence)?'VMO_MINUS_25_CLEAN':null,
      levelOffProfileForLeg:({to})=>level.has(to.sequence)?LEVEL_OFF_CRUISE_PROFILE:null});
    const plan=makePlan(main?.plan?.baseline.rows.at(-1).efobLb);
    if(fuel!=null&&plan.anchor.status!=='AVAILABLE')throw Error(plan.anchor.reason);
    routes.set(kind,{status:'AVAILABLE',origin,destination:raw.destination,destinationElevationFt:raw.destinationElevationFt,
      plan,makePlan,diversion,diversionPlan:diversion?plan:null,everMeasured:false,actuals:new Map()});
  }
  function snapshot(kind){
    if(!kinds.includes(kind))throw Error('INVALID ROUTE KIND');
    const r=routes.get(kind);
    if(r.status!=='AVAILABLE')return {...r,rows:[]};
    // Planned alternate EFOB is fixed. Until an alternate AFOB exists,
    // recompute its forecast from the latest MAIN PFOB through the connector.
    // Once alternate actuals exist they dominate forward prediction, not main.
    const main=routes.get('MAIN');
    const active=r.diversion?r.makePlan(main?.plan?.forecast(main.actuals).at(-1).pfobLb,r.diversion):r.plan;
    const plannedRows=r.plan.forecast(r.actuals);
    const forecastRows=r.diversion&&r.actuals.size>0?(r.diversionPlan??r.plan).forecast(r.actuals):active.forecast(r.actuals);
    const rows=plannedRows.map((row,i)=>{
      const forecast=forecastRows[i];
      row={...row,pfobLb:forecast.pfobLb,forecastBurnLb:forecast.forecastBurnLb,
        forecastReason:forecast.forecastReason,forecastBasis:forecast.forecastBasis,
        experimentalPfob:forecast.experimentalPfob};
      const point=r.plan.baseline.points[i];
      return {...row,
        altitudeFt:point.altitudeFt,distanceNm:point.distanceNm,
        phase:i===0?'FIRST_FIX':arrivalBases.has(row.plannedBasis)||arrivalBases.has(row.forecastBasis)?'ARRIVAL_FIX_DESCENT':classifyF6Leg(r.plan.baseline.points[i-1],point)};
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
      lastFixPfobLb:lastRow.pfobLb,touchdown,
      ...(r.diversion?{diversion:Object.freeze({planned:r.plan.anchor,forecast:active.anchor,alternateActualsOverride:r.actuals.size>0})}:{})};
  }
  function setActual(kind,sequence,fuelLb){
    if(!kinds.includes(kind))throw Error('INVALID ROUTE KIND');
    const r=routes.get(kind);
    if(r.status!=='AVAILABLE')throw Error('ROUTE UNAVAILABLE');
    const candidate=new Map(r.actuals);
    if(fuelLb===null)candidate.delete(sequence);else candidate.set(sequence,fuelLb);
    if(!Number.isInteger(sequence)||sequence<0||sequence>=r.plan.baseline.points.length)throw Error('INVALID FIX');
    r.plan.forecast(candidate); // validate all actuals before committing.
    const before=r.actuals.get(sequence)??null;
    r.actuals=candidate;
    if(before!==fuelLb)events.push({type:fuelLb===null?'CLEAR':'SET',kind,sequence,fuelLb});
    if(fuelLb!==null){basisLocked=true;r.everMeasured=true;}
    return snapshot(kind);
  }
  function candidateDiversion(confirmation){
    const main=routes.get('MAIN'),alt=routes.get('ALTERNATE');
    if(main.status!=='AVAILABLE'||alt.status!=='AVAILABLE')throw Error('DIVERSION ROUTE UNAVAILABLE');
    if(alt.diversion)throw Error('DIVERSION ALREADY ACTIVE');
    if(alt.everMeasured)throw Error('ALTERNATE AFOB ALREADY RECORDED');
    if(alt.plan.anchor.source==='MANUAL_PLANNED_AT_FIX')throw Error('CLEAR MANUAL ALTERNATE PLAN FOB FIRST');
    const config=Object.freeze(archiveDiversion(confirmation));
    const current=main.plan.forecast(main.actuals).at(-1).pfobLb;
    const forecast=alt.makePlan(current,config);
    if(forecast.anchor.status!=='AVAILABLE')throw Error(forecast.anchor.reason);
    const forecastRows=forecast.forecast(new Map());
    const touchdown=experimentalTouchdown({last:forecast.baseline.points.at(-1),destination:alt.destination,
      destinationElevationFt:alt.destinationElevationFt,startFuelLb:forecastRows.at(-1).pfobLb,zeroFuelWeightLb:data.zeroFuelWeightLb,antiIce});
    return {alt,config,forecast,touchdown};
  }
  function previewDiversion(confirmation){
    const {forecast,touchdown}=candidateDiversion(confirmation);
    return Object.freeze({anchor:forecast.anchor,touchdown});
  }
  function activateDiversion(confirmation){
    const {alt,config,forecast}=candidateDiversion(confirmation);
    const main=routes.get('MAIN');
    // Before any measurement a linked plan may become the reference. After
    // the first measurement (even if cleared), leave ALL EFOB rows untouched.
    const nextPlan=basisLocked?alt.plan:alt.makePlan(main.plan.baseline.rows.at(-1).efobLb,config);
    alt.plan=nextPlan;alt.diversion=config;alt.diversionPlan=forecast;
    basisLocked=true; // lock scenario as well; no destructive reconstruction.
    events.push({type:'ACTIVATE_DIVERSION',confirmation:config});
    return snapshot('ALTERNATE');
  }
  function exportArchive(){
    if(!basisLocked)throw Error('WAYPOINT BASIS NOT LOCKED');
    const saved={};
    for(const kind of kinds){
      const r=routes.get(kind);
      saved[kind]=r.status!=='AVAILABLE'?{...r,rows:[]}:{
        status:r.status,origin:r.origin,destination:r.destination,anchor:r.plan.anchor,
        modelVersion:r.plan.baseline.modelVersion,rows:r.plan.baseline.rows,
        actuals:[...r.actuals].sort((a,b)=>a[0]-b[0]),diversion:r.diversion,
        diversionAnchor:r.diversionPlan?.anchor??null
      };
    }
    return cloneF6({schema:F6_ARCHIVE_SCHEMA,model:F6_ARCHIVE_MODEL,flightId,regime,antiIce,locked:true,
      input:data,options:routeOptions,routes:saved,events});
  }
  return Object.freeze({flightId,regime,antiIce,snapshot,setActual,previewDiversion,activateDiversion,exportArchive});
}

// Archive carries original EFOB and the accepted local mutations, never PFOB.
// Compatible versions replay and verify ALL stored frozen evidence before
// returning a writable session. Incompatible versions retain data read-only.
export function restoreF6WaypointSession(record,{currentData}={}){
  const saved=validateF6Archive(record,currentData);
  if(saved.model!==F6_ARCHIVE_MODEL){
    const unavailable=()=>{throw Error('WAYPOINT MODEL VERSION UNAVAILABLE');};
    function snapshot(kind){
      if(!kinds.includes(kind))throw Error('INVALID ROUTE KIND');
      const r=saved.routes[kind];
      if(r.status!=='AVAILABLE')return cloneF6(r);
      const raw=kind==='MAIN'?(saved.input.f6Routes?.main??saved.input.f6Navlog):saved.input.f6Routes?.alternate;
      const actuals=new Map(r.actuals);
      const rows=r.rows.map((row,i)=>({...row,altitudeFt:raw.points[i].altitudeFt??null,
        distanceNm:raw.points[i].distanceNm??null,afobLb:actuals.get(i)??null,pfobLb:null,
        forecastBurnLb:null,forecastBasis:null,forecastReason:'WAYPOINT_MODEL_VERSION_UNAVAILABLE',experimentalPfob:false}));
      return cloneF6({status:r.status,origin:r.origin,destination:r.destination,anchor:r.anchor,rows,lastFixPfobLb:null,
        readOnly:true,reason:'WAYPOINT_MODEL_VERSION_UNAVAILABLE'});
    }
    return Object.freeze({flightId:saved.flightId,regime:saved.regime,antiIce:saved.antiIce,readOnly:true,
      snapshot,exportArchive:()=>cloneF6(saved),setActual:unavailable,previewDiversion:unavailable,activateDiversion:unavailable});
  }
  const s=createF6WaypointSession(saved.input,{regime:saved.regime,antiIce:saved.antiIce,routeOptions:saved.options});
  for(const e of saved.events){
    if(e.type==='ACTIVATE_DIVERSION')s.activateDiversion(e.confirmation);
    else s.setActual(e.kind,e.sequence,e.fuelLb);
  }
  if(!sameF6(s.exportArchive(),saved))throw Error('FROZEN WAYPOINT BASIS MISMATCH');
  return s;
}
