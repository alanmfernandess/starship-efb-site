// Independent research-only replay. No OFP burn, EFOB/PFOB, existing factors,
// UI, persistence or modification of nominal evaluators.
import {mnopPerformance} from './cruise.js';
import {createRcpPrototype} from './rcp-calibration-model.js';
import rcpData from './rcp-calibration-data.js';
import {extractF6HistoricalIntervals} from './f6-historical-observations.js';
const rcp=createRcpPrototype(rcpData);
export const F6_CRUISE_REFERENCE_VERSION='F6_CRUISE_REFERENCE_V1';
const knots=[11000,12000,13000,14500];
const finite=Number.isFinite;
const positive=x=>finite(x)&&x>0;
const nonnegative=x=>finite(x)&&x>=0;
const unavailable=reason=>({status:'UNAVAILABLE',reason});
const profile='SELECTED_NOMINAL_CRUISE_1600_RPM';

// At fixed pressure altitude, ISA and configuration both existing evaluators
// are affine in gross mass between these shared tabulated mass knots.
// Integrate dm/dt=-FF(m) analytically, never extrapolate a missing cell.
// Hours, pounds, lb/h. Re-evaluate both ends of each traversed mass cell.
export function integrateNominalCruise({regime,antiIce,pressureAltitudeFt,isaDeviationC,zeroFuelWeightLb,startFuelLb,elapsedSeconds}={}){
  if(!['MNOP','RCP'].includes(regime)||!['on','off'].includes(antiIce)||
    !finite(pressureAltitudeFt)||!finite(isaDeviationC)||!positive(zeroFuelWeightLb)||
    !positive(startFuelLb)||!positive(elapsedSeconds)||elapsedSeconds>86400)return unavailable('INVALID REPLAY INPUT');
  const initialMass=zeroFuelWeightLb+startFuelLb;
  if(!finite(initialMass)||initialMass>knots.at(-1)||initialMass<=knots[0])return unavailable('MASS OUTSIDE TABLE');
  function read(weightLb){
    if(regime==='MNOP')return mnopPerformance({altitudeFt:pressureAltitudeFt,isaDeviationC,weightLb,antiIce})?.totalFuelFlowLbH;
    const p=rcp({pressure_alt_ft:pressureAltitudeFt,weight_lb:weightLb,isa_delta_c:isaDeviationC,rpm:1600,anti_ice:false,ice_accumulation:false});
    return p.status==='PROTOTYPE_ONLY'?p.fuel_flow_lb_hr_total*(antiIce==='on'?0.9:1):null;
  }
  let mass=initialMass,remaining=elapsedSeconds/3600,burn=0;
  const cells=[];
  while(remaining>0){
    const lower=knots.findLast(w=>w<mass);
    if(lower===undefined)return unavailable('MASS OUTSIDE TABLE');
    const floor=Math.max(lower,zeroFuelWeightLb);
    if(floor>=mass)return unavailable('FUEL EXHAUSTED');
    const a=read(mass),b=read(floor);
    if(!positive(a)||!positive(b))return unavailable('NOMINAL CELL UNAVAILABLE');
    const d=mass-floor,slope=(a-b)/d;
    const timeToFloor=slope===0?d/a:-Math.log1p(-slope*d/a)/slope;
    if(!positive(timeToFloor))return unavailable('NUMERICAL FAILURE');
    const dt=Math.min(remaining,timeToFloor);
    const df=dt===timeToFloor?d:slope===0?a*dt:-a*Math.expm1(-slope*dt)/slope;
    if(!positive(df)||df>d+1e-8)return unavailable('NUMERICAL FAILURE');
    const next=dt===timeToFloor?floor:mass-df;
    if(next<=zeroFuelWeightLb)return unavailable('FUEL EXHAUSTED');
    const endFlow=read(next);
    if(!positive(endFlow))return unavailable('NOMINAL CELL UNAVAILABLE');
    cells.push({startWeightLb:mass,endWeightLb:next,seconds:dt*3600,startFlowLbH:a,endFlowLbH:endFlow});
    burn+=df;mass=next;remaining=dt===remaining?0:remaining-dt;
  }
  if(!positive(burn)||Math.abs(initialMass-mass-burn)>1e-7)return unavailable('MASS BALANCE FAILURE');
  return {status:'AVAILABLE',version:F6_CRUISE_REFERENCE_VERSION,method:'PIECEWISE_AFFINE_EXACT_TIME_V1',
    regime,antiIce,referenceBurnLb:burn,referenceEndFuelLb:startFuelLb-burn,referenceMeanFlowLbH:burn*3600/elapsedSeconds,cells,
    modelApproximation:antiIce==='on'?'EXISTING_APPROXIMATE_ANTI_ICE_CORRECTION':'NOMINAL_TABLE',
    numericalMassClosureLb:Math.abs(initialMass-mass-burn)};
}

