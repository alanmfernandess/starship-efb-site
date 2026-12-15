// Research-only actual-condition phase replay. No planning time/burn, factors,
// runtime import or new archive model. Additional phase evidence is not persisted by V1.
import {climbChart,descentChart,CLIMB_CHART_PROFILE} from './f6-phase-charts.js';
import {integrateNominalCruise} from './f6-historical-cruise-reference.js';
import {extractF6HistoricalIntervals} from './f6-historical-observations.js';

export const F6_PHASE_REFERENCE_VERSION='F6_PHASE_REFERENCE_V1';
const finite=Number.isFinite;
const positive=x=>finite(x)&&x>0;
const unavailable=reason=>({status:'UNAVAILABLE',reason,version:F6_PHASE_REFERENCE_VERSION,calibrationEligible:false});
const levelOff=new Set(['CLIMB_LEVEL_OFF','DESCENT_LEVEL_OFF']);
const ascent=new Set(['CLIMB','STEP_CLIMB']);
const descent=new Set(['DESCENT','STEP_DESCENT','ARRIVAL_FIX_DESCENT']);

// Actual-condition comparison only: chart time is not forced to match measured
// time; deviations are explicitly reported. No fit to AFOB or time scaling.
export function reconstructHistoricalPhase(sample,evidence){
  if(sample?.qualification!=='OBSERVATION_ONLY')return unavailable('QUALIFIED ACTUAL INTERVAL REQUIRED');
  const {actualPhase:phase,actualRegime:regime,antiIce,profile,startFuelLb,endFuelLb,actualBurnLb,conditions:c}=sample;
  if(!c||![c.startPressureAltitudeFt,c.endPressureAltitudeFt].every(finite)||
    !positive(c.elapsedSeconds)||!positive(c.zeroFuelWeightLb)||!positive(startFuelLb)||
    !finite(endFuelLb)||endFuelLb<0||!positive(actualBurnLb)||actualBurnLb!==startFuelLb-endFuelLb)
    return unavailable('INVALID ACTUAL INTERVAL');
  if(!['on','off'].includes(antiIce))return unavailable('ANTI ICE UNCONFIRMED');
  const h0=c.startPressureAltitudeFt,h1=c.endPressureAltitudeFt,zfw=c.zeroFuelWeightLb;
  const weight=zfw+startFuelLb;
  let result,sourceClass,method;
  if(levelOff.has(phase)){
    if(profile!=='SELECTED_NOMINAL_CRUISE_1600_RPM'||h0!==h1||
      evidence?.confirmed!==true||evidence.rpm!==1600||evidence.iceAccumulation!==false||
      evidence.representativeConstantConditions!==true||evidence.nominalPowerConfirmed!==true||
      evidence.pressureAltitudeFt!==h0)
      return unavailable('CONFIRM ACTUAL STABLE LEVEL OFF');
    result=integrateNominalCruise({regime,antiIce,pressureAltitudeFt:h0,isaDeviationC:c.meanIsaDeviationC,
      zeroFuelWeightLb:zfw,startFuelLb,elapsedSeconds:c.elapsedSeconds});
    if(result.status!=='AVAILABLE')return unavailable(result.reason);
    method=result.method;sourceClass='NOMINAL_CRUISE_EVALUATOR_LEVEL_OFF';
    result={burnLb:result.referenceBurnLb,timeMinutes:c.elapsedSeconds/60,basis:result.version};
  }else if(ascent.has(phase)||descent.has(phase)){
    if(regime!=='NOT_APPLICABLE'||evidence?.confirmed!==true||evidence.iceAccumulation!==false||
      evidence.uninterruptedProfile!==true||evidence.cleanConfiguration!==true)
      return unavailable('CONFIRM ACTUAL CLEAN UNINTERRUPTED PROFILE');
    if(ascent.has(phase)){
      if(profile!==CLIMB_CHART_PROFILE||evidence.rpm!==1600||evidence.ittC!==800||
        evidence.chartSpeedScheduleConfirmed!==true||!finite(evidence.fromOatC)||!finite(evidence.toOatC)||
        h1<=h0)return unavailable('CLIMB PROFILE OR OAT UNCONFIRMED');
      if(phase==='CLIMB'){
        // The full-climb chart uses one origin mass, not the local leg mass.
        if(evidence.seaLevelChartOriginConfirmed!==true||!positive(evidence.phaseStartFuelLb)||
          evidence.phaseStartFuelLb<startFuelLb||(h0===0&&evidence.phaseStartFuelLb!==startFuelLb))
          return unavailable('CONFIRM ORIGINAL AIRBORNE CLIMB MASS');
        sourceClass='AFM_DIGITIZED_CLIMB_REFERENCE';
      }else{
        // A step at altitude is not the chart's sea-level climb. Explicitly
        // opt into a differential scenario; never call it AFM performance.
        if(evidence.experimentalStepScenarioConfirmed!==true||h0<4000||
          evidence.phaseStartFuelLb!==startFuelLb)return unavailable('STEP CLIMB REFERENCE UNSUPPORTED');
        sourceClass='EXPERIMENTAL_STEP_CLIMB_CHART_DIFFERENCE';
      }
      result=climbChart({fromAltitudeFt:h0,toAltitudeFt:h1,fromOatC:evidence.fromOatC,
        toOatC:evidence.toOatC,initialClimbWeightLb:zfw+evidence.phaseStartFuelLb,antiIce,profile});
      method='CUMULATIVE_CHART_DIFFERENCE';
    }else{
      // Source profile ends at 5000 ft PA. Do not treat the readable trace
      // below it as a validated configured approach or invent anti-ice flow.
      if(profile!=='VMO_MINUS_25_CLEAN'||evidence.chartDescentProfileConfirmed!==true||
        antiIce!=='off'||h0<=h1||h1<5000||h0>39000)
        return unavailable('DESCENT OUTSIDE CONFIRMED CHART PROFILE');
      if(phase==='STEP_DESCENT'&&evidence.experimentalStepScenarioConfirmed!==true)
        return unavailable('STEP DESCENT REFERENCE UNSUPPORTED');
      sourceClass=phase==='STEP_DESCENT'?'EXPERIMENTAL_STEP_DESCENT_CHART_DIFFERENCE':'AFM_DIGITIZED_CLEAN_DESCENT_REFERENCE';
      result=descentChart({fromAltitudeFt:h0,toAltitudeFt:h1,profile});
      method='CUMULATIVE_CHART_DIFFERENCE';
    }
    if(result.status!=='AVAILABLE')return unavailable(result.reason);
  }else return unavailable('PHASE OR TRANSITION REFERENCE UNSUPPORTED');
  if(!positive(result.burnLb)||result.burnLb>=startFuelLb||!positive(result.timeMinutes))
    return unavailable('REFERENCE FUEL OR TIME INVALID');
  return {status:'AVAILABLE',version:F6_PHASE_REFERENCE_VERSION,method,sourceClass,basis:result.basis,
    referenceBurnLb:result.burnLb,referenceEndFuelLb:startFuelLb-result.burnLb,
    referenceTimeSeconds:result.timeMinutes*60,actualTimeSeconds:c.elapsedSeconds,
    timeResidualSeconds:c.elapsedSeconds-result.timeMinutes*60,referenceStillAirDistanceNm:result.distanceNm??null,
    residualLb:actualBurnLb-result.burnLb,ratio:actualBurnLb/result.burnLb,
    qualification:'PHASE_REFERENCE_OBSERVATIONAL_ONLY',modelUncertainty:'NOT_QUANTIFIED',
    sensitivityStatus:'NOT_EVALUATED',factorPolicy:'NO_FACTOR_AUTHORIZED',calibrationEligible:false};
}

