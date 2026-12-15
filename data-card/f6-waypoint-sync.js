// F6 persistence coordinator. No secret or localStorage access here.
// The paired-book transport owns generation checks. Only acknowledged state
// becomes visible as saved; retries reuse the identical operation UUID/payload.
import {cloneF6,sameF6,F6_ARCHIVE_MODEL} from './f6-waypoint-archive.js';
import {restoreF6WaypointSession} from './f6-waypoint-session.js';
const sameContext=(a,b)=>a?.book===b?.book&&a?.generation===b?.generation;
const conflict=new Set(['WAYPOINT REVISION CONFLICT','OPERATION ID ALREADY USED','FROZEN WAYPOINT BASIS CHANGED','FROZEN WAYPOINT BASIS MISMATCH','FROZEN OFP INPUT CONFLICT']);
export function createF6WaypointSync({request,context,canWrite,onState=()=>{},onArchive=()=>{},onContextChange=()=>{},makeId=()=>crypto.randomUUID(),outbox=null}){
  let flight=null,scope=null,epoch=0,revision=0,pending=null,phase='IDLE',message='',busy=false,recoveryError='';
  const state=()=>({phase,message,revision,busy,pending:!!pending,ready:phase==='READY'&&!busy&&!pending});
  const emit=(next,text='')=>{phase=next;message=text;onState(state());};
  function reset(data=null){

    epoch++;flight=data;scope={...context()};revision=0;pending=null;busy=false;recoveryError='';
    if(outbox)try{
      outbox.prune(scope);
      if(flight&&scope.book){
        const recovered=outbox.load(scope,identity().flight);
        if(recovered){
          const who=identity();
          if(recovered.tail!==who.tail||recovered.flight!==who.flight||
            !Number.isSafeInteger(recovered.expectedRevision)||recovered.expectedRevision<0||
            typeof recovered.operationId!=='string'||!recovered.operationId||recovered.recordingF6!==true||
            recovered.archive?.model!==F6_ARCHIVE_MODEL||recovered.archive?.events?.length!==recovered.expectedRevision+1||
            !sameF6(Object.keys(recovered).sort(),['archive','expectedRevision','flight','operationId','recordingF6','tail']))
            throw Error('INVALID WAYPOINT RECOVERY RECORD');
          restoreF6WaypointSession(recovered.archive,{currentData:flight});
          pending=recovered;
        }
      }
    }catch(e){recoveryError=e.message||'WAYPOINT RECOVERY STORAGE UNAVAILABLE';}
    emit(recoveryError?'ERROR':pending?'PENDING':data?'IDLE':'EMPTY',recoveryError|| (pending?'UNCONFIRMED SAVE · REOPEN F6':''));

  }
  function reconcile(){
    if(sameContext(scope,context()))return true;
    const data=flight;onContextChange();reset(data);return false;
  }
  function identity(){return {tail:flight.registration,flight:[flight.generatedAt,flight.origin,flight.destination,flight.registration].join('/')};}
  function accept(result,token,expected){
    if(token!==epoch)return false;
    if(!reconcile())return false;
    if(!result||result.performanceGeneration!==scope.generation||!Number.isSafeInteger(result.revision)||result.revision<0||
      (result.revision===0)!==(result.archive===null)||result.revision<revision)
      throw Error('INVALID WAYPOINT RECEIPT');

    if(expected&&(result.revision<expected.expectedRevision+1||
      (result.saved!==true&&result.idempotent!==true)||
      (result.revision===expected.expectedRevision+1&&!sameF6(result.archive,expected.archive))||
      (result.revision>expected.expectedRevision+1&&(result.idempotent!==true||
        !sameF6(result.archive?.events?.slice(0,expected.archive.events.length),expected.archive.events)))))
      throw Error('INVALID WAYPOINT RECEIPT');
    if(result.archive!==null){
      if(result.archive.flightId!==identity().flight||result.archive.events.length!==result.revision)throw Error('INVALID WAYPOINT RECEIPT');
      const restored=restoreF6WaypointSession(result.archive,{currentData:flight});
      onArchive(restored,result.archive);
    }else if(revision!==0)throw Error('WAYPOINT ARCHIVE MISSING');
    revision=result.revision;return true;
  }
  async function refresh(){
    reconcile();

    if(!flight||busy)return;
    if(recoveryError){emit('ERROR',recoveryError);return;}
    if(!scope?.book){emit('UNLINKED','LINK PRIVATE LOGBOOK IN F5');return;}
    if(pending&&canWrite())return send();
    // Recording OFF permits an authoritative read, never an automatic write.

    const token=epoch;
    busy=true;emit('LOADING','READING WAYPOINTS');
    try{
      const result=await request('read',identity(),scope);
      if(accept(result,token)){busy=false;if(pending)emit('PENDING','UNCONFIRMED SAVE · ENABLE F6 TO RETRY');else emit('READY',revision?'WAYPOINTS SAVED · REV '+revision:'WAYPOINTS READY');}
    }catch(e){if(token===epoch&&reconcile()){busy=false;emit('ERROR',e.message+' · REOPEN F6');}}
  }
  async function send(){
    if(!pending||busy)return;
    if(!reconcile()||!canWrite())throw Error('F6 RECORDING OFF OR CONTEXT CHANGED');
    const token=epoch,expected=pending;
    busy=true;emit('SAVING','SAVING WAYPOINT');
    try{
      const result=await request('write',expected,scope);
      if(accept(result,token,expected)){if(outbox)outbox.remove(scope,expected);pending=null;busy=false;emit('READY','WAYPOINTS SAVED · REV '+revision);}
    }catch(e){
      if(token!==epoch||!reconcile())return;
      busy=false;
      if(conflict.has(e.message)){
        try{if(outbox)outbox.remove(scope,expected);pending=null;emit('CONFLICT',e.message+' · REOPEN F6');}
        catch{emit('PENDING','RECOVERY STORAGE ERROR · REOPEN F6');}
      }
      else emit('PENDING','SAVE UNCONFIRMED · '+e.message+' · REOPEN F6');
    }
  }
  async function save(session){
    if(!reconcile()||!state().ready||!canWrite())throw Error('WAYPOINT SYNC NOT READY');
    const archive=session.exportArchive();
    if(archive.events.length===revision)return; // no change
    if(archive.events.length!==revision+1)throw Error('EXPECTED ONE NEW EVENT');
    const next=cloneF6({...identity(),expectedRevision:revision,operationId:makeId(),recordingF6:true,archive});
    // Journal BEFORE dispatch. On storage failure do not send an untracked write.
    if(outbox)try{outbox.put(scope,next);}catch(e){emit('ERROR',e.message||'WAYPOINT RECOVERY STORAGE UNAVAILABLE');throw e;}
    pending=next;return send();
  }
  return Object.freeze({reset,refresh,save,state,checkContext:reconcile});
}
