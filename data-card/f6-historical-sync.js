// Candidate only: private historical confirmation coordinator, no UI import.
// Storage is a same-tab recovery journal, not an offline authoritative database.
import {cloneF6,sameF6} from './f6-waypoint-archive.js';
import {decodeF6HistoricalReceipt,createF6HistoricalMutation,validF6HistoricalConfirmation} from './f6-historical-receipt.js';
const prefix='starship.efb.f6.history.pending.v1/';
const integer=n=>Number.isSafeInteger(n)&&n>=0;
const validScope=s=>typeof s?.book==='string'&&s.book.length>0&&integer(s.generation);
const sameScope=(a,b)=>a?.book===b?.book&&a?.generation===b?.generation;
const stem=s=>prefix+encodeURIComponent(s.book)+'/'+s.generation+'/';
const key=s=>stem(s)+encodeURIComponent(s.flightId);
const conflict=new Set(['HISTORICAL REVISION CONFLICT','HISTORICAL INTERVAL STALE','OPERATION ID ALREADY USED','HISTORICAL CLIENT UPDATE REQUIRED']);
function validatePayload(p,s,contractVersion){
 const keys=['action','tail','flight','performanceGeneration','recordingF6','expectedSourceRevision','expectedHistoryRevision','operationId','route','from','to','fromRevision','toRevision'];
 if(!p||!['confirm','clear'].includes(p.action)||p.tail!==s.tail||p.flight!==s.flightId||p.performanceGeneration!==s.generation||p.recordingF6!==true||
   !sameF6(Object.keys(p).sort(),[...keys,...(p.action==='confirm'?['confirmation']:[])].sort())||
   ![p.expectedSourceRevision,p.expectedHistoryRevision,p.from,p.to,p.fromRevision,p.toRevision].every(integer)||
   p.expectedSourceRevision<1||p.from>=p.to||p.fromRevision<1||p.toRevision<1||
   p.fromRevision>p.expectedSourceRevision||p.toRevision>p.expectedSourceRevision||
   !['MAIN','ALTERNATE'].includes(p.route)||typeof p.operationId!=='string'||
   !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(p.operationId)||
   (p.action==='confirm'&&!validF6HistoricalConfirmation(p.confirmation,contractVersion)))
   throw Error('INVALID HISTORICAL RECOVERY RECORD');
 return cloneF6(p);
}
export function createF6HistoricalOutbox(storage,{contractVersion=1}={}){
 if(![1,2].includes(contractVersion))throw Error('INVALID HISTORICAL CONTRACT');
 // Share the existing journal key: V2 recovers legacy UUID/payload exactly;
 // V1 rejects pending phase evidence rather than overwriting or deleting it.
 function requireStorage(){if(!storage)throw Error('HISTORICAL RECOVERY STORAGE UNAVAILABLE');}
 function prune(s){
   requireStorage();const keep=validScope(s)?stem(s):null;const remove=[];
   for(let i=0;i<storage.length;i++){const k=storage.key(i);if(k?.startsWith(prefix)&&(!keep||!k.startsWith(keep)))remove.push(k);}
   for(const k of remove)storage.removeItem(k);
 }
 function load(s){
   requireStorage();if(!validScope(s))return null;
   const raw=storage.getItem(key(s));if(raw===null)return null;
   let record;try{record=JSON.parse(raw);}catch{throw Error('INVALID HISTORICAL RECOVERY RECORD');}
   if(!record||!sameScope(record,s))throw Error('INVALID HISTORICAL RECOVERY RECORD');
   return validatePayload(record.payload,s,contractVersion);
 }
 function put(s,p){
   requireStorage();if(!validScope(s))throw Error('INVALID HISTORICAL RECOVERY CONTEXT');
   const payload=validatePayload(p,s,contractVersion);const previous=load(s);
   if(previous&&!sameF6(previous,payload))throw Error('HISTORICAL RECOVERY ALREADY PENDING');
   storage.setItem(key(s),JSON.stringify({book:s.book,generation:s.generation,payload}));
   if(!sameF6(load(s),payload))throw Error('HISTORICAL RECOVERY STORAGE UNAVAILABLE');
 }
 function remove(s,p){if(sameF6(load(s),p))storage.removeItem(key(s));}
 return Object.freeze({prune,load,put,remove,contractVersion});
}
export function createF6HistoricalSync({request,context,canWrite,outbox,onState=()=>{},onReceipt=()=>{},makeId=()=>crypto.randomUUID(),contractVersion=1}){
 if(![1,2].includes(contractVersion)||((outbox?.contractVersion??1)!==contractVersion))throw Error('INVALID HISTORICAL CONTRACT');
 let scope=null,flight=null,epoch=0,decoded=null,pending=null,busy=false,phase='IDLE',message='',recoveryError='';
 const state=()=>({phase,message,busy,pending:!!pending,ready:phase==='READY'&&!busy&&!pending,revision:decoded?.receipt.revision??0,historyRevision:decoded?.receipt.historyRevision??0});
 const emit=(p,m='')=>{phase=p;message=m;onState(state());};
 function reset(identity=null){
   epoch++;flight=identity?{tail:identity.tail,flightId:identity.flightId}:null;scope={...context(),...flight};
   decoded=null;pending=null;busy=false;recoveryError='';
   try{outbox.prune(scope);if(flight&&validScope(scope))pending=outbox.load(scope);}
   catch(e){recoveryError=e.message||'HISTORICAL RECOVERY STORAGE UNAVAILABLE';}
   onReceipt(null);
   emit(recoveryError?'ERROR':pending?'PENDING':flight?'IDLE':'EMPTY',recoveryError);
 }
 function reconcile(){
   if(sameScope(scope,context()))return true;
   reset(flight);return false;
 }
 function accept(result,token,expected=null){
   if(token!==epoch||!reconcile())return false;
   if(result?.performanceReset===true)throw Error('HISTORICAL GENERATION CHANGED');
   const next=decodeF6HistoricalReceipt(result,scope,decoded?.receipt,contractVersion);
   if(expected){
     if(result.saved!==true||result.historyRevision<expected.expectedHistoryRevision+1||
        result.revision<expected.expectedSourceRevision||
        (result.historyRevision>expected.expectedHistoryRevision+1&&result.idempotent!==true))
       throw Error('INVALID HISTORICAL SAVE RECEIPT');
     // Exact-current result must contain the acknowledged confirm or clear.
     // Later idempotent receipts may reflect intervening corrections/clears.
     if(result.historyRevision===expected.expectedHistoryRevision+1&&result.revision===expected.expectedSourceRevision){
       const row=result.confirmations.find(r=>r.route===expected.route&&r.from_seq===expected.from&&r.to_seq===expected.to&&r.from_revision===expected.fromRevision&&r.to_revision===expected.toRevision);
       if(expected.action==='confirm'&&(!row||row.revision!==result.historyRevision||!sameF6(row.confirmation,expected.confirmation)))throw Error('INVALID HISTORICAL SAVE RECEIPT');
       if(expected.action==='clear'&&row)throw Error('INVALID HISTORICAL SAVE RECEIPT');
     }
   }
   decoded=next;onReceipt(cloneF6(next));return true;
 }
 async function refresh(){
   reconcile();if(!flight||busy)return;
   if(recoveryError){emit('ERROR',recoveryError);return;}
   if(!validScope(scope)){emit('UNLINKED','LINK PRIVATE LOGBOOK');return;}
   if(pending&&canWrite())return send();
   const token=epoch;busy=true;emit('LOADING');
   try{
     const result=await request({action:'read',tail:scope.tail,flight:scope.flightId},scope);
     if(accept(result,token)){busy=false;emit(pending?'PENDING':'READY',pending?'ENABLE F6 TO RETRY':'');}
   }catch(e){if(token===epoch&&reconcile()){busy=false;emit('ERROR',e.message);}}
 }
 async function send(){
   if(!pending||busy)return;
   if(!reconcile()||!canWrite())throw Error('F6 RECORDING OFF OR CONTEXT CHANGED');
   const token=epoch,expected=pending;
   busy=true;emit('SAVING');
   try{
     const result=await request(cloneF6(expected),scope);
     if(accept(result,token,expected)){outbox.remove(scope,expected);pending=null;busy=false;emit('READY');}
   }catch(e){
     if(token!==epoch||!reconcile())return;
     busy=false;
     if(conflict.has(e.message)){
       // Do not overwrite the server or silently discard the unresolved draft.
       // Explicit discard is required before new edits; no retries on conflict.
       emit('CONFLICT',e.message);
     }else emit('PENDING',e.message||'SAVE UNCONFIRMED');
   }
 }
 async function save(id,confirmation=null){
   if(!reconcile()||!state().ready||!canWrite()||!decoded)throw Error('HISTORICAL SYNC NOT READY');
   const next=createF6HistoricalMutation(decoded,id,{operationId:makeId(),confirmation,recordingF6:true,contractVersion});
   try{outbox.put(scope,next);}catch(e){emit('ERROR',e.message);throw e;}
   pending=next;return send();
 }
 // Only explicit resolution; after a conflict refresh the authoritative state.
 function discardConflict(){
   if(!reconcile()||busy||phase!=='CONFLICT'||!pending)throw Error('NO HISTORICAL CONFLICT');
   outbox.remove(scope,pending);pending=null;decoded=null;onReceipt(null);emit('IDLE');
 }
 // A known conflict should not trigger another write until explicitly resolved.
 async function open(){if(phase==='CONFLICT'&&sameScope(scope,context()))return;return refresh();}
 return Object.freeze({reset,refresh:open,save,discardConflict,state,checkContext:reconcile});
}
