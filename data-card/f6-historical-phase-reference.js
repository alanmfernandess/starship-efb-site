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

// Rebuild only current acknowledged intervals. Additional phase-specific
// evidence supplied by an explicit caller is research-only until a compatible
// additive persistence contract exists. No inference from planned waypoint stage.
export function replayF6HistoricalPhases(receipt,scope,confirmations=[]){
  const byId=new Map(confirmations.map(c=>[c.id,c]));
  return extractF6HistoricalIntervals(receipt,scope,confirmations).map(sample=>{
    const confirmation=byId.get(sample.id);
    const evidence=levelOff.has(sample.actualPhase)?confirmation?.cruiseReplay:confirmation?.phaseReplay;
    return {...sample,reference:reconstructHistoricalPhase(sample,evidence),calibrationEligible:false};
  });
}
