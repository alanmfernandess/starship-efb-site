// Build explicit actual-condition evidence. No values inferred from OFP.
import {validF6HistoricalConfirmation} from './f6-historical-receipt.js';
export const phaseOptions=[
 ['CRUISE','CRUISE'],['CLIMB','CLIMB'],['DESCENT','DESCENT'],['STEP_CLIMB','STEP CLB'],['STEP_DESCENT','STEP DSC'],
 ['CLIMB_LEVEL_OFF','CLB LEVEL'],['DESCENT_LEVEL_OFF','DSC LEVEL'],['ARRIVAL_FIX_DESCENT','ARRIVAL DSC']
];
const climb=p=>['CLIMB','STEP_CLIMB'].includes(p);
const level=p=>['CRUISE','CLIMB_LEVEL_OFF','DESCENT_LEVEL_OFF'].includes(p);
export function evidenceSpec(phase){
 const l=level(phase),c=climb(phase);
 if(!phaseOptions.some(([p])=>p===phase))return null;
 const profile=l?'SELECTED_NOMINAL_CRUISE_1600_RPM':c?'ITT_800_1600_RPM':'VMO_MINUS_25_CLEAN';
 const fields=[['elapsedSeconds','TIME · SEC'],['distanceNm','DIST · NM'],['zeroFuelWeightLb','ZFW · LB'],['startPressureAltitudeFt','START PA · FT'],...(l?[]:[['endPressureAltitudeFt','END PA · FT']]),['meanIsaDeviationC','MEAN ISA · °C'],['meanAlongTrackWindKt','MEAN WIND · KT']];
 const bounds=[['fromFuelLb','START FOB · LB'],['toFuelLb','END FOB · LB'],['elapsedSeconds','TIME · SEC']];
 const extra=c?[['fromOatC','START OAT · °C'],['toOatC','END OAT · °C'],['phaseStartFuelLb','CLIMB ORIGIN FOB · LB']]:[];
 const extraBounds=l?[['zeroFuelWeightLb','ZFW · LB'],['pressureAltitudeFt','PA · FT'],['isaDeviationC','ISA · °C']]:[['startPressureAltitudeFt','START PA · FT'],['endPressureAltitudeFt','END PA · FT'],...(c?[['zeroFuelWeightLb','ZFW · LB'],['fromOatC','START OAT · °C'],['toOatC','END OAT · °C'],...(phase==='CLIMB'?[['phaseStartFuelLb','ORIGIN FOB · LB']]:[])]:[])];
 const attest=l?'CONFIRM 1600 RPM · NOMINAL POWER · CONSTANT CONDITIONS · NO ICE ACCUMULATION':c?'CONFIRM CLEAN · ITT 800°C · 1600 RPM · CHART SPEED · UNINTERRUPTED · NO ICE ACCUMULATION · '+(phase==='CLIMB'?'SEA LEVEL CHART ORIGIN':'EXPERIMENTAL STEP SCENARIO'):'CONFIRM CLEAN · VMO −25 KIAS · 2000 FPM · UNINTERRUPTED · ANTI-ICE OFF · NO ICE ACCUMULATION'+(phase==='STEP_DESCENT'?' · EXPERIMENTAL STEP SCENARIO':'');
 return {profile,fields,bounds,extra,extraBounds,level:l,climb:c,attest};
}
export function buildF6Evidence({phase,regime,antiIce,fields,bounds,extra,extraBounds,attested}){
 const spec=evidenceSpec(phase);
 if(!spec||attested!==true||!['on','off'].includes(antiIce)||spec.level&&!['MNOP','RCP'].includes(regime))throw Error('CONFIRM ACTUAL PROFILE AND CONDITIONS');
 const read=(obj,key,positive=false,nonnegative=false)=>{
   const n=obj[key];if(!Number.isFinite(n)||Math.abs(n)>1e9||(positive&&n<=0)||(nonnegative&&n<0))throw Error('ENTER VALID '+key.toUpperCase());
   return n;
 };
 const conditions={homogeneousProfile:true,phase,regime:spec.level?regime:'NOT_APPLICABLE',antiIce,profile:spec.profile};
 for(const [k] of spec.fields)conditions[k]=read(fields,k,['elapsedSeconds','distanceNm','zeroFuelWeightLb'].includes(k));
 if(spec.level)conditions.endPressureAltitudeFt=conditions.startPressureAltitudeFt;
 const uncertainty=Object.fromEntries(spec.bounds.map(([k])=>[k,read(bounds,k,false,true)]));
 const eu=Object.fromEntries(spec.extraBounds.filter(([k])=>k!=='phaseStartFuelLb'||conditions.startPressureAltitudeFt!==0).map(([k])=>[k,read(extraBounds,k,false,true)]));
 const base={confirmed:true,iceAccumulation:false,uncertainty:eu};
 let replay;
 if(spec.level)replay={...base,rpm:1600,representativeConstantConditions:true,nominalPowerConfirmed:true,pressureAltitudeFt:conditions.startPressureAltitudeFt};
 else if(spec.climb)replay={...base,uninterruptedProfile:true,cleanConfiguration:true,rpm:1600,ittC:800,chartSpeedScheduleConfirmed:true,fromOatC:read(extra,'fromOatC'),toOatC:read(extra,'toOatC'),phaseStartFuelLb:read(extra,'phaseStartFuelLb',true),...(phase==='CLIMB'?{seaLevelChartOriginConfirmed:true}:{experimentalStepScenarioConfirmed:true})};
 else replay={...base,uninterruptedProfile:true,cleanConfiguration:true,chartDescentProfileConfirmed:true,...(phase==='STEP_DESCENT'?{experimentalStepScenarioConfirmed:true}:{})};
 const result={confirmed:true,conditions,uncertainty,...(phase==='CRUISE'?{cruiseReplay:replay}:{phaseReplay:{...replay,version:'F6_PHASE_EVIDENCE_V1'}})};
 if(!validF6HistoricalConfirmation(result,2))throw Error('PROFILE OUTSIDE SUPPORTED DOMAIN');
 return result;
}