// Local perturbations of declared absolute measurement bounds; not a joint
// interval, probability distribution, or quantified model uncertainty.
// Shared origin FOB and equal level-off PA are moved together, not twice.
export function analyzeF6PhaseSensitivity(sample,evidence){
  const nominal=reconstructHistoricalPhase(sample,evidence);
  if(nominal.status!=='AVAILABLE')return nominal;
  const c=sample.conditions,u=sample.uncertainty,eu=evidence?.uncertainty;
  const isLevel=levelOff.has(sample.actualPhase),isClimb=ascent.has(sample.actualPhase);
  const sharedOrigin=isClimb&&(sample.actualPhase==='STEP_CLIMB'||c.startPressureAltitudeFt===0);
  const fields=[['startFuelLb',u?.fromFuelLb],['endFuelLb',u?.toFuelLb],['elapsedSeconds',u?.elapsedSeconds]];
  if(isLevel)fields.push(['pressureAltitudeFt',eu?.pressureAltitudeFt],['isaDeviationC',eu?.isaDeviationC],['zeroFuelWeightLb',eu?.zeroFuelWeightLb]);
  else fields.push(['startPressureAltitudeFt',eu?.startPressureAltitudeFt],['endPressureAltitudeFt',eu?.endPressureAltitudeFt]);
  if(isClimb){
    fields.push(['zeroFuelWeightLb',eu?.zeroFuelWeightLb],['fromOatC',eu?.fromOatC],['toOatC',eu?.toOatC]);
    if(!sharedOrigin)fields.push(['phaseStartFuelLb',eu?.phaseStartFuelLb]);
  }
  const sensitivities=[];
  let complete=true;
  for(const [field,bound] of fields){
    if(!finite(bound)||bound<0){
      complete=false;sensitivities.push({field,status:'BOUND NOT DECLARED OR INVALID'});continue;
    }
    for(const sign of [-1,1]){
      const change=sign*bound;
      const q={...sample,conditions:{...c}},e={...evidence};
      if(field==='startFuelLb'||field==='endFuelLb'){
        q[field]+=change;
        if(field==='startFuelLb'&&sharedOrigin)e.phaseStartFuelLb+=change;
        q.actualBurnLb=q.startFuelLb-q.endFuelLb;
      }else if(field==='pressureAltitudeFt'){
        q.conditions.startPressureAltitudeFt+=change;q.conditions.endPressureAltitudeFt+=change;e.pressureAltitudeFt+=change;
      }else if(field==='isaDeviationC')q.conditions.meanIsaDeviationC+=change;
      else if(field==='fromOatC'||field==='toOatC'||field==='phaseStartFuelLb')e[field]+=change;
      else q.conditions[field]+=change;
      // A chart origin at SL is a structural assumption, not a freely
      // varying actual starting altitude. A nonzero shift requires a new model.
      const changedOrigin=isClimb&&sample.actualPhase==='CLIMB'&&c.startPressureAltitudeFt===0&&field==='startPressureAltitudeFt'&&change!==0;
      const ref=changedOrigin?unavailable('SEA LEVEL ORIGIN SHIFT UNSUPPORTED'):reconstructHistoricalPhase(q,e);
      if(ref.status!=='AVAILABLE'){
        complete=false;sensitivities.push({field,change,status:'UNAVAILABLE',reason:ref.reason});continue;
      }
      sensitivities.push({field,change,status:'AVAILABLE',referenceBurnLb:ref.referenceBurnLb,
        residualLb:ref.residualLb,residualChangeLb:ref.residualLb-nominal.residualLb,
        referenceTimeSeconds:ref.referenceTimeSeconds,timeResidualSeconds:ref.timeResidualSeconds,
        timeResidualChangeSeconds:ref.timeResidualSeconds-nominal.timeResidualSeconds});
    }
  }
  return {...nominal,sensitivityStatus:complete?'COMPLETE_LOCAL_PERTURBATIONS':'INCOMPLETE_OR_OUTSIDE_DOMAIN',
    sensitivities,uncertaintyMethod:'ONE_AT_A_TIME_NOT_A_CONFIDENCE_INTERVAL',
    sharedInputs:sharedOrigin?['START_FOB_AND_CLIMB_ORIGIN_FOB']:isLevel?['LEVEL_OFF_PRESSURE_ALTITUDE']:[],
    correlationLimits:'JOINT_MEASUREMENT_AND_MODEL_UNCERTAINTY_NOT_QUANTIFIED'};
}

// Rebuild only current acknowledged intervals. Additional phase-specific
// evidence supplied by an explicit caller is research-only until a compatible
// additive persistence contract exists. No inference from planned waypoint stage.
export function replayF6HistoricalPhases(receipt,scope,confirmations=[]){
  const byId=new Map(confirmations.map(c=>[c.id,c]));
  return extractF6HistoricalIntervals(receipt,scope,confirmations).map(sample=>{
    const confirmation=byId.get(sample.id);
    // V2 persists phaseReplay for level-offs as well. Keep the earlier
    // in-memory research path for V1, never substitute it on a V2 receipt.
    const evidence=receipt.historyContractVersion===2?confirmation?.phaseReplay:
      levelOff.has(sample.actualPhase)?confirmation?.cruiseReplay:confirmation?.phaseReplay;
    return {...sample,reference:analyzeF6PhaseSensitivity(sample,evidence),calibrationEligible:false};
  });
}
