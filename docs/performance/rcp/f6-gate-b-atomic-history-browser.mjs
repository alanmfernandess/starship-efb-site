// Real Chromium, synthetic origin and records only. No runtime imports of this experiment.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
assert.equal(process.env.GITHUB_ACTIONS,'true');
assert.equal(process.env.GITHUB_REF,'refs/heads/research/rcp-prototype');
const key='starship.efb.logbook.sync.v1',historyKey='starship.efb.failure-logbook.v1';
const report=n=>({key:'00000000-0000-4000-8000-'+String(n).padStart(12,'0'),id:'fixture-flight',tail:'NDEMO',route:'A-B',failure:'UNKNOWN',phase:'CRUISE',date:'2026-12-12',time:'12:00',status:'OPEN'});
const change=n=>({change_id:'change-'+n,report_key:report(n).key,payload:report(n)});
const initial={book:'fixture-book',deviceKey:'a'.repeat(64),owner:'fixture-book',cursor:7,generation:2,performanceGeneration:3,pending:[change(2)],known:[report(1).key],session:null,setupRecovery:'synthetic'};
const files=new Map();
for(const name of ['docs/performance/rcp/f6-gate-b-atomic-history.mjs','docs/performance/rcp/f6-gate-b-storage.mjs','data-card/logbook-model.js'])
  files.set('/'+name,await readFile(name,'utf8'));
