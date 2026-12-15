// Real local Supabase REST/Auth endpoints; never use production.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {randomUUID,randomBytes} from 'node:crypto';
import {createF6WaypointSync} from '../data-card/f6-waypoint-sync.js';
import {createF6WaypointOutbox} from '../data-card/f6-waypoint-outbox.js';
import {restoreF6WaypointSession} from '../data-card/f6-waypoint-session.js';

const url=new URL(process.env.API_URL||'');
assert.equal(url.protocol,'http:');
assert.ok(['127.0.0.1','localhost'].includes(url.hostname),'Only loopback permitted');
const key=process.env.ANON_KEY||process.env.PUBLISHABLE_KEY;
assert.ok(key,'Missing local anon/publishable key');
const {data,records}=JSON.parse(execFileSync(process.execPath,['test/f6-waypoint-db-fixture.mjs','--json'],{encoding:'utf8'}));
const secret=()=>randomBytes(32).toString('hex');
const a=secret(),b=secret(),c=secret(),rec=secret();
async function http(path,body,token=key,method='POST',headers={}){
  const res=await fetch(new URL(path,url),{method,headers:{apikey:key,Authorization:'Bearer '+token,'Content-Type':'application/json',...headers},...(body===undefined?{}:{body:JSON.stringify(body)})});
  const raw=await res.text();
  let value;try{value=JSON.parse(raw);}catch{value=raw;}
  return {ok:res.ok,status:res.status,value};
}
async function rpc(name,p,token){
  const r=await http('/rest/v1/rpc/'+name,{p},token);
  if(!r.ok)throw Error(r.value?.message||'RPC HTTP '+r.status);
  return r.value;
}
const device=(p,token)=>rpc('starship_logbook_device',p,token);
const waypoint=(p,token)=>rpc('starship_f6_waypoints_v1',p,token);
const read=(s,token,flight=records[0].flightId,tail=data.registration)=>waypoint({action:'read',secret:s,flight,tail},token);
const write=(s,n,op=randomUUID())=>({action:'write',secret:s,flight:records[0].flightId,tail:data.registration,recordingF6:true,performanceGeneration:0,expectedRevision:n-1,operationId:op,archive:records[n-1]});
const expectError=async(fn,reason)=>assert.rejects(fn,new RegExp(reason));
const delay=ms=>new Promise(r=>setTimeout(r,ms));
let first;
for(let i=0;i<30;i++){
  try{first=await device({action:'create',secret:a,recovery:rec});await read(a);break;}
  catch(e){if(i===29)throw e;await delay(1000);}
}
assert.equal(first.performanceGeneration,0);
const second=await device({action:'recover',secret:b,recovery:rec});
const other=await device({action:'create',secret:c,recovery:secret()});
assert.equal(first.book,second.book);assert.notEqual(first.book,other.book);
assert.deepEqual(await read(a),{performanceGeneration:0,revision:0,archive:null});
const auth=await http('/auth/v1/signup',{email:randomUUID()+'@example.com',password:secret()});
assert.ok(auth.ok&&auth.value.access_token,'Local Auth did not issue a session');
const jwt=auth.value.access_token;
assert.equal((await read(b,jwt)).revision,0);
for(const token of [key,jwt]){
  for(const table of ['f6_waypoint_archives','f6_waypoint_mutations']){
    const denied=await http('/rest/v1/'+table,undefined,token,'GET',{'Accept-Profile':'starship_private'});
    assert.ok(!denied.ok,'Private table exposed: '+table);
  }
}
await expectError(()=>read(secret()),'DEVICE NOT LINKED');
await expectError(()=>waypoint({...write(a,1),book:other.book}),'INVALID WAYPOINT REQUEST');
await expectError(()=>waypoint({...write(a,1),recordingF6:false}),'F6 RECORDING OFF');
assert.equal((await waypoint({...write(a,1),performanceGeneration:1})).performanceReset,true);
const hostile=write(a,1);hostile.archive=structuredClone(hostile.archive);hostile.archive.events[0].fuelLb=-1;
await expectError(()=>waypoint(hostile),'INVALID AFOB EVENT');
assert.equal((await read(a)).revision,0);

