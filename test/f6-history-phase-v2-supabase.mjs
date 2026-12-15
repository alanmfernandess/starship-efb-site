// Real local Auth/PostgREST only; no production data or credentials.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {randomUUID,randomBytes} from 'node:crypto';
import {restoreF6WaypointSession} from '../data-card/f6-waypoint-session.js';
import {extractF6HistoricalIntervals} from '../data-card/f6-historical-observations.js';
import {replayF6HistoricalPhases} from '../data-card/f6-historical-phase-reference.js';
import {createF6HistoricalSync,createF6HistoricalOutbox} from '../data-card/f6-historical-sync.js';
const url=new URL(process.env.API_URL||'');
assert.equal(url.protocol,'http:');
assert.ok(['127.0.0.1','localhost'].includes(url.hostname),'Only loopback permitted');
const key=process.env.ANON_KEY||process.env.PUBLISHABLE_KEY;
assert.ok(key);
const {data,records}=JSON.parse(execFileSync(process.execPath,['test/f6-waypoint-db-fixture.mjs','--json'],{encoding:'utf8'}));
const session=restoreF6WaypointSession(records.at(-1));
for(const [i,f] of [[0,1000],[1,950],[0,1010],[1,null]]){session.setActual('MAIN',i,f);records.push(session.exportArchive());}
const secret=()=>randomBytes(32).toString('hex');
const a=secret(),b=secret(),c=secret(),recovery=secret();
async function http(path,body,token=key,method='POST',headers={}){
 const res=await fetch(new URL(path,url),{method,headers:{apikey:key,Authorization:'Bearer '+token,'Content-Type':'application/json',...headers},...(body===undefined?{}:{body:JSON.stringify(body)})});
 const raw=await res.text();let value;try{value=JSON.parse(raw);}catch{value=raw;}
 return {ok:res.ok,status:res.status,value};
}
async function rpc(name,p,token){const r=await http('/rest/v1/rpc/'+name,{p},token);if(!r.ok)throw Error(r.value?.message||'RPC HTTP '+r.status);return r.value;}
const device=(p,t)=>rpc('starship_logbook_device',p,t);
const waypoint=(p,t)=>rpc('starship_f6_waypoints_v1',p,t);
const history=(p,t)=>rpc('starship_f6_history_v1',p,t);
const history2=(p,t)=>rpc('starship_f6_history_v2',p,t);
const base=s=>({secret:s,tail:data.registration,flight:records[0].flightId});
const read=(s,t)=>history({...base(s),action:'read'},t);
const write=(s,n)=>waypoint({...base(s),action:'write',recordingF6:true,performanceGeneration:0,expectedRevision:n-1,operationId:randomUUID(),archive:records[n-1]});
const err=(fn,reason)=>assert.rejects(fn,new RegExp(reason));
let first;
for(let i=0;i<30;i++){
 try{first=await device({action:'create',secret:a,recovery});await read(a);break;}
 catch(e){if(i===29)throw e;await new Promise(r=>setTimeout(r,1000));}
}
const paired=await device({action:'recover',secret:b,recovery});
const other=await device({action:'create',secret:c,recovery:secret()});
assert.equal(first.book,paired.book);assert.notEqual(first.book,other.book);
const auth=await http('/auth/v1/signup',{email:randomUUID()+'@example.com',password:secret()});
assert.ok(auth.ok&&auth.value.access_token,'Local Auth session required');
const jwt=auth.value.access_token;
for(const token of [key,jwt]){
 const denied=await http('/rest/v1/f6_historical_confirmations',undefined,token,'GET',{'Accept-Profile':'starship_private'});
 assert.ok(!denied.ok,'Private table exposed');
}
await err(()=>read(secret()),'DEVICE NOT LINKED');
await err(()=>history({...base(a),action:'read',book:other.book}),'INVALID HISTORICAL REQUEST');
for(let n=1;n<=6;n++)await write(a,n);
const phase={confirmed:true,conditions:{homogeneousProfile:true,phase:'DESCENT',regime:'NOT_APPLICABLE',antiIce:'off',profile:'VMO_MINUS_25_CLEAN',elapsedSeconds:500,distanceNm:20,zeroFuelWeightLb:11878,startPressureAltitudeFt:26000,endPressureAltitudeFt:12000,meanIsaDeviationC:18,meanAlongTrackWindKt:0},uncertainty:{fromFuelLb:5,toFuelLb:5,elapsedSeconds:1},phaseReplay:{version:'F6_PHASE_EVIDENCE_V1',confirmed:true,iceAccumulation:false,cleanConfiguration:true,uninterruptedProfile:true,chartDescentProfileConfirmed:true,uncertainty:{startPressureAltitudeFt:50,endPressureAltitudeFt:50}}};
const legacy={...phase};delete legacy.phaseReplay;
const map=new Map(),storage={get length(){return map.size;},key:i=>[...map.keys()][i],getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};
const identity={tail:data.registration,flightId:records[0].flightId},scope={book:first.book,generation:0};
let decoded=null,recording=true,lose=true,sent=[];
const makeSync=(version,secret=a)=>createF6HistoricalSync({
 contractVersion:version,context:()=>scope,canWrite:()=>recording,outbox:createF6HistoricalOutbox(storage,{contractVersion:version}),
 onReceipt:x=>{decoded=x;},makeId:randomUUID,request:async p=>{
  if(p.action!=='read')sent.push(structuredClone(p));
  const receipt=await (version===1?history:history2)({...p,secret},jwt);
  if(p.action!=='read'&&lose){lose=false;throw Error('SIMULATED RESPONSE LOSS');}
  return receipt;
 }
});
let sync=makeSync(1);sync.reset(identity);await sync.refresh();assert.equal(sync.state().phase,'READY');
await sync.save(decoded.intervals[0].id,legacy);assert.equal(sync.state().phase,'PENDING');assert.equal(map.size,1);
assert.equal((await read(a)).historyRevision,1);
sync=makeSync(2);recording=false;sync.reset(identity);await sync.refresh();assert.equal(sync.state().phase,'PENDING');assert.equal(sent.length,1);
recording=true;await sync.refresh();assert.equal(sync.state().phase,'READY');assert.deepEqual(sent[0],sent[1]);assert.equal(map.size,0);
assert.equal(decoded.receipt.historyContractVersion,2);
const mutate=(s,confirmation)=>({...base(s),action:'confirm',performanceGeneration:0,recordingF6:true,expectedSourceRevision:6,expectedHistoryRevision:1,operationId:randomUUID(),route:'MAIN',from:0,to:2,fromRevision:6,toRevision:1,confirmation});
await err(()=>history(mutate(a,phase)),'HISTORICAL CLIENT UPDATE REQUIRED');
await err(()=>history2(mutate(a,{...phase,phaseReplay:{...phase.phaseReplay,version:'unknown'}})),'INVALID HISTORICAL PHASE EVIDENCE');
await err(()=>history2({...mutate(a,phase),recordingF6:false}),'F6 RECORDING OFF');
const pair=[mutate(a,phase),mutate(b,phase)];
const result=await Promise.allSettled([history2(pair[0]),history2(pair[1],jwt)]);
assert.equal(result.filter(x=>x.status==='fulfilled').length,1);
assert.match(result.find(x=>x.status==='rejected').reason.message,/HISTORICAL REVISION CONFLICT/);
const winner=pair[result[0].status==='fulfilled'?0:1];assert.equal((await history2(winner)).idempotent,true);
await err(()=>read(a),'HISTORICAL CLIENT UPDATE REQUIRED');
await err(()=>history({...base(b),action:'audit',afterRevision:0},jwt),'HISTORICAL CLIENT UPDATE REQUIRED');
const blocked={...winner,action:'clear',expectedHistoryRevision:2,operationId:randomUUID()};delete blocked.confirmation;
await err(()=>history(blocked),'HISTORICAL CLIENT UPDATE REQUIRED');
assert.equal((await history2({...base(c),action:'read'})).historyRevision,0);
assert.equal((await read(c)).historyRevision,0);
sync=makeSync(2,b);sync.reset(identity);await sync.refresh();assert.equal(sync.state().phase,'READY');
assert.deepEqual(decoded.confirmations[0].phaseReplay,phase.phaseReplay);
const replay=replayF6HistoricalPhases(decoded.receipt,decoded.scope,decoded.confirmations);
assert.equal(replay[0].reference.status,'AVAILABLE',JSON.stringify(replay[0].reference));
assert.equal(replay[0].calibrationEligible,false);
lose=true;await sync.save(decoded.intervals[0].id,phase);assert.equal(sync.state().phase,'PENDING');assert.equal(map.size,1);
sync=makeSync(2);sync.reset(identity);await sync.refresh();assert.equal(sync.state().phase,'READY');assert.deepEqual(sent.at(-1),sent.at(-2));assert.equal(map.size,0);
assert.equal(decoded.receipt.historyRevision,3);
await sync.save(decoded.intervals[0].id);assert.equal(decoded.receipt.historyRevision,4);assert.deepEqual(decoded.confirmations,[]);
await err(()=>read(a),'HISTORICAL CLIENT UPDATE REQUIRED');
assert.equal((await history2({...base(a),action:'audit',afterRevision:0})).journal.length,4);
for(let n=1;n<=6;n++)await write(c,n);
const independent={...mutate(c,legacy),expectedHistoryRevision:0};await history(independent);
await device({action:'master-reset',secret:a,generation:0});
assert.equal((await history2({...base(a),action:'read'})).historyRevision,4);
await device({action:'master-reset-all',secret:a,generation:1});
assert.equal((await history2({...base(a),action:'read'})).historyRevision,0);
assert.equal((await read(a)).historyRevision,0);
assert.equal((await history2(winner)).performanceReset,true);
await device({action:'master-unlink',secret:a});
await err(()=>history2({...base(a),action:'read'}),'DEVICE NOT LINKED');
await err(()=>history2({...base(b),action:'read'},jwt),'DEVICE NOT LINKED');
assert.equal((await read(c)).historyRevision,1);
// Leave a nonempty V2 phase journal for the rollback rehearsal.
await history2(mutate(c,phase));
assert.equal((await history2({...base(c),action:'read'})).historyRevision,2);
await err(()=>read(c),'HISTORICAL CLIENT UPDATE REQUIRED');
console.log('PASS: V2 REST/Auth, V1 pending upgrade, V2 retry, actual phase replay, concurrent revision, old-client gate, isolation, reset and revocation');
