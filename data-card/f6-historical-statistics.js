// Historical research only. Rebuild current interval partition from receipts;
// never consume cached derived records, legacy factors, or SimBrief fuel.
import {canonicalF6} from './f6-waypoint-archive.js';
import {replayF6HistoricalCruise,F6_CRUISE_REFERENCE_VERSION} from './f6-historical-cruise-reference.js';

export const F6_STATISTICS_VERSION='F6_FLIGHT_CLUSTER_STATISTICS_V1';
const key=canonicalF6;
const finite=Number.isFinite;
const sum=xs=>xs.reduce((s,x)=>s+x,0);
const median=xs=>{
  const a=[...xs].sort((x,y)=>x-y),i=Math.floor(a.length/2);
  return a.length%2?a[i]:(a[i-1]+a[i])/2;
};

// Equal-tailed exact sign/order-statistic interval for the population median
// under IID continuous flight ratios. No normality or segment independence.
// At n<6 a finite two-sided interval cannot attain 95% coverage.
function conditionalMedianInterval(xs){
  const n=xs.length,a=[...xs].sort((x,y)=>x-y);
  // Binomial probabilities from the mode, rescaled to avoid underflow.
  const m=Math.floor(n/2),p=Array(n+1).fill(0);p[m]=1;
  for(let j=m;j>0;j--)p[j-1]=p[j]*j/(n-j+1);
  for(let j=m;j<n;j++)p[j+1]=p[j]*(n-j)/(j+1);
  const norm=sum(p);
  let tail=0,k=0;
  for(let j=0;j<m;j++){
    tail+=p[j]/norm;
    if(2*tail>0.05)break;
    k=j+1;
  }
  if(!k)return null;
  return {lower:a[k-1],upper:a[n-k],nominalCoverage:0.95,
    attainedCoverage:1-2*sum(p.slice(0,k))/norm,
    assumption:'IID_CONTINUOUS_FLIGHT_RATIOS_NOT_VERIFIED',
    excludesMeasurementAndModelUncertainty:true};
}

// Exact observed burn telescoping: each physical waypoint measurement enters
// with coefficient +1 or -1; shared interior endpoints cancel. Reject
// inconsistent uncertainty declarations instead of selecting a convenient one.
// Residual perturbations use the same change at shared endpoints; reference
// dependence on start mass remains, so the residual need not cancel.
function flightSummary(samples){
  const endpoints=new Map();
  for(const s of samples){
    for(const [seq,revision,fuel,bound,coef,field] of [
      [s.from,s.fromRevision,s.startFuelLb,s.uncertainty.fromFuelLb,1,'startFuelLb'],
      [s.to,s.toRevision,s.endFuelLb,s.uncertainty.toFuelLb,-1,'endFuelLb']]){
      const id=key([s.route,seq,revision]);
      let e=endpoints.get(id);
      if(!e){e={id,fuel,bound,coef:0,minus:0,plus:0};endpoints.set(id,e);}
      if(e.fuel!==fuel||e.bound!==bound)return {status:'EXCLUDED',reason:'INCONSISTENT_SHARED_ENDPOINT_UNCERTAINTY'};
      e.coef+=coef;
      const scenarios=s.reference.sensitivities.filter(x=>x.field===field&&x.status==='AVAILABLE');
      if(scenarios.length!==2||scenarios.some(x=>!finite(x.residualChangeLb)))
        return {status:'EXCLUDED',reason:'ENDPOINT_SENSITIVITY_UNAVAILABLE'};
      e.minus+=scenarios[0].residualChangeLb;e.plus+=scenarios[1].residualChangeLb;
    }
  }
  const observedBurnLb=sum(samples.map(s=>s.actualBurnLb)),referenceBurnLb=sum(samples.map(s=>s.reference.referenceBurnLb));
  const observedBurnBoundLb=sum([...endpoints.values()].map(e=>Math.abs(e.coef)*e.bound));
  const residualLb=observedBurnLb-referenceBurnLb;
  if(!finite(observedBurnBoundLb)||!finite(referenceBurnLb)||referenceBurnLb<=0||
    !finite(observedBurnLb)||observedBurnLb<=observedBurnBoundLb)return {status:'EXCLUDED',reason:'FLIGHT_BURN_NOT_RESOLVED'};
  return {status:'DESCRIPTIVE_ONLY',flightId:samples[0].flightId,intervalCount:samples.length,
    observedBurnLb,referenceBurnLb,residualLb,ratio:observedBurnLb/referenceBurnLb,
    observedBurnBoundLb,sharedEndpointCount:[...endpoints.values()].filter(e=>e.coef===0).length,
    endpointResidualScenarios:[...endpoints.values()].map(e=>({endpoint:e.id,changeLb:e.bound,
      minusResidualChangeLb:e.minus,plusResidualChangeLb:e.plus})),
    uncertaintyMethod:'SHARED_ENDPOINT_SCENARIOS_NOT_JOINT_RESIDUAL_BOUND'};
}
function summarize(flights){
  if(!flights.length)return null;
  const ratios=flights.map(f=>f.ratio),center=median(ratios);
  return {distinctFlightCount:ratios.length,intervalCount:sum(flights.map(f=>f.intervalCount)),
    medianObservedReferenceRatio:center,medianAbsoluteDeviation:median(ratios.map(x=>Math.abs(x-center))),
    minRatio:Math.min(...ratios),maxRatio:Math.max(...ratios),
    conditionalMedianInterval95:conditionalMedianInterval(ratios),
    modelUncertainty:'NOT_QUANTIFIED',inferenceQualified:false,calibrationEligible:false,
    reason:'REPRESENTATIVENESS_AND_MODEL_UNCERTAINTY_NOT_VALIDATED'};
}

