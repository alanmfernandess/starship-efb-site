// SCA-only research overlay. Never promotes F6 eligibility or writes PERF FACTOR.
import {decodeF6HistoricalReceipt} from './f6-historical-receipt.js';
import {replayF6HistoricalPhases} from './f6-historical-phase-reference.js';

const phases=['STEP_CLIMB','STEP_DESCENT'];
const finite=Number.isFinite;
const check=(ok,why)=>{if(!ok)throw Error(why);};
const median=values=>{
  const x=values.slice().sort((a,b)=>a-b),i=Math.floor(x.length/2);
  return (x[i]+x[x.length-1-i])/2;
};
const mean=a=>a.reduce((x,y)=>x+y,0)/a.length;

// A private OFP ID alone is not proof of a distinct physical simulator flight.
export function readStepObservations(receipt,scope){
  const d=decodeF6HistoricalReceipt(receipt,scope,null,2);
  if(!d.receipt.archive)return [];
  return replayF6HistoricalPhases(d.receipt,d.scope,d.confirmations).flatMap(x=>{
    const r=x.reference,c=x.conditions;
    if(x.route!=='MAIN'||!phases.includes(x.actualPhase)||x.qualification!=='OBSERVATION_ONLY'||
       x.antiIce!=='off'||r.status!=='AVAILABLE'||r.sensitivityStatus!=='COMPLETE_LOCAL_PERTURBATIONS'||
       !r.sensitivities.length||!r.sensitivities.every(t=>finite(t.residualChangeLb))||
       x.uncertainty.fromFuelLb<=0||x.uncertainty.toFuelLb<=0||x.uncertainty.burnBoundLb<=0||x.uncertainty.elapsedSeconds<=0||!finite(r.ratio)||r.ratio<=0)return [];
    const localLb=Math.max(...r.sensitivities.map(t=>Math.abs(t.residualChangeLb)));
    const noiseLb=x.uncertainty.burnBoundLb+1.05*localLb;
    if(x.actualBurnLb<=noiseLb||r.referenceBurnLb<=noiseLb)return [];
    return [{id:x.id,flightId:x.flightId,revision:x.sourceRevision,historyRevision:receipt.historyRevision,
      phase:x.actualPhase,regime:x.actualRegime,tail:x.tail,profile:x.profile,referenceVersion:r.version,basis:r.basis,
      base:Math.min(c.startPressureAltitudeFt,c.endPressureAltitudeFt),h:Math.max(c.startPressureAltitudeFt,c.endPressureAltitudeFt),
      weight:c.zeroFuelWeightLb+x.startFuelLb,isa:c.meanIsaDeviationC,burnLb:x.actualBurnLb,
      referenceLb:r.referenceBurnLb,noiseLb,timeResidualSeconds:r.timeResidualSeconds,timeBoundSeconds:x.uncertainty.elapsedSeconds}];
  });
}

const stratum=x=>JSON.stringify([x.tail,x.phase,x.regime,x.profile,x.referenceVersion,x.basis,x.base,x.h]);
const span=(rows,key)=>[Math.min(...rows.map(x=>x[key])),Math.max(...rows.map(x=>x[key]))];
export function supportsStep(m,{base,h,weight,isa}){
  return m.base===base&&m.h===h&&weight>=m.weight[0]&&weight<=m.weight[1]&&isa>=m.isa[0]&&isa<=m.isa[1];
}