// Reuse only the current authoritative interval partition; separate explicit
// replay evidence binds the same endpoint revision ID. A free-text profile,
// equal planned altitudes or a planned regime never authorizes replay.
export function replayF6HistoricalCruise(receipt,scope,confirmations=[]){
  const intervals=extractF6HistoricalIntervals(receipt,scope,confirmations);
  const byId=new Map(confirmations.map(c=>[c.id,c]));
  return intervals.map(sample=>{
    const reject=reason=>({...sample,reference:unavailable(reason),calibrationEligible:false});
    if(sample.qualification!=='OBSERVATION_ONLY')return reject(sample.reason);
    if(sample.actualPhase!=='CRUISE'||sample.profile!==profile)return reject('STABLE NOMINAL CRUISE PROFILE REQUIRED');
    const e=byId.get(sample.id)?.cruiseReplay;
    if(!e||e.confirmed!==true||e.rpm!==1600||e.iceAccumulation!==false||e.representativeConstantConditions!==true||
      e.nominalPowerConfirmed!==true||!finite(e.pressureAltitudeFt)||
      sample.conditions.startPressureAltitudeFt!==e.pressureAltitudeFt||
      sample.conditions.endPressureAltitudeFt!==e.pressureAltitudeFt)
      return reject('CONFIRM ACTUAL CONSTANT CRUISE CONDITIONS');
    const c=sample.conditions,u=sample.uncertainty,eu=e.uncertainty;
    const base={regime:sample.actualRegime,antiIce:sample.antiIce,pressureAltitudeFt:e.pressureAltitudeFt,
      isaDeviationC:c.meanIsaDeviationC,zeroFuelWeightLb:c.zeroFuelWeightLb,startFuelLb:sample.startFuelLb,elapsedSeconds:c.elapsedSeconds};
    const nominal=integrateNominalCruise(base);
    if(nominal.status!=='AVAILABLE')return reject(nominal.reason);
    const residual=sample.actualBurnLb-nominal.referenceBurnLb;
    const shifts={startFuelLb:u.fromFuelLb,elapsedSeconds:u.elapsedSeconds,zeroFuelWeightLb:eu?.zeroFuelWeightLb,
      pressureAltitudeFt:eu?.pressureAltitudeFt,isaDeviationC:eu?.isaDeviationC,endFuelLb:u.toFuelLb};
    const sensitivities=[];
    let sensitivityStatus='COMPLETE_LOCAL_PERTURBATIONS';
    for(const [field,delta] of Object.entries(shifts)){
      if(!nonnegative(delta)){sensitivityStatus='INCOMPLETE_OR_OUTSIDE_DOMAIN';sensitivities.push({field,status:'BOUND NOT DECLARED'});continue;}
      for(const sign of [-1,1]){
        const change=sign*delta;
        const input=field==='endFuelLb'?base:{...base,[field]:base[field]+change};
        const actual=sample.actualBurnLb+(field==='startFuelLb'?change:field==='endFuelLb'?-change:0);
        const q=integrateNominalCruise(input);
        if(q.status!=='AVAILABLE'||!positive(actual)||(field==='endFuelLb'&&sample.endFuelLb+change<0)){
          sensitivityStatus='INCOMPLETE_OR_OUTSIDE_DOMAIN';sensitivities.push({field,change,status:'UNAVAILABLE'});continue;
        }
        sensitivities.push({field,change,status:'AVAILABLE',referenceBurnLb:q.referenceBurnLb,
          residualLb:actual-q.referenceBurnLb,residualChangeLb:actual-q.referenceBurnLb-residual});
      }
    }
    return {...sample,reference:{...nominal,residualLb:residual,ratio:sample.actualBurnLb/nominal.referenceBurnLb,
      sensitivityStatus,sensitivities,uncertaintyMethod:'ONE_AT_A_TIME_NOT_A_CONFIDENCE_INTERVAL',
      modelUncertainty:'NOT_QUANTIFIED',qualification:'MATCHED_NOMINAL_REFERENCE_ONLY',
      factorPolicy:sample.antiIce==='on'?'ANTI_ICE_OBSERVATIONAL_ONLY':'NO_FACTOR_AUTHORIZED'},
      calibrationEligible:false};
  });
}
