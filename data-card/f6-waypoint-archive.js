// F6 wire contract. No credentials, storage, timestamps of waypoint passage,
// computed PFOB or SimBrief leg fuel. Pure JSON, independent of display units.
export const F6_ARCHIVE_SCHEMA='F6_WAYPOINT_ARCHIVE_V1';
// Bump on EVERY change affecting deterministic reconstruction, including
// nominal tables, hybrid proxies, option semantics or projection algorithms.
export const F6_ARCHIVE_MODEL='F6_WAYPOINT_MODEL_20261215_V1';
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const finite=Number.isFinite;
const kinds=['MAIN','ALTERNATE'];
const invalid=()=>{throw Error('INVALID WAYPOINT ARCHIVE');};
const scalar=v=>v===null||typeof v==='string'||typeof v==='boolean'||finite(v);
function pick(source,keys){
  if(!object(source))return {};
  const out={};
  for(const k of keys)if(source[k]!==undefined){
    if(!scalar(source[k]))invalid();
    out[k]=source[k];
  }
  return out;
}
const pointKeys=['sequence','ident','type','stage','altitudeFt','distanceNm','isaDeviationC','oatC','trackTrue','windFrom','windKt','timeLegSeconds'];
const routeKeys=['schema','status','reason','routeKind','origin','destination','destinationElevationFt'];
const takeoffKeys=['source','fuel','unit','origin','confirmedTakeoffPoint','originElevationFt','takeoffWeightLb'];
export function archiveInput(data){
  const out=pick(data,['generatedAt','origin','destination','registration','zeroFuelWeightLb']);
  function route(raw){
    if(!object(raw))return null;
    const r=pick(raw,routeKeys);
    if(raw.points!==undefined){
      if(!Array.isArray(raw.points)||raw.points.length>1000)invalid();
      r.points=raw.points.map(p=>pick(p,pointKeys));
    }
    if(raw.declaredTakeoff!==undefined)r.declaredTakeoff=pick(raw.declaredTakeoff,takeoffKeys);
    return r;
  }
  if(data.f6Routes?.schema==='F6_ROUTES_V1'){
    out.f6Routes={schema:'F6_ROUTES_V1',main:route(data.f6Routes.main),alternate:route(data.f6Routes.alternate)};
  }else if(data.f6Navlog!==undefined)out.f6Navlog=route(data.f6Navlog);
  return out;
}
export const archiveDiversion=value=>pick(value,['confirmed','profile','distanceNm','timeSeconds']);
export function archiveOptions(options){
  const out={};
  for(const kind of kinds){
    const o=options?.[kind];if(!o)continue;
    const p=pick(o,['initialFuelLb']);
    for(const key of ['climbSequences','descentSequences','levelOffSequences'])if(o[key]!==undefined){
      if(!Array.isArray(o[key])||o[key].length>1000||o[key].some(v=>!Number.isInteger(v)))invalid();
      p[key]=[...o[key]];
    }
    if(o.diversion!=null)p.diversion=archiveDiversion(o.diversion);
    out[kind]=p;
  }
  return out;
}
// Object property order from JSONB is not stable. Reject non-JSON values.
export function canonicalF6(value){
  if(scalar(value))return JSON.stringify(value);
  if(Array.isArray(value))return '['+value.map(canonicalF6).join(',')+']';
  if(!object(value))return invalid();
  return '{'+Object.keys(value).sort().map(k=>JSON.stringify(k)+':'+canonicalF6(value[k])).join(',')+'}';
}
export const cloneF6=value=>JSON.parse(canonicalF6(value));
export const sameF6=(a,b)=>canonicalF6(a)===canonicalF6(b);
const fuel=v=>v===null||finite(v)&&v>=0;
export function validateF6Archive(record,currentData){
  if(!object(record)||record.schema!==F6_ARCHIVE_SCHEMA||typeof record.model!=='string'||
    !record.model||record.model.length>100||record.locked!==true||
    !['MNOP','RCP'].includes(record.regime)||!['on','off'].includes(record.antiIce)||
    !object(record.input)||!object(record.options)||!object(record.routes)||!Array.isArray(record.events))invalid();
  if(!sameF6(record.input,archiveInput(record.input))||!sameF6(record.options,archiveOptions(record.options)))invalid();
  const {generatedAt,origin,destination,registration}=record.input;
  if(!Number.isSafeInteger(generatedAt)||generatedAt<=0||!/^[A-Z]{4}$/.test(origin??'')||
    !/^[A-Z]{4}$/.test(destination??'')||origin===destination||!/^[A-Z0-9][A-Z0-9-]{0,15}$/.test(registration??'')||
    record.flightId!==[generatedAt,origin,destination,registration].join('/'))invalid();
  if(currentData&&!sameF6(record.input,archiveInput(currentData)))throw Error('FROZEN OFP INPUT CONFLICT');
  if(Object.keys(record.routes).sort().join('/')!=='ALTERNATE/MAIN')invalid();
  // Reconcile the measurement journal with the stored current state without
  // invoking a model. This is also the guard for historical read-only mode.
  const measured={MAIN:new Map(),ALTERNATE:new Map()};
  let activated=false,everLocked=false;
  for(const e of record.events){
    if(!object(e))invalid();
    if(e.type==='ACTIVATE_DIVERSION'){
      if(activated||!object(e.confirmation)||!sameF6(e.confirmation,archiveDiversion(e.confirmation))||
        e.confirmation.confirmed!==true||e.confirmation.profile!=='AIRBORNE_CLEAN_SHALLOW'||
        !finite(e.confirmation.distanceNm)||e.confirmation.distanceNm<=0||!finite(e.confirmation.timeSeconds)||e.confirmation.timeSeconds<=0||
        !sameF6(e,{type:e.type,confirmation:e.confirmation}))invalid();
      activated=true;everLocked=true;continue;
    }
    if(!['SET','CLEAR'].includes(e.type)||!kinds.includes(e.kind)||!Number.isInteger(e.sequence)||
      !fuel(e.fuelLb)||(e.type==='CLEAR')!==(e.fuelLb===null)||
      !sameF6(e,{type:e.type,kind:e.kind,sequence:e.sequence,fuelLb:e.fuelLb}))invalid();
    const route=record.routes[e.kind];
    if(route?.status!=='AVAILABLE'||e.sequence<0||e.sequence>=route.rows?.length)invalid();
    const map=measured[e.kind];
    if(e.fuelLb===null)map.delete(e.sequence);else{map.set(e.sequence,e.fuelLb);everLocked=true;}
    let prior=Infinity;
    for(const [,v] of [...map].sort((a,b)=>a[0]-b[0])){if(v>prior)invalid();prior=v;}
  }
  if(!everLocked)invalid();
  const rawMain=record.input.f6Routes?.main??record.input.f6Navlog;
  const rawAlternate=record.input.f6Routes?.alternate;
  for(const kind of kinds){
    const r=record.routes[kind],raw=kind==='MAIN'?rawMain:rawAlternate;
    if(!object(r)||!Array.isArray(r.rows)||!['AVAILABLE','UNAVAILABLE'].includes(r.status))invalid();
    if(r.status==='UNAVAILABLE'){
      if(r.rows.length||measured[kind].size||typeof r.reason!=='string')invalid();
      continue;
    }
    if(!raw||!Array.isArray(raw.points)||r.rows.length!==raw.points.length||!r.rows.length||r.rows.length>1000||
      r.origin!==(kind==='MAIN'?origin:destination)||r.destination!==(kind==='MAIN'?destination:raw.destination)||
      typeof r.modelVersion!=='string'||!object(r.anchor)||!Array.isArray(r.actuals))invalid();
    if(!sameF6(r.actuals,[...measured[kind]].sort((a,b)=>a[0]-b[0])))invalid();
    let previous=Infinity;
    for(let i=0;i<r.rows.length;i++){
      const row=r.rows[i];
      if(!object(row)||row.sequence!==i||row.ident!==raw.points[i].ident||!fuel(row.efobLb)||!fuel(row.plannedBurnLb)||
        !(row.reason===null||typeof row.reason==='string')||!(row.plannedBasis===null||typeof row.plannedBasis==='string')||
        typeof row.experimentalPlanLeg!=='boolean'||typeof row.experimentalEfob!=='boolean')invalid();
      if(row.efobLb!==null){if(row.efobLb>previous)invalid();previous=row.efobLb;}
    }
  }
  // Enforce JSON safety, including any stored model evidence fields.
  return cloneF6(record);
}