// Fixed chronological split, one interval per physical flight per phase.
// Thresholds are engineering rejection rules, not demonstrated accuracy.
export function fitSteps(rows,phase){
  check(phases.includes(phase),'STEP_PHASE_REQUIRED');
  const a=rows.filter(x=>x.phase===phase).sort((x,y)=>x.flownAt-y.flownAt);
  check(a.length>=12,'INSUFFICIENT_INDEPENDENT_FLIGHTS');
  check(new Set(a.map(stratum)).size===1,'MIXED_STEP_DOMAIN');
  for(const key of ['flightId','physicalId','flownAt','id'])
    check(new Set(a.map(x=>x[key])).size===a.length,'DEPENDENT_FLIGHTS');
  check(a.every(x=>finite(x.noiseLb)&&x.noiseLb>0&&finite(x.referenceLb)&&x.referenceLb>x.noiseLb&&
    finite(x.burnLb)&&x.burnLb>x.noiseLb&&finite(x.weight)&&finite(x.isa)&&finite(x.timeResidualSeconds)&&
    finite(x.timeBoundSeconds)&&x.timeBoundSeconds>0),'UNRESOLVED_OBSERVATION');
  const cut=Math.floor(2*a.length/3),train=a.slice(0,cut),test=a.slice(cut);
  const ratio=median(train.map(x=>x.burnLb/x.referenceLb));
  check(finite(ratio)&&ratio>=0.95&&ratio<=1.05,'CORRECTION_LIMIT');
  const {base,h,tail,regime,profile,referenceVersion,basis}=a[0];
  const domain={base,h,weight:span(train,'weight'),isa:span(train,'isa')};
  check(test.every(x=>supportsStep(domain,x)),'HOLDOUT_OUTSIDE_DOMAIN');
  const errors=k=>test.map(x=>Math.abs(x.burnLb-k*x.referenceLb));
  const raw=errors(1),corrected=errors(ratio);
  const maeLb=mean(corrected),baselineMaeLb=mean(raw),noiseLb=Math.max(...a.map(x=>x.noiseLb));
  check(maeLb+noiseLb<baselineMaeLb&&Math.max(...corrected)<=Math.max(...raw)&&
    Math.abs(mean(test.map(x=>x.burnLb-ratio*x.referenceLb)))<=Math.abs(mean(test.map(x=>x.burnLb-x.referenceLb))),
    'NO_HOLDOUT_IMPROVEMENT');
  return {...domain,phase,tail,regime,profile,basis,referenceVersion,ratio,training:cut,holdout:test.length,baselineMaeLb,maeLb,
    guardLb:Math.max(...corrected)+noiseLb,noiseLb,
    timeGuardMinutes:Math.max(...test.map(x=>Math.abs(x.timeResidualSeconds)+x.timeBoundSeconds))/60,version:'SCA_FUEL_MEDIAN_1',
    sources:a.map(({flightId,id,revision,historyRevision,physicalId,flownAt})=>({flightId,id,revision,historyRevision,physicalId,flownAt}))};
}

// Model registry lives only inside a scoped F2 session. Re-read all source
// revisions before use. No secrets, new journal, automatic promotion or SQL.
export function createScaCalibration(read){
  let active={},pending=null,epoch=0;
  const reset=()=>{epoch++;active={};pending=null;};
  async function collect(reviews,excludedFlight){
    check(Array.isArray(reviews)&&reviews.length>0&&reviews.length<=200,'REVIEW_REQUIRED');
    const rows=[],seen=new Set(),physical=new Set();
    for(const v of reviews){
      check(v?.verified===true&&typeof v.physicalId==='string'&&v.physicalId.trim()===v.physicalId&&v.physicalId&&
        Number.isSafeInteger(v.flownAt)&&v.flownAt>0&&v.flownAt<Date.now()&&v.flightId!==excludedFlight&&
        !seen.has(v.flightId)&&!physical.has(v.physicalId),'FLIGHT_REVIEW_REQUIRED');
      seen.add(v.flightId);physical.add(v.physicalId);
      const data=await read(v.flightId);
      const row=data.find(x=>x.id===v.id&&x.revision===v.revision&&x.historyRevision===v.historyRevision);
      check(row,'STALE_OR_UNQUALIFIED_OBSERVATION');
      check(v.actualCruiseRegime==='MNOP'||v.actualCruiseRegime==='RCP','ACTUAL_CRUISE_REGIME_REQUIRED');
      // Not a cruise measurement. V2 labels the vertical interval NOT_APPLICABLE.
      // Use separately reviewed adjoining cruise context; never infer from plan.
      rows.push({...row,regime:v.actualCruiseRegime,physicalId:v.physicalId,flownAt:v.flownAt});
    }
    return rows;
  }
  async function propose(phase,reviews,current){
    const token=++epoch;pending=null;
    const input=structuredClone(reviews);
    const rows=await collect(input,current);
    check(token===epoch&&rows.every(x=>x.phase===phase),'STALE_OR_MIXED_PROPOSAL');
    const model=fitSteps(rows,phase);
    pending={model,input,version:model.version+'/'+crypto.randomUUID()};
    return structuredClone({version:pending.version,model});
  }
  async function verify(entry,current){
    const rows=await collect(entry.input,current);
    check(JSON.stringify(fitSteps(rows,entry.model.phase))===JSON.stringify(entry.model),'HISTORY_CHANGED');
  }
  async function apply(version,manual,current){
    const p=pending,token=epoch;
    check(p&&manual===true&&version===p.version,'MANUAL_VERSION_APPROVAL_REQUIRED');
    await verify(p,current);
    check(token===epoch&&p===pending,'STALE_PROPOSAL');
    active[p.model.phase]=p;pending=null;epoch++;
    return state();
  }
  async function modelFor(current){
    const token=epoch,out={};
    for(const [phase,p] of Object.entries(active)){
      await verify(p,current);out[phase]=p.model;
    }
    check(token===epoch,'CALIBRATION_CHANGED');
    return Object.keys(out).length?structuredClone(out):null;
  }
  function state(){return Object.fromEntries(Object.entries(active).map(([phase,p])=>[phase,p.version]));}
  return Object.freeze({reset,propose,apply,modelFor,state});
}
