// Real local Auth/PostgREST only; no production data or credentials.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {randomUUID,randomBytes} from 'node:crypto';
import {restoreF6WaypointSession} from '../data-card/f6-waypoint-session.js';
import {extractF6HistoricalIntervals} from '../data-card/f6-historical-observations.js';
import {canonicalF6,F6_ARCHIVE_MODEL} from '../data-card/f6-waypoint-archive.js';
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
const confirmation={confirmed:true,conditions:{homogeneousProfile:true,phase:'CRUISE',regime:'MNOP',antiIce:'off',profile:'SELECTED_NOMINAL_CRUISE_1600_RPM',elapsedSeconds:500,distanceNm:20,zeroFuelWeightLb:11878,startPressureAltitudeFt:26000,endPressureAltitudeFt:26000,meanIsaDeviationC:18,meanAlongTrackWindKt:0},uncertainty:{fromFuelLb:5,toFuelLb:5,elapsedSeconds:1},cruiseReplay:{confirmed:true,rpm:1600,iceAccumulation:false,representativeConstantConditions:true,nominalPowerConfirmed:true,pressureAltitudeFt:26000,uncertainty:{zeroFuelWeightLb:10,pressureAltitudeFt:50,isaDeviationC:1}}};
const request=s=>({...base(s),action:'confirm',performanceGeneration:0,recordingF6:true,expectedSourceRevision:6,expectedHistoryRevision:0,operationId:randomUUID(),route:'MAIN',from:0,to:2,fromRevision:6,toRevision:1,confirmation});
const p1=request(a),p2=request(b);
const concurrent=await Promise.allSettled([history(p1),history(p2,jwt)]);
assert.equal(concurrent.filter(x=>x.status==='fulfilled').length,1);
assert.match(concurrent.find(x=>x.status==='rejected').reason.message,/HISTORICAL REVISION CONFLICT/);
const winner=concurrent[0].status==='fulfilled'?p1:p2;
assert.equal((await history(winner)).idempotent,true);
await err(()=>history({...winner,expectedHistoryRevision:1}),'OPERATION ID ALREADY USED');
const receipt=await read(b,jwt);
assert.equal(receipt.historyRevision,1);assert.deepEqual(receipt.archive,records[5]);
assert.deepEqual(receipt.confirmations[0].confirmation,confirmation);
const scope={book:first.book,generation:0,tail:data.registration,flightId:records[0].flightId};
const confirmations=receipt.confirmations.map(x=>({...x.confirmation,id:canonicalF6(['F6_HISTORY_OBSERVATION_V1',scope.book,scope.generation,scope.tail,scope.flightId,F6_ARCHIVE_MODEL,x.route,x.from_seq,x.to_seq,x.from_revision,x.to_revision])}));
const observations=extractF6HistoricalIntervals(receipt,scope,confirmations);
assert.equal(observations.find(x=>x.route==='MAIN').qualification,'OBSERVATION_ONLY');
assert.ok(observations.every(x=>x.calibrationEligible===false));
assert.equal((await read(c)).historyRevision,0);
await err(()=>history({...request(a),recordingF6:false}),'F6 RECORDING OFF');
await write(a,7);
assert.deepEqual((await read(a)).confirmations,[]);
await err(()=>history({...request(a),expectedHistoryRevision:1}),'HISTORICAL REVISION CONFLICT');
await write(a,8);await write(a,9);
assert.deepEqual((await read(b,jwt)).confirmations,[]);
await err(()=>history({...request(a),expectedSourceRevision:9,expectedHistoryRevision:1}),'HISTORICAL INTERVAL STALE');
const fresh={...request(a),expectedSourceRevision:9,expectedHistoryRevision:1,fromRevision:8};
assert.equal((await history(fresh)).historyRevision,2);
const clear={...fresh,action:'clear',expectedHistoryRevision:2,operationId:randomUUID()};delete clear.confirmation;
assert.deepEqual((await history(clear)).confirmations,[]);
assert.equal((await history({...base(a),action:'audit',afterRevision:0})).journal.length,3);
// Exercise the actual coordinator over real REST with a second private book.
for(let n=1;n<=6;n++)await write(c,n);
const map=new Map();
const storage={get length(){return map.size;},key:i=>[...map.keys()][i],getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};
let recording=true,lose=true,decoded=null;
const sent=[];
const clientScope={book:other.book,generation:0};
const makeSync=()=>createF6HistoricalSync({
 context:()=>clientScope,canWrite:()=>recording,outbox:createF6HistoricalOutbox(storage),
 onReceipt:x=>{decoded=x;},makeId:randomUUID,
 request:async p=>{
   if(p.action!=='read')sent.push(structuredClone(p));
   const receipt=await history({...p,secret:c},jwt);
   if(p.action!=='read'&&lose){lose=false;throw Error('SIMULATED RESPONSE LOSS');}
   return receipt;
 }
});
let sync=makeSync();
const identity={tail:data.registration,flightId:records[0].flightId};
sync.reset(identity);await sync.refresh();
assert.equal(sync.state().phase,'READY');
await sync.save(decoded.intervals[0].id,confirmation);
assert.equal(sync.state().phase,'PENDING');assert.equal(map.size,1);
assert.equal((await read(c)).historyRevision,1);
sync=makeSync();recording=false;sync.reset(identity);await sync.refresh();
assert.equal(sync.state().phase,'PENDING');assert.equal(sent.length,1);
recording=true;await sync.refresh();
assert.equal(sync.state().phase,'READY');assert.equal(map.size,0);
assert.deepEqual(sent[0],sent[1]);
assert.equal(decoded.intervals[0].qualification,'OBSERVATION_ONLY');
console.log('PASS: real REST coordinator same-tab reload, recording OFF, idempotent response loss recovery');
await device({action:'master-reset',secret:a,generation:0});
assert.equal((await read(a)).historyRevision,3);
await device({action:'master-reset-all',secret:a,generation:1});
assert.equal((await read(a)).historyRevision,0);
assert.equal((await history(fresh)).performanceReset,true);
await device({action:'master-unlink',secret:a});
await err(()=>read(a),'DEVICE NOT LINKED');await err(()=>read(b,jwt),'DEVICE NOT LINKED');
assert.equal((await read(c)).historyRevision,1);
assert.deepEqual((await read(c)).confirmations[0].confirmation,confirmation);
console.log('PASS: historical local Auth/PostgREST, concurrent revision, private book, idempotency, observation replay, correction, clear, audit, reset, revocation');