const server=createServer((req,res)=>{
  if(req.url==='/'){res.writeHead(200,{'content-type':'text/html'});res.end('<!doctype html><title>Atomic history fixture</title>');}
  else if(files.has(req.url)){res.writeHead(200,{'content-type':'text/javascript'});res.end(files.get(req.url));}
  else {res.writeHead(404);res.end();}
});
let browser,context,count=0;
const pass=s=>{console.log('GATE B ATOMIC PASS',s);count++;};
try{
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  const home='http://127.0.0.1:'+server.address().port+'/';
  browser=await chromium.launch({headless:true});
  context=await browser.newContext();
  await context.route('**/*',route=>new URL(route.request().url()).origin===new URL(home).origin?route.continue():route.abort());
  const a=await context.newPage(),b=await context.newPage();
  async function init(page){
    await page.goto(home);
    await page.evaluate(async()=>{
      const m=await import('/docs/performance/rcp/f6-gate-b-atomic-history.mjs');
      const f=await import('/docs/performance/rcp/f6-gate-b-storage.mjs');
      if(!navigator.locks)throw Error('Web Locks unavailable');
      window.atomicStore=m.createAtomicHistoryExperiment();
      window.atomicFenceOf=f.stateFence;
    });
  }
  await init(a);await init(b);
  await a.evaluate(({key,historyKey,initial,history})=>{
    localStorage.setItem(key,JSON.stringify(initial));localStorage.setItem(historyKey,JSON.stringify(history));
  },{key,historyKey,initial,history:[report(1)]});
  const fence=await a.evaluate(s=>window.atomicFenceOf(s),initial);
  const raw=page=>page.evaluate(k=>localStorage.getItem(k),key);
  const read=page=>page.evaluate(()=>window.atomicStore.read());
  const invoke=(page,method,...args)=>page.evaluate(({method,args})=>window.atomicStore[method](...args),{method,args});
  const ids=s=>s.pending.map(c=>c.change_id).sort();
  const keys=s=>s.coordinatedHistory.map(r=>r.key).sort();
  const expectedKeys=(...ns)=>ns.map(n=>report(n).key).sort();
  await Promise.all([invoke(a,'migrate',fence),invoke(b,'migrate',fence)]);
  const migrated=await read(a);
  assert.equal(migrated.coordinatedRevision,0);assert.deepEqual(ids(migrated),['change-2']);
  assert.deepEqual(keys(migrated),expectedKeys(1,2));assert.equal(migrated.deviceKey,initial.deviceKey);
  assert.equal(migrated.setupRecovery,initial.setupRecovery);
  pass('concurrent explicit migration is idempotent and retains existing IDs');
  await Promise.all([invoke(a,'append',fence,[change(3)]),invoke(b,'append',fence,[change(4)])]);
  const beforeAck=await read(b);
  assert.deepEqual(ids(beforeAck),['change-2','change-3','change-4']);
  assert.deepEqual(keys(beforeAck),expectedKeys(1,2,3,4));
  await invoke(a,'acknowledge',fence,{cursorFrom:7,rows:[{sequence:8,payload:report(5)}],uploadedIds:['change-2']});
  const acked=await read(b);
  assert.equal(acked.cursor,8);assert.equal(acked.coordinatedRevision,3);
  assert.deepEqual(ids(acked),['change-3','change-4']);assert.deepEqual(keys(acked),expectedKeys(1,2,3,4,5));
  const snapshot=await raw(a);
  await assert.rejects(invoke(b,'acknowledge',fence,{cursorFrom:7,rows:[{sequence:9,payload:report(6)}],uploadedIds:['change-3']}),/LOCAL SYNC CONTEXT CHANGED/);
  assert.equal(await raw(b),snapshot);
  pass('delayed ack commits history, queue and cursor together; stale cursor rejected');
  // Force a real browser localStorage quota error in an isolated synthetic origin.
  // Construct the oversized payload within the page, never send it to an endpoint.
  const quotaError=await b.evaluate(({fence,row})=>window.atomicStore.acknowledge(fence,{
    cursorFrom:8,rows:[{sequence:9,payload:{...row,failure:'x'.repeat(8*1024*1024)}}],uploadedIds:['change-3']
  }).then(()=>null,e=>e.name),{fence,row:report(6)});
  assert.equal(quotaError,'QuotaExceededError');
  assert.equal(await raw(a),snapshot);
  await init(b);
  assert.equal(await raw(b),snapshot);assert.deepEqual(await read(b),acked);
  const recovered=await invoke(b,'acknowledge',fence,{cursorFrom:8,rows:[{sequence:9,payload:report(6)}],uploadedIds:['change-3']});
  assert.equal(recovered.cursor,9);assert.deepEqual(ids(recovered),['change-4']);
  assert.deepEqual(keys(recovered),expectedKeys(1,2,3,4,5,6));
  pass('actual quota failure preserves entire snapshot across reload; explicit retry succeeds');
  const reset=await invoke(a,'reset',fence,{generation:3,performanceGeneration:4});
  assert.deepEqual(reset.pending,[]);assert.deepEqual(reset.coordinatedHistory,[]);
  assert.deepEqual(reset.known,[]);assert.equal(reset.cursor,0);
  await assert.rejects(invoke(b,'acknowledge',fence,{cursorFrom:9,rows:[{sequence:10,payload:report(7)}],uploadedIds:['change-4']}),/LOCAL SYNC CONTEXT CHANGED/);
  await assert.rejects(invoke(b,'append',fence,[change(7)]),/LOCAL SYNC CONTEXT CHANGED/);
  assert.deepEqual(await read(b),reset);
  await init(b);assert.deepEqual(await read(b),reset);
  const freshFence=await b.evaluate(()=>window.atomicFenceOf(window.atomicStore.read()));
  const fresh=await invoke(b,'append',freshFence,[change(8)]);
  assert.deepEqual(ids(fresh),['change-8']);
  assert.deepEqual(fresh.coordinatedHistory,[{...report(8),timeline:[]}]);
  assert.deepEqual(await read(a),fresh);
  pass('reset fences delayed responses across tabs and reload; only fresh generation persists');
  // The legacy key is intentionally untouched in this experiment, not an approved live migration.
  assert.equal(await a.evaluate(k=>localStorage.getItem(k),historyKey),JSON.stringify([report(1)]));
  await a.evaluate(({key,initial})=>localStorage.setItem(key,JSON.stringify(initial)),{key,initial});
  await assert.rejects(invoke(b,'append',freshFence,[change(9)]),/LOCAL SYNC STATE UNAVAILABLE/);
  assert.equal(await raw(a),JSON.stringify(initial));
  pass('loss of migration marker fails closed; noncooperative legacy writer remains a blocker');
  assert.equal(count,5);
  console.log('GATE B ATOMIC COMPLETE',count,'groups');
}finally{
  await context?.close();await browser?.close();
  server.closeAllConnections();await new Promise(resolve=>server.close(resolve));
}
