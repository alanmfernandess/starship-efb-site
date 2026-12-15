// Experimental historical observations; no factor computation/application,
// storage, RPC, UI, planning regime inference, PFOB or SimBrief fuel estimates.
// Source: latest acknowledged compatible archive, scoped by the trusted caller.
import {F6_ARCHIVE_MODEL,canonicalF6} from './f6-waypoint-archive.js';
import {restoreF6WaypointSession} from './f6-waypoint-session.js';

export const F6_HISTORY_VERSION='F6_HISTORY_OBSERVATION_V1';
const finite=Number.isFinite;
const nonneg=x=>finite(x)&&x>=0;
const positive=x=>finite(x)&&x>0;
const phases=new Set(['CRUISE','CLIMB','DESCENT','STEP_CLIMB','STEP_DESCENT','CLIMB_LEVEL_OFF','DESCENT_LEVEL_OFF','ARRIVAL_FIX_DESCENT']);
const cruise=new Set(['CRUISE','CLIMB_LEVEL_OFF','DESCENT_LEVEL_OFF']);
const kinds=['MAIN','ALTERNATE'];
const fail=()=>{throw Error('INVALID HISTORICAL SOURCE');};
const key=parts=>canonicalF6(parts);

// All evidence is explicit operator-confirmed observation, not inferred from
// an OFP, receipt timestamp, plan options, or selected F2 regime.
function assess(c,actualBurnLb){
  if(!c)return {qualification:'UNCONFIRMED',reason:'CONFIRM ACTUAL INTERVAL'};
  const x=c.conditions;
  if(c.confirmed!==true||!x||x.homogeneousProfile!==true||!phases.has(x.phase)||
    !(cruise.has(x.phase)?['MNOP','RCP'].includes(x.regime):x.regime==='NOT_APPLICABLE')||
    !['on','off'].includes(x.antiIce)||typeof x.profile!=='string'||!x.profile.trim()||x.profile.length>80||
    !positive(x.elapsedSeconds)||!positive(x.distanceNm)||!positive(x.zeroFuelWeightLb)||
    !finite(x.startPressureAltitudeFt)||!finite(x.endPressureAltitudeFt)||
    !finite(x.meanIsaDeviationC)||!finite(x.meanAlongTrackWindKt))
    return {qualification:'REJECTED',reason:'INCOMPLETE OR MIXED ACTUAL CONDITIONS'};
  const u=c.uncertainty;
  // Declared absolute bounds, not standard deviations or inferred precision.
  if(!u||!nonneg(u.fromFuelLb)||!nonneg(u.toFuelLb)||!nonneg(u.elapsedSeconds))
    return {qualification:'REJECTED',reason:'MEASUREMENT BOUNDS REQUIRED'};
  const burnBoundLb=u.fromFuelLb+u.toFuelLb;
  if(!finite(burnBoundLb)||actualBurnLb<=burnBoundLb||x.elapsedSeconds<=u.elapsedSeconds)
    return {qualification:'REJECTED',reason:'SIGNAL NOT RESOLVED'};
  const low=3600*(actualBurnLb-burnBoundLb)/(x.elapsedSeconds+u.elapsedSeconds);
  const high=3600*(actualBurnLb+burnBoundLb)/(x.elapsedSeconds-u.elapsedSeconds);
  const nominal=3600*actualBurnLb/x.elapsedSeconds;
  if(![low,high,nominal].every(positive))return {qualification:'REJECTED',reason:'INVALID FLOW BOUNDS'};
  return {qualification:'OBSERVATION_ONLY',reason:'ACTUAL-CONDITION MODEL REPLAY REQUIRED',
    actualPhase:x.phase,actualRegime:x.regime,antiIce:x.antiIce,profile:x.profile.trim(),
    conditions:{elapsedSeconds:x.elapsedSeconds,distanceNm:x.distanceNm,zeroFuelWeightLb:x.zeroFuelWeightLb,
      startPressureAltitudeFt:x.startPressureAltitudeFt,endPressureAltitudeFt:x.endPressureAltitudeFt,
      meanIsaDeviationC:x.meanIsaDeviationC,meanAlongTrackWindKt:x.meanAlongTrackWindKt},
    uncertainty:{fromFuelLb:u.fromFuelLb,toFuelLb:u.toFuelLb,elapsedSeconds:u.elapsedSeconds,burnBoundLb},
    actualFlowLbH:nominal,actualFlowBoundsLbH:[low,high]};
}

