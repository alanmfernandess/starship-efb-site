// Private historical receipt adapter, not imported by the live runtime.
import {cloneF6,F6_ARCHIVE_MODEL,canonicalF6} from './f6-waypoint-archive.js';
import {F6_HISTORY_VERSION,extractF6HistoricalIntervals} from './f6-historical-observations.js';
const validRevision=n=>Number.isSafeInteger(n)&&n>=0;
const fail=()=>{throw Error('INVALID HISTORICAL RECEIPT');};
const idFor=(scope,row)=>canonicalF6([F6_HISTORY_VERSION,scope.book,scope.generation,scope.tail,scope.flightId,F6_ARCHIVE_MODEL,row.route,row.from_seq,row.to_seq,row.from_revision,row.to_revision]);
export function decodeF6HistoricalReceipt(receipt,scope,previous=null){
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
     !row.confirmation||row.confirmation.confirmed!==true||
     Object.keys(row.confirmation).some(k=>!['confirmed','conditions','uncertainty','cruiseReplay'].includes(k)))fail();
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
export function createF6HistoricalMutation(decoded,id,{operationId,confirmation=null,recordingF6}){
 if(recordingF6!==true)throw Error('F6 RECORDING OFF');
 if(typeof operationId!=='string'||! /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(operationId))throw Error('INVALID HISTORICAL OPERATION ID');
 const {receipt,scope}=decoded;
 const verified=decodeF6HistoricalReceipt(receipt,scope);
 const item=verified.intervals.find(x=>x.id===id);
 if(!item)throw Error('HISTORICAL INTERVAL STALE');
 const action=confirmation===null?'clear':'confirm';
 if(action==='confirm'&&(!confirmation||confirmation.confirmed!==true||Object.keys(confirmation).some(k=>!['confirmed','conditions','uncertainty','cruiseReplay'].includes(k))))throw Error('INVALID HISTORICAL CONFIRMATION');
 return cloneF6({action,tail:scope.tail,flight:scope.flightId,performanceGeneration:scope.generation,recordingF6:true,
   expectedSourceRevision:receipt.revision,expectedHistoryRevision:receipt.historyRevision,operationId,
   route:item.route,from:item.from,to:item.to,fromRevision:item.fromRevision,toRevision:item.toRevision,
   ...(action==='confirm'?{confirmation}:{})});
}
