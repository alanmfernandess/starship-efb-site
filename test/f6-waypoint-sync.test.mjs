import test from 'node:test';
import assert from 'node:assert/strict';
import {createF6WaypointSync} from '../data-card/f6-waypoint-sync.js';
import {createF6WaypointSession} from '../data-card/f6-waypoint-session.js';
const data={generatedAt:1800000000,origin:'SBGL',destination:'SBGR',registration:'N123TEST',zeroFuelWeightLb:11878,
  f6Navlog:{schema:'F6_NAVLOG_V1',status:'AVAILABLE',points:[{sequence:0,ident:'FIRST',type:'wpt',stage:'CRZ',altitudeFt:26000}]}};
const fresh=()=>createF6WaypointSession(data,{regime:'MNOP',antiIce:'off',routeOptions:{MAIN:{initialFuelLb:1000}}});
function fixture(){
  let ctx={book:'A',generation:0},on=true,latest=null,remote=null,rev=0,lose=false,fail=null,id=0;
  const calls=[],ops=new Map();
  const sync=createF6WaypointSync({context:()=>ctx,canWrite:()=>on,makeId:()=>String(++id),
    onArchive:s=>{latest=s;},onContextChange:()=>{latest=null;},
    request:async(action,p,expected)=>{
      calls.push({action,p,expected});if(fail)throw Error(fail);
      if(action==='read')return {performanceGeneration:expected.generation,revision:rev,archive:remote};
      if(ops.has(p.operationId))return {performanceGeneration:expected.generation,revision:rev,archive:remote,idempotent:true};
      if(p.expectedRevision!==rev)throw Error('WAYPOINT REVISION CONFLICT');
      remote=p.archive;rev++;ops.set(p.operationId,p);
      if(lose){lose=false;throw Error('REQUEST FAILED');}
      return {performanceGeneration:expected.generation,revision:rev,archive:remote,saved:true};
    }});
  return {sync,calls,latest:()=>latest,lose:()=>{lose=true;},on:v=>{on=v;},fail:v=>{fail=v;},ctx:v=>{ctx=v;},resetRemote:()=>{remote=null;rev=0;ops.clear();}};
}
test('lost response retains exact operation; F6 OFF blocks retry; read restores on a new coordinator session',async()=>{
  const f=fixture(),s=fresh();f.sync.reset(data);await f.sync.refresh();
  assert.ok(f.sync.state().ready);s.setActual('MAIN',0,900);f.lose();await f.sync.save(s);
  assert.equal(f.sync.state().phase,'PENDING');assert.equal(f.latest(),null);
  const original=f.calls.at(-1).p;
  f.on(false);await f.sync.refresh();assert.equal(f.calls.at(-1).p,original);
  f.on(true);await f.sync.refresh();assert.deepEqual(f.calls.at(-1).p,original);
  assert.equal(f.latest().snapshot('MAIN').rows[0].afobLb,900);assert.equal(f.sync.state().revision,1);
  f.sync.reset(data);await f.sync.refresh();assert.equal(f.sync.state().revision,1);
});
test('revision conflict does not retry a stale write; next refresh reloads server',async()=>{
  const f=fixture();f.sync.reset(data);await f.sync.refresh();const s=fresh();s.setActual('MAIN',0,900);
  f.fail('WAYPOINT REVISION CONFLICT');await f.sync.save(s);assert.equal(f.sync.state().phase,'CONFLICT');assert.equal(f.sync.state().pending,false);
  f.fail(null);await f.sync.refresh();assert.equal(f.calls.at(-1).action,'read');assert.ok(f.sync.state().ready);
});
test('generation or book change discards old pending payload before read',async()=>{
  const f=fixture();f.sync.reset(data);await f.sync.refresh();const s=fresh();s.setActual('MAIN',0,900);
  f.lose();await f.sync.save(s);f.ctx({book:'A',generation:1});f.resetRemote();await f.sync.refresh();
  assert.equal(f.calls.at(-1).action,'read');assert.equal(f.sync.state().revision,0);assert.equal(f.sync.state().pending,false);
});
test('delayed response cannot adopt archive after flight/context switch',async()=>{
  let ctx={book:'A',generation:0},resolve,adopted=false;
  const sync=createF6WaypointSync({context:()=>ctx,canWrite:()=>true,onArchive:()=>{adopted=true;},
    request:()=>new Promise(r=>{resolve=r;})});
  sync.reset(data);const load=sync.refresh();ctx={book:'B',generation:0};
  resolve({performanceGeneration:0,revision:0,archive:null});await load;
  assert.equal(adopted,false);assert.equal(sync.state().busy,false);assert.equal(sync.state().ready,false);
});
