import test from 'node:test';
import assert from 'node:assert/strict';
import {createAtomicHistoryExperiment} from '../docs/performance/rcp/f6-gate-b-atomic-history.mjs';
import {stateFence} from '../docs/performance/rcp/f6-gate-b-storage.mjs';

const key='starship.efb.logbook.sync.v1',historyKey='starship.efb.failure-logbook.v1';
const report=n=>({key:'00000000-0000-4000-8000-'+String(n).padStart(12,'0'),id:'fixture-flight',tail:'NDEMO',route:'A-B',failure:'UNKNOWN',phase:'CRUISE',date:'2026-12-12',time:'12:00',status:'OPEN'});
const change=n=>({change_id:'change-'+n,report_key:report(n).key,payload:report(n)});
function fixture(){
  const state={book:'fixture-book',deviceKey:'a'.repeat(64),owner:'fixture-book',cursor:7,generation:2,performanceGeneration:3,pending:[change(2)],known:[report(1).key],session:null,setupRecovery:'synthetic'};
  const data=new Map([[key,JSON.stringify(state)],[historyKey,JSON.stringify([report(1)])]]);
  let tail=Promise.resolve(),blocked=false,writes=0;
  const locks={request:(_name,_options,fn)=>{const next=tail.then(fn);tail=next.catch(()=>{});return next;}};
  const storage={getItem:k=>data.get(k)??null,setItem:(k,v)=>{if(blocked)throw Error('fixture quota');data.set(k,v);writes++;}};
  return {a:createAtomicHistoryExperiment({storage,locks}),b:createAtomicHistoryExperiment({storage,locks}),fence:stateFence(state),data,blocked:v=>blocked=v,writes:()=>writes};
}
test('atomic history migration preserves credentials, IDs and legacy history; idempotent',async()=>{
  const f=fixture(),before=f.data.get(historyKey);
  const s=await f.a.migrate(f.fence);
  assert.equal(s.deviceKey,'a'.repeat(64));assert.equal(s.setupRecovery,'synthetic');
  assert.deepEqual(s.pending,[change(2)]);assert.equal(s.cursor,7);
  assert.deepEqual(s.coordinatedHistory.map(r=>r.key).sort(),[report(1).key,report(2).key].sort());
  assert.equal(f.data.get(historyKey),before);
  assert.deepEqual(await f.b.migrate(f.fence),s);assert.equal(f.writes(),1);
});
test('atomic append and delayed acknowledgement preserve peer queue and history',async()=>{
  const f=fixture();await f.a.migrate(f.fence);
  await Promise.all([f.a.append(f.fence,[change(3)]),f.b.append(f.fence,[change(4)])]);
  const s=await f.a.acknowledge(f.fence,{cursorFrom:7,rows:[{sequence:8,payload:report(2)}],uploadedIds:['change-2']});
  assert.deepEqual(s.pending.map(c=>c.change_id).sort(),['change-3','change-4']);
  assert.equal(s.coordinatedHistory.length,4);assert.equal(s.cursor,8);
  const previous=f.data.get(key);
  await assert.rejects(f.b.acknowledge(f.fence,{cursorFrom:7,rows:[{sequence:9,payload:report(5)}],uploadedIds:['change-3']}),/LOCAL SYNC CONTEXT CHANGED/);
  assert.equal(f.data.get(key),previous);
});
test('failed storage write retains entire queue, cursor and history; retry does not lose page',async()=>{
  const f=fixture();await f.a.migrate(f.fence);
  const previous=f.data.get(key);
  const args={cursorFrom:7,rows:[{sequence:8,payload:report(5)}],uploadedIds:['change-2']};
  f.blocked(true);await assert.rejects(f.a.acknowledge(f.fence,args),/fixture quota/);
  assert.equal(f.data.get(key),previous);
  f.blocked(false);
  const s=await f.b.acknowledge(f.fence,args);
  assert.equal(s.cursor,8);assert.equal(s.pending.length,0);
  assert.equal(s.coordinatedHistory.some(r=>r.key===report(5).key),true);
});
test('reset atomically clears both canonical history and queue, old responses cannot resurrect',async()=>{
  const f=fixture();await f.a.migrate(f.fence);
  const s=await f.a.reset(f.fence,{generation:3,performanceGeneration:4});
  await assert.rejects(f.b.append(f.fence,[change(3)]),/LOCAL SYNC CONTEXT CHANGED/);
  await assert.rejects(f.b.acknowledge(f.fence,{cursorFrom:7,rows:[{sequence:8,payload:report(5)}],uploadedIds:['change-2']}),/LOCAL SYNC CONTEXT CHANGED/);
  assert.deepEqual(f.b.read(),s);assert.deepEqual(s.coordinatedHistory,[]);assert.deepEqual(s.pending,[]);
  assert.equal(s.cursor,0);
  // Legacy history retained in this experiment; it must never be read as canonical after migration.
  assert.ok(f.data.get(historyKey).includes(report(1).key));
  const fresh=await f.b.append(stateFence(s),[change(6)]);
  // The approved merge model normalizes a new report with an empty timeline.
  assert.deepEqual(fresh.coordinatedHistory,[{...report(6),timeline:[]}]);
  assert.deepEqual(fresh.pending,[change(6)]);
  assert.deepEqual(f.b.read(),fresh);
});
test('malformed page is rejected before any cursor or queue mutation',async()=>{
  const f=fixture();await f.a.migrate(f.fence);const before=f.data.get(key);
  await assert.rejects(async()=>f.a.acknowledge(f.fence,{cursorFrom:7,rows:[{sequence:8,payload:report(5)},{sequence:8,payload:report(6)}],uploadedIds:['change-2']}),/LOCAL SYNC STATE UNAVAILABLE/);
  assert.equal(f.data.get(key),before);
});
test('legacy overwrite removing migration marker fails closed, not silently reimported',async()=>{
  const f=fixture(),old=f.data.get(key);await f.a.migrate(f.fence);
  f.data.set(key,old);
  await assert.rejects(f.b.append(f.fence,[change(3)]),/LOCAL SYNC STATE UNAVAILABLE/);
  // This detects a lost marker, not all legacy writers. No automatic migration retry.
  assert.equal(f.data.get(key),old);
});
