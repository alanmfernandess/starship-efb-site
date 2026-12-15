// Nonvisual F6 historical runtime. Selection is independent of the active OFP.
import {createF6HistoricalSync,createF6HistoricalOutbox} from './f6-historical-sync.js';
import {replayF6HistoricalCruise} from './f6-historical-cruise-reference.js';
import {replayF6HistoricalPhases} from './f6-historical-phase-reference.js';
import {cloneF6} from './f6-waypoint-archive.js';
const validTail=t=>typeof t==='string'&&/^[A-Z0-9][A-Z0-9-]{0,15}$/.test(t);
const validFlight=(f,t)=>typeof f==='string'&&/^[0-9]{1,16}\/[A-Z]{4}\/[A-Z]{4}\/[A-Z0-9][A-Z0-9-]{0,15}$/.test(f)&&f.split('/')[3]===t;
const sameScope=(a,b)=>a?.book===b?.book&&a?.generation===b?.generation;
const validScope=s=>typeof s?.book==='string'&&s.book.length>0&&Number.isSafeInteger(s.generation)&&s.generation>=0;
export function decodeF6HistoryList(result,scope,tail,cursor=null){
 if(!validScope(scope)||!validTail(tail)||(cursor!==null&&!validFlight(cursor,tail))||result?.book!==scope.book||
   result?.performanceGeneration!==scope.generation||result?.tail!==tail||!Array.isArray(result.rows)||result.rows.length>50||
   !(result.nextCursor===null||validFlight(result.nextCursor,tail)))throw Error('INVALID HISTORICAL LIST RECEIPT');
 let previous=cursor;
 for(const x of result.rows){
   if(!validFlight(x?.flightId,tail)||(previous!==null&&x.flightId>=previous)||!Number.isSafeInteger(x.revision)||x.revision<=0||
     typeof x.legacySample!=='boolean'||typeof x.updatedAt!=='string'||!Number.isFinite(Date.parse(x.updatedAt)))
     throw Error('INVALID HISTORICAL LIST RECEIPT');
   previous=x.flightId;
 }
 if(result.nextCursor!==null&&(result.rows.length!==50||result.nextCursor!==previous))throw Error('INVALID HISTORICAL LIST RECEIPT');
 return cloneF6({tail,rows:result.rows,nextCursor:result.nextCursor});
}
export function createF6HistoryRuntime({request,listRequest,context,storage,canWrite,onState=()=>{}}){
 let scope={...context()},selected=null,decoded=null,epoch=0;
 const sync=createF6HistoricalSync({request,context,canWrite,contractVersion:2,outbox:createF6HistoricalOutbox(storage,{contractVersion:2}),
   onReceipt:value=>{decoded=value;},onState:()=>onState()});
 function clearSelection(){
   epoch++;scope={...context()};selected=null;decoded=null;sync.reset(null);
 }
 function reconcile(){if(!sameScope(scope,context())){clearSelection();return false;}return true;}
 function requireContext(){reconcile();if(!validScope(scope))throw Error('LINK PRIVATE LOGBOOK');}
 async function list(tail,cursor=null){
   requireContext();if(!validTail(tail)||(cursor!==null&&!validFlight(cursor,tail)))throw Error('INVALID HISTORICAL SELECTION');
   const started={...scope};
   const result=await listRequest(tail,cursor,started);
   if(!sameScope(started,context())){reconcile();throw Error('HISTORICAL CONTEXT CHANGED');}
   return decodeF6HistoryList(result,started,tail,cursor);
 }
 async function select(tail,flightId){
   requireContext();if(!validTail(tail)||!validFlight(flightId,tail))throw Error('INVALID HISTORICAL SELECTION');
   if(selected?.tail!==tail||selected?.flightId!==flightId){
     epoch++;selected={tail,flightId};decoded=null;sync.reset(selected);
   }
   const token=epoch;await sync.refresh();
   if(token!==epoch||!reconcile())throw Error('HISTORICAL SELECTION CHANGED');
 }
 async function refresh(){if(reconcile()&&selected)await sync.refresh();}
 async function save(id,confirmation=null){
   if(!reconcile()||!selected)throw Error('HISTORICAL SELECTION UNAVAILABLE');
   await sync.save(id,confirmation);
 }
 function discardConflict(){if(!reconcile()||!selected)throw Error('HISTORICAL SELECTION UNAVAILABLE');sync.discardConflict();}
 function state(){
   reconcile();
   const ready=sync.state();
   return {...ready,selection:selected?{...selected}:null,intervals:decoded?cloneF6(decoded.intervals):[],confirmations:decoded?cloneF6(decoded.confirmations):[],
     // Reconstructed references are observational and never feed PERF FACTOR.
     cruise:decoded?.receipt.archive?replayF6HistoricalCruise(decoded.receipt,decoded.scope,decoded.confirmations):[],
     phases:decoded?.receipt.archive?replayF6HistoricalPhases(decoded.receipt,decoded.scope,decoded.confirmations):[],
     physicalFlightIdentity:'UNVERIFIED',calibrationEligible:false};
 }
 return Object.freeze({list,select,refresh,save,discardConflict,clearSelection,state});
}
