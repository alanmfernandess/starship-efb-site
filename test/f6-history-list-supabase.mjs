// Read-only historical list against a disposable local Auth/PostgREST stack.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {randomUUID,randomBytes} from 'node:crypto';
import {createF6WaypointSession} from '../data-card/f6-waypoint-session.js';
const url=new URL(process.env.API_URL||'');
assert.equal(url.protocol,'http:');assert.ok(['127.0.0.1','localhost'].includes(url.hostname));
const key=process.env.ANON_KEY||process.env.PUBLISHABLE_KEY;assert.ok(key);
const {data,records}=JSON.parse(execFileSync(process.execPath,['test/f6-waypoint-db-fixture.mjs','--json'],{encoding:'utf8'}));
const secret=()=>randomBytes(32).toString('hex');
const a=secret(),b=secret(),c=secret(),recovery=secret();
async function rpc(name,p,token=key){
 const response=await fetch(new URL('/rest/v1/rpc/'+name,url),{method:'POST',headers:{apikey:key,Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({p})});
 const result=await response.json();if(!response.ok)throw Error(result.message||'RPC FAILED');return result;
}
const device=(p,t)=>rpc('starship_logbook_device',p,t);
const list=(s,tail=data.registration,cursor=null,t)=>rpc('starship_f6_history_list_v1',{secret:s,tail,cursor},t);
const create=async(s,archive)=>rpc('starship_f6_waypoints_v1',{action:'write',secret:s,tail:archive.input.registration,flight:archive.flightId,recordingF6:true,performanceGeneration:0,expectedRevision:0,operationId:randomUUID(),archive});
let first;
for(let i=0;i<30;i++){try{first=await device({action:'create',secret:a,recovery});await list(a);break;}catch(e){if(i===29)throw e;await new Promise(r=>setTimeout(r,1000));}}
await device({action:'recover',secret:b,recovery});
const other=await device({action:'create',secret:c,recovery:secret()});
assert.notEqual(first.book,other.book);
const auth=await fetch(new URL('/auth/v1/signup',url),{method:'POST',headers:{apikey:key,'Content-Type':'application/json'},body:JSON.stringify({email:randomUUID()+'@example.com',password:secret()})});
assert.ok(auth.ok);const jwt=(await auth.json()).access_token;assert.ok(jwt);
assert.deepEqual((await list(a)).rows,[]);
const original=records[0];await create(a,original);
const second=createF6WaypointSession({...data,generatedAt:data.generatedAt+1},{regime:'MNOP',antiIce:'off',routeOptions:{MAIN:{initialFuelLb:1000}}});
second.setActual('MAIN',2,900);const newer=second.exportArchive();await create(a,newer);
await create(c,original);
const result=await list(b,data.registration,null,jwt);
assert.equal(result.book,first.book);assert.equal(result.performanceGeneration,0);assert.equal(result.tail,data.registration);
assert.deepEqual(result.rows.map(x=>x.flightId),[newer.flightId,original.flightId]);
assert.ok(result.rows.every(x=>x.revision===1&&x.legacySample===false&&typeof x.updatedAt==='string'));
assert.equal(result.nextCursor,null);
// Positive exact-overlap flag: seed only the disposable synthetic legacy row.
// A second OFP for the same route must not inherit the flag.
const db=new URL(process.env.DB_URL||'');assert.ok(['127.0.0.1','localhost'].includes(db.hostname));
execFileSync('psql',[db.href,'-X','-v','ON_ERROR_STOP=1','-v','book='+first.book,'-v','tail='+data.registration,'-v','flight='+original.flightId,'-v','sample_id='+randomUUID()],{
 input:"insert into starship_private.performance_samples(book,tail,id,sample) values (:'book'::uuid,:'tail',:'sample_id'::uuid,jsonb_build_object('flight',:'flight','tail',:'tail'));\n",
 stdio:['pipe','pipe','pipe']});
assert.deepEqual((await list(a)).rows.map(x=>[x.flightId,x.legacySample]),[[newer.flightId,false],[original.flightId,true]]);
assert.equal((await list(c)).rows[0].legacySample,false);
assert.deepEqual((await list(a,data.registration,newer.flightId)).rows.map(x=>x.flightId),[original.flightId]);
assert.deepEqual((await list(a,'OTHER')).rows,[]);
assert.deepEqual((await list(c)).rows.map(x=>x.flightId),[original.flightId]);
await assert.rejects(()=>list(secret()),/DEVICE NOT LINKED/);
await assert.rejects(()=>list(a,data.registration,'bad'),/INVALID HISTORICAL LIST REQUEST/);
await assert.rejects(()=>rpc('starship_f6_history_list_v1',{secret:a,tail:data.registration,book:other.book}),/INVALID HISTORICAL LIST REQUEST/);
await device({action:'master-reset',secret:a,generation:0});
assert.equal((await list(a)).rows.length,2);
await device({action:'master-reset-all',secret:a,generation:1});
assert.deepEqual((await list(a)).rows,[]);assert.equal((await list(c)).rows.length,1);
await device({action:'master-unlink',secret:a});
await assert.rejects(()=>list(a),/DEVICE NOT LINKED/);await assert.rejects(()=>list(b,data.registration,null,jwt),/DEVICE NOT LINKED/);
console.log('PASS: historical aircraft index, scope, cursor, Auth, legacy separation, reset and revocation');