// A trusted caller must supply one latest receipt per flight and an explicit
// legacy-overlap review; an omitted review cannot qualify a new statistic.
// Exact PA/ISA strata are deliberately conservative until validated bins exist.
export function analyzeF6HistoricalFlights(sources){
  if(!Array.isArray(sources))throw Error('INVALID HISTORICAL SOURCES');
  const books=new Map(),seen=new Set(),groups=new Map(),excluded=[];
  for(const source of sources){
    const s=source?.scope;
    if(!s||typeof s.book!=='string')throw Error('INVALID HISTORICAL SOURCE');
    if(books.has(s.book)&&books.get(s.book)!==s.generation)throw Error('MIXED PERFORMANCE GENERATIONS');
    books.set(s.book,s.generation);
    const flight=key([s.book,s.generation,s.tail,s.flightId]);
    if(seen.has(flight))throw Error('DUPLICATE HISTORICAL FLIGHT');
    seen.add(flight);
    for(const x of replayF6HistoricalCruise(source.receipt,s,source.confirmations)){
      let reason=null;
      if(x.reference.status!=='AVAILABLE')reason=x.reference.reason;
      else if(x.antiIce!=='off')reason='ANTI ICE OBSERVATIONAL ONLY';
      else if(x.reference.sensitivityStatus!=='COMPLETE_LOCAL_PERTURBATIONS')reason='INCOMPLETE REFERENCE SENSITIVITY';
      else if(source.legacyOverlapReview!=='CONFIRMED_NO_OVERLAP')reason='LEGACY OVERLAP NOT CLEARED';
      if(reason){excluded.push({id:x.id,flightId:x.flightId,reason});continue;}
      const stratum={book:x.book,generation:x.generation,tail:x.tail,archiveModel:x.archiveModel,
        routeModel:x.routeModel,referenceVersion:F6_CRUISE_REFERENCE_VERSION,route:x.route,kind:x.kind,
        phase:x.actualPhase,regime:x.actualRegime,antiIce:x.antiIce,profile:x.profile,
        pressureAltitudeFt:x.conditions.startPressureAltitudeFt,isaDeviationC:x.conditions.meanIsaDeviationC};
      const k=key(stratum);
      if(!groups.has(k))groups.set(k,{stratum,flights:new Map()});
      const g=groups.get(k);
      if(!g.flights.has(flight))g.flights.set(flight,[]);
      g.flights.get(flight).push(x);
    }
  }
  const results=[];
  for(const g of groups.values()){
    const flights=[];
    for(const xs of g.flights.values()){
      const f=flightSummary(xs);
      if(f.status==='EXCLUDED'){for(const x of xs)excluded.push({id:x.id,flightId:x.flightId,reason:f.reason});}
      else flights.push(f);
    }
    results.push({stratum:g.stratum,flights,statistics:summarize(flights)});
  }
  return {version:F6_STATISTICS_VERSION,groups:results,excluded,calibrationEligible:false};
}
