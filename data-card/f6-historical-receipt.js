// Private historical receipt adapter, not imported by the live runtime.
import {cloneF6,F6_ARCHIVE_MODEL,canonicalF6} from './f6-waypoint-archive.js';
import {F6_HISTORY_VERSION,extractF6HistoricalIntervals} from './f6-historical-observations.js';
const validRevision=n=>Number.isSafeInteger(n)&&n>=0;
const fail=()=>{throw Error('INVALID HISTORICAL RECEIPT');};
const idFor=(scope,row)=>canonicalF6([F6_HISTORY_VERSION,scope.book,scope.generation,scope.tail,scope.flightId,F6_ARCHIVE_MODEL,row.route,row.from_seq,row.to_seq,row.from_revision,row.to_revision]);
// V2 extends the payload, not the interval identity or operation hash.
export function validF6HistoricalConfirmation(c,contractVersion=1){
 if(!c||typeof c!=='object'||Array.isArray(c)||c.confirmed!==true)return false;
 const allowed=['confirmed','conditions','uncertainty','cruiseReplay',...(contractVersion===2?['phaseReplay']:[])];
 if(Object.keys(c).some(k=>!allowed.includes(k)))return false;
 if(!Object.hasOwn(c,'phaseReplay'))return true;
 if(contractVersion!==2||Object.hasOwn(c,'cruiseReplay'))return false;
 const e=c.phaseReplay,phase=c.conditions?.phase,x=c.conditions;
 const h0=x?.startPressureAltitudeFt,h1=x?.endPressureAltitudeFt;
 const num=v=>Number.isFinite(v)&&Math.abs(v)<=1e9;
 if(!x||x.homogeneousProfile!==true||!['on','off'].includes(x.antiIce)||
   ![h0,h1,x.meanIsaDeviationC,x.meanAlongTrackWindKt].every(num)||
   ![x.elapsedSeconds,x.distanceNm,x.zeroFuelWeightLb].every(v=>num(v)&&v>0)||
   !['fromFuelLb','toFuelLb','elapsedSeconds'].every(k=>num(c.uncertainty?.[k])&&c.uncertainty[k]>=0))return false;
 if(!e||typeof e!=='object'||Array.isArray(e)||e.version!=='F6_PHASE_EVIDENCE_V1'||
    e.confirmed!==true||e.iceAccumulation!==false)return false;
 const fields=['version','confirmed','iceAccumulation','uncertainty'];
 const bounds=[];
 if(['CLIMB_LEVEL_OFF','DESCENT_LEVEL_OFF'].includes(phase)){
   fields.push('rpm','representativeConstantConditions','nominalPowerConfirmed','pressureAltitudeFt');
   bounds.push('zeroFuelWeightLb','pressureAltitudeFt','isaDeviationC');
   if(!['MNOP','RCP'].includes(x.regime)||x.profile!=='SELECTED_NOMINAL_CRUISE_1600_RPM'||e.rpm!==1600||e.representativeConstantConditions!==true||e.nominalPowerConfirmed!==true||
     !Number.isFinite(e.pressureAltitudeFt)||e.pressureAltitudeFt!==c.conditions.startPressureAltitudeFt||
     e.pressureAltitudeFt!==c.conditions.endPressureAltitudeFt)return false;
 }else if(['CLIMB','STEP_CLIMB','DESCENT','STEP_DESCENT','ARRIVAL_FIX_DESCENT'].includes(phase)){
   fields.push('uninterruptedProfile','cleanConfiguration');
   bounds.push('startPressureAltitudeFt','endPressureAltitudeFt');
   if(x.regime!=='NOT_APPLICABLE'||e.uninterruptedProfile!==true||e.cleanConfiguration!==true)return false;
   if(['CLIMB','STEP_CLIMB'].includes(phase)){
     fields.push('rpm','ittC','chartSpeedScheduleConfirmed','fromOatC','toOatC','phaseStartFuelLb');
     bounds.push('zeroFuelWeightLb','fromOatC','toOatC');
     if(x.profile!=='ITT_800_1600_RPM'||h0<0||h1<=h0||h1>41000||h1<4000||(h0>0&&h0<4000)||e.rpm!==1600||e.ittC!==800||e.chartSpeedScheduleConfirmed!==true||
       ![e.fromOatC,e.toOatC,e.phaseStartFuelLb].every(Number.isFinite)||e.phaseStartFuelLb<=0)return false;
     if(phase==='CLIMB'){
       fields.push('seaLevelChartOriginConfirmed');
       if(e.seaLevelChartOriginConfirmed!==true)return false;
       if(c.conditions.startPressureAltitudeFt!==0)bounds.push('phaseStartFuelLb');
     }else{
       fields.push('experimentalStepScenarioConfirmed');
       if(h0<4000||e.experimentalStepScenarioConfirmed!==true)return false;
     }
   }else{
     fields.push('chartDescentProfileConfirmed');
     if(x.profile!=='VMO_MINUS_25_CLEAN'||x.antiIce!=='off'||h0<=h1||h1<5000||h0>39000||e.chartDescentProfileConfirmed!==true)return false;
     if(phase==='STEP_DESCENT'){
       fields.push('experimentalStepScenarioConfirmed');
       if(e.experimentalStepScenarioConfirmed!==true)return false;
     }
   }
 }else return false;
 const u=e.uncertainty;
 return !!u&&typeof u==='object'&&!Array.isArray(u)&&Object.keys(e).every(k=>fields.includes(k))&&
   Object.keys(u).every(k=>bounds.includes(k))&&bounds.every(k=>Number.isFinite(u[k])&&u[k]>=0&&u[k]<=1e9);
}
export function decodeF6HistoricalReceipt(receipt,scope,previous=null,contractVersion=1){
 if(![1,2].includes(contractVersion)||(contractVersion===2?receipt?.historyContractVersion!==2:Object.hasOwn(receipt??{},'historyContractVersion')))fail();
 if(!scope||typeof scope.book!=='string'||!scope.book||!validRevision(scope.generation)||
   typeof scope.tail!=='string'||typeof scope.flightId!=='string'||!receipt||
   receipt.book!==scope.book||receipt.performanceGeneration!==scope.generation||
   !validRevision(receipt.revision)||!validRevision(receipt.historyRevision)||
   !Array.isArray(receipt.confirmations)||
   (previous&&(receipt.revision<previous.revision||receipt.historyRevision<previous.historyRevision)))fail();
 if(receipt.revision===0){
   if(receipt.archive!==null||receipt.historyRevision!==0||receipt.confirmations.length)fail();
   return {receipt:cloneF6(receipt),scope:cloneF6(scope),confirmations:[],intervals:[]};
 }
 const partition=extractF6HistoricalIntervals(receipt,scope);
 const current=new Map(partition.map(x=>[x.id,x]));
 const seen=new Set(),revisions=new Set(),confirmations=[];
 for(const row of receipt.confirmations){
   if(!row||!['MAIN','ALTERNATE'].includes(row.route)||
     ![row.from_seq,row.to_seq,row.from_revision,row.to_revision,row.revision].every(validRevision)||
     row.revision===0||row.revision>receipt.historyRevision||revisions.has(row.revision)||
     !validF6HistoricalConfirmation(row.confirmation,contractVersion))fail();
   const id=idFor(scope,row);
   if(!current.has(id)||seen.has(id))fail();
   seen.add(id);revisions.add(row.revision);
   confirmations.push({...cloneF6(row.confirmation),id});
 }
 return {receipt:cloneF6(receipt),scope:cloneF6(scope),confirmations,intervals:extractF6HistoricalIntervals(receipt,scope,confirmations)};
}
// Request against the exact currently acknowledged partition and both revisions.
// This is not a write coordinator: caller must journal before dispatch and
// confirm the server response; no automatic writes or calibration.
export function createF6HistoricalMutation(decoded,id,{operationId,confirmation=null,recordingF6,contractVersion=1}){
 if(recordingF6!==true)throw Error('F6 RECORDING OFF');
 if(typeof operationId!=='string'||! /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(operationId))throw Error('INVALID HISTORICAL OPERATION ID');
 const {receipt,scope}=decoded;
 const verified=decodeF6HistoricalReceipt(receipt,scope,null,contractVersion);
 const item=verified.intervals.find(x=>x.id===id);
 if(!item)throw Error('HISTORICAL INTERVAL STALE');
 const action=confirmation===null?'clear':'confirm';
 if(action==='confirm'&&!validF6HistoricalConfirmation(confirmation,contractVersion))throw Error('INVALID HISTORICAL CONFIRMATION');
 return cloneF6({action,tail:scope.tail,flight:scope.flightId,performanceGeneration:scope.generation,recordingF6:true,
   expectedSourceRevision:receipt.revision,expectedHistoryRevision:receipt.historyRevision,operationId,
   route:item.route,from:item.from,to:item.to,fromRevision:item.fromRevision,toRevision:item.toRevision,
   ...(action==='confirm'?{confirmation}:{})});
}
