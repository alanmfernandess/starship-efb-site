// Real two-tab Web Locks experiment, independent of the EFB and its network.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright';
assert.equal(process.env.GITHUB_ACTIONS,'true');
assert.equal(process.env.GITHUB_REF,'refs/heads/research/rcp-prototype');
const home='http://127.0.0.1:8765/gate-b-coordination/';
const source=await readFile(new URL('./f6-gate-b-storage.mjs',import.meta.url),'utf8');
const key='starship.efb.logbook.sync.v1';
const initial={book:'fixture-book',deviceKey:'a'.repeat(64),owner:'fixture-book',cursor:7,generation:2,performanceGeneration:3,pending:[],known:[],session:null,setupRecovery:'synthetic-recovery'};
const item=id=>({change_id:'change-'+id,report_key:'report-'+id,payload:{key:'report-'+id}});
let browser,context,count=0;
const pass=label=>{count++;console.log('GATE B STORAGE PASS',label);};
try{
  browser=await chromium.launch({headless:true});
  context=await browser.newContext();
  await context.route('**/*',route=>{
    const url=route.request().url();
    if(url===home)return route.fulfill({contentType:'text/html',body:'<!doctype html><title>Disposable coordination fixture</title>'});
    if(url===home+'store.mjs')return route.fulfill({contentType:'text/javascript',body:source});
    return route.abort('blockedbyclient');
  });
  const a=await context.newPage(),b=await context.newPage();
  await a.goto(home);await b.goto(home);
  await a.evaluate(({key,initial})=>localStorage.setItem(key,JSON.stringify(initial)),{key,initial});
  for(const page of [a,b])await page.evaluate(async()=>{
    const m=await import('./store.mjs');
    if(!navigator.locks)throw Error('Web Locks unavailable');
    window.store=m.createResearchStateStore();
    window.fixtureFenceOf=m.stateFence;
    window.fixtureFence=m.stateFence(store.read());
    if(window.fixtureFence?.book!=='fixture-book'||window.fixtureFence?.generation!==2)throw Error('fixture fence not initialized');
  });
  const read=()=>a.evaluate(()=>store.read());
  const enqueue=(page,change)=>page.evaluate(change=>store.enqueue(window.fixtureFence,[change]),change);
  const ack=(page,args)=>page.evaluate(args=>store.acknowledge(window.fixtureFence,args),args);
  await Promise.all([enqueue(a,item('a')),enqueue(b,item('b'))]);
  assert.deepEqual((await read()).pending.map(c=>c.change_id).sort(),['change-a','change-b']);
  pass('two independent tabs append without losing an ID');
  // Capture request context, then let another tab enqueue before acknowledgement.
  const received={cursorFrom:7,cursorTo:8,uploadedIds:['change-a'],knownKeys:['report-a']};
  await enqueue(b,item('c'));
  await ack(a,received);
  assert.deepEqual((await read()).pending.map(c=>c.change_id).sort(),['change-b','change-c']);
  assert.equal((await read()).cursor,8);
  pass('delayed acknowledgement removes only the confirmed ID');
  await assert.rejects(ack(b,{cursorFrom:7,cursorTo:9,uploadedIds:['change-b'],knownKeys:['report-b']}),/LOCAL SYNC CONTEXT CHANGED/);
  assert.equal((await read()).cursor,8);
  assert.deepEqual((await read()).pending.map(c=>c.change_id).sort(),['change-b','change-c']);
  pass('stale cursor cannot skip pages or acknowledge a peer batch');
  await a.evaluate(()=>store.reset(window.fixtureFence,{generation:3,performanceGeneration:4}));
  await assert.rejects(enqueue(b,item('obsolete')),/LOCAL SYNC CONTEXT CHANGED/);
  await assert.rejects(ack(b,{cursorFrom:8,cursorTo:9,uploadedIds:['change-b'],knownKeys:[]}),/LOCAL SYNC CONTEXT CHANGED/);
  assert.deepEqual((await read()).pending,[]);
  assert.equal((await read()).cursor,0);
  await a.evaluate(()=>window.fixtureFence=window.fixtureFenceOf(store.read()));
  await enqueue(a,item('fresh'));
  assert.deepEqual((await read()).pending.map(c=>c.change_id),['change-fresh']);
  pass('reset fences stale enqueue and acknowledgement; fresh generation allowed');
  const snapshot=await read();
  await assert.rejects(enqueue(a,item('fresh')),/LOCAL SYNC STATE UNAVAILABLE/);
  assert.deepEqual(await read(),snapshot);
  pass('duplicate pending ID rejected without state mutation');
  await assert.rejects(a.evaluate(async change=>{
    const m=await import('./store.mjs');
    const unavailable=m.createResearchStateStore({locks:null});
    return unavailable.enqueue(window.fixtureFence,[change]);
  },item('no-lock')),/LOCAL WRITE COORDINATION UNAVAILABLE/);
  await assert.rejects(a.evaluate(async change=>{
    const m=await import('./store.mjs');
    const unavailable=m.createResearchStateStore({storage:{getItem:k=>localStorage.getItem(k),setItem:()=>{throw Error('fixture quota');}}});
    return unavailable.enqueue(window.fixtureFence,[change]);
  },item('no-storage')),/fixture quota/);
  assert.deepEqual(await read(),snapshot);
  pass('no lock or failed storage write fails closed');
  // Simulated identity replacement, not a real unlink or server reset.
  await b.evaluate(key=>{const s=store.read();s.deviceKey='b'.repeat(64);localStorage.setItem(key,JSON.stringify(s));},key);
  await assert.rejects(enqueue(a,item('old-identity')),/LOCAL SYNC CONTEXT CHANGED/);
  const final=await read();
  assert.equal(final.setupRecovery,initial.setupRecovery);
  assert.equal(final.book,initial.book);
  assert.equal(final.deviceKey,'b'.repeat(64));
  assert.deepEqual(final.pending,snapshot.pending);
  pass('identity change fences old writes; unrelated fields preserved');
  console.log('GATE B STORAGE COMPLETE',count,'groups');
}finally{
  await context?.close();await browser?.close();
}