// Derive one current, non-overlapping partition: consecutive measured points,
// never all possible pairs. A gap is a SPAN, not a set of per-leg samples.
// Confirmation IDs bind both endpoint SET revisions and the full private scope.
// An intervening measurement changes the partition; a correction changes the ID.
export function extractF6HistoricalIntervals(receipt,scope,confirmations=[]){
  if(!scope||typeof scope.book!=='string'||!scope.book||!Number.isSafeInteger(scope.generation)||scope.generation<0||
    !receipt||receipt.performanceGeneration!==scope.generation||!Number.isSafeInteger(receipt.revision)||receipt.revision<1||
    !receipt.archive||receipt.archive.model!==F6_ARCHIVE_MODEL||receipt.archive.events?.length!==receipt.revision||
    !Array.isArray(confirmations))fail();
  const a=restoreF6WaypointSession(receipt.archive).exportArchive();
  if(a.flightId!==scope.flightId||a.input.registration!==scope.tail)fail();
  const byId=new Map();
  for(const c of confirmations){
    if(!c||typeof c.id!=='string'||byId.has(c.id))throw Error('DUPLICATE OR INVALID HISTORICAL CONFIRMATION');
    byId.set(c.id,c);
  }
  const endpoints={MAIN:new Map(),ALTERNATE:new Map()};
  let activated=false;
  a.events.forEach((e,i)=>{
    if(e.type==='ACTIVATE_DIVERSION'){activated=true;return;}
    if(e.type==='CLEAR')endpoints[e.kind].delete(e.sequence);
    else endpoints[e.kind].set(e.sequence,i+1);
  });
  const samples=[];
  for(const route of kinds){
    const r=a.routes[route];
    if(r.status!=='AVAILABLE'||(route==='ALTERNATE'&&!activated))continue;
    for(let i=1;i<r.actuals.length;i++){
      const [from,startFuelLb]=r.actuals[i-1],[to,endFuelLb]=r.actuals[i];
      const fromRevision=endpoints[route].get(from),toRevision=endpoints[route].get(to);
      const id=key([F6_HISTORY_VERSION,scope.book,scope.generation,scope.tail,a.flightId,a.model,route,from,to,fromRevision,toRevision]);
      const actualBurnLb=startFuelLb-endFuelLb;
      const before=r.rows[from],after=r.rows[to],legs=r.rows.slice(from+1,to+1);
      const plannedBurnLb=finite(before.efobLb)&&finite(after.efobLb)?before.efobLb-after.efobLb:null;
      const result=assess(byId.get(id),actualBurnLb);
      samples.push({id,version:F6_HISTORY_VERSION,book:scope.book,generation:scope.generation,tail:scope.tail,
        flightId:a.flightId,archiveModel:a.model,routeModel:r.modelVersion,route,from,to,fromRevision,toRevision,
        sourceRevision:receipt.revision,kind:to===from+1?'ADJACENT':'SPAN',fromIdent:before.ident,toIdent:after.ident,
        startFuelLb,endFuelLb,actualBurnLb,plannedBurnLb,
        plannedResidualLb:plannedBurnLb===null?null:actualBurnLb-plannedBurnLb,
        plannedExperimental:before.experimentalEfob||after.experimentalEfob||legs.some(l=>l.experimentalPlanLeg),
        ...result,calibrationEligible:false});
    }
  }
  return samples;
}

// A collection must contain at most one authoritative current receipt for
// each flight. Do not concatenate historical revisions or mix reset generations.
// Counts are descriptive, never effective independent segment sample sizes.
export function collectF6HistoricalObservations(sources){
  if(!Array.isArray(sources))fail();
  const books=new Map(),flights=new Set(),samples=[],groups=new Map();
  for(const source of sources){
    const s=source?.scope;
    if(!s||typeof s.book!=='string')fail();
    if(books.has(s.book)&&books.get(s.book)!==s.generation)throw Error('MIXED PERFORMANCE GENERATIONS');
    books.set(s.book,s.generation);
    const flight=key([s.book,s.generation,s.tail,s.flightId]);
    if(flights.has(flight))throw Error('DUPLICATE HISTORICAL FLIGHT');
    flights.add(flight);
    for(const item of extractF6HistoricalIntervals(source.receipt,s,source.confirmations)){
      samples.push(item);
      if(item.qualification!=='OBSERVATION_ONLY')continue;
      const stratum=[item.book,item.generation,item.tail,item.archiveModel,item.routeModel,item.route,item.kind,item.actualPhase,item.actualRegime,item.antiIce,item.profile];
      const groupKey=key(stratum);
      if(!groups.has(groupKey))groups.set(groupKey,{stratum,intervalCount:0,flights:new Set()});
      const g=groups.get(groupKey);g.intervalCount++;g.flights.add(item.flightId);
    }
  }
  return {samples,groups:[...groups.values()].map(g=>({stratum:g.stratum,intervalCount:g.intervalCount,
    distinctFlightCount:g.flights.size,calibrationEligible:false}))};
}