// Real concurrent requests on the same book (different device and UUID).
const w1=write(a,1),w2=write(b,1);
const attempts=await Promise.allSettled([waypoint(w1),waypoint(w2,jwt)]);
assert.equal(attempts.filter(x=>x.status==='fulfilled').length,1);
assert.match(attempts.find(x=>x.status==='rejected').reason.message,/WAYPOINT REVISION CONFLICT/);
const winner=attempts[0].status==='fulfilled'?w1:w2;
assert.equal((await waypoint(winner)).idempotent,true);
await expectError(()=>waypoint({...winner,expectedRevision:1}),'OPERATION ID ALREADY USED');
assert.deepEqual((await read(b,jwt)).archive,records[0]);
assert.equal((await read(c)).revision,0);
assert.equal((await read(a,undefined,records[0].flightId.replace('SBGR','SBKP'))).revision,0);
const frozen=write(a,2);frozen.archive=structuredClone(frozen.archive);frozen.archive.options.MAIN.initialFuelLb=1001;
await expectError(()=>waypoint(frozen),'FROZEN WAYPOINT BASIS CHANGED');
assert.equal((await read(a)).revision,1);

// The real client coordinator, real HTTP, and the actual outbox implementation.
// Storage emulator models same-tab sessionStorage; browser lifecycle is separate.
const map=new Map();
const storage={get length(){return map.size;},key:i=>[...map.keys()][i],getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};
const scope={book:first.book,generation:0};
let recording=true,lose=true,restored;
const makeSync=()=>createF6WaypointSync({
  context:()=>scope,canWrite:()=>recording,outbox:createF6WaypointOutbox(storage),
  onArchive:s=>{restored=s;},
  request:async(action,p,ctx)=>{
    const result=await waypoint({action,secret:a,...p,...(action==='write'?{performanceGeneration:ctx.generation}:{})});
    if(action==='write'&&lose){lose=false;throw Error('SIMULATED RESPONSE LOSS');}
    return result;
  }
});
let sync=makeSync();sync.reset(data);await sync.refresh();assert.equal(sync.state().revision,1);
await sync.save(restoreF6WaypointSession(records[1],{currentData:data}));
assert.equal(sync.state().phase,'PENDING');assert.equal(map.size,1);assert.equal((await read(b)).revision,2);
sync=makeSync();sync.reset({...data,generatedAt:data.generatedAt+1});await sync.refresh();assert.equal(sync.state().revision,0);assert.equal(map.size,1);
sync.reset(data);recording=false;await sync.refresh();assert.equal(sync.state().phase,'PENDING');assert.equal(sync.state().revision,2);
recording=true;await sync.refresh();assert.equal(sync.state().phase,'READY');assert.equal(sync.state().revision,2);assert.equal(map.size,0);
assert.deepEqual(restored.exportArchive(),records[1]);
for(let n=3;n<=5;n++){
  assert.equal((await waypoint(write(b,n),jwt)).revision,n);
  assert.deepEqual((await read(a)).archive,records[n-1]);
}
assert.equal((await waypoint(write(c,1))).revision,1);
await device({action:'master-reset',secret:a,generation:0});
assert.equal((await read(a)).revision,5);
await device({action:'master-reset-all',secret:a,generation:1});
assert.equal((await read(a)).revision,0);assert.equal((await read(b)).performanceGeneration,1);
assert.equal((await waypoint(winner)).performanceReset,true);
assert.equal((await read(c)).revision,1);
await device({action:'master-unlink',secret:a});
await expectError(()=>read(a),'DEVICE NOT LINKED');
await expectError(()=>read(b,jwt),'DEVICE NOT LINKED');
assert.equal((await read(c)).revision,1);
console.log('PASS: local Auth/PostgREST, isolated books, concurrent revision, idempotency, frozen reference, outbox recovery, F5/full reset and revocation');
