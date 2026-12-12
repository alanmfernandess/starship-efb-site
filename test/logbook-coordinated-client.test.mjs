import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {createLogbookSync} from '../data-card/logbook-sync.js';

const key='starship.efb.logbook.sync.v1',legacyKey='starship.efb.failure-logbook.v1';
const report=n=>({key:'00000000-0000-4000-8000-'+String(n).padStart(12,'0'),id:'fixture-flight',tail:'NDEMO',route:'A-B',failure:'UNKNOWN',phase:'CRUISE',date:'2026-12-12',time:'12:00',status:'OPEN'});
const change=n=>({change_id:'synthetic-'+n,report_key:report(n).key,payload:report(n)});
const response=rows=>({ok:true,status:200,text:async()=>JSON.stringify({rows,performanceGeneration:3})});
async function fixture(fn){
  const descriptors=Object.fromEntries(['localStorage','navigator','fetch','crypto'].map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)]));
  const state={book:'fixture-book',owner:'fixture-book',deviceKey:'a'.repeat(64),cursor:7,pending:[change(1)],known:[],generation:2,performanceGeneration:3,coordinatedSchema:1,coordinatedRevision:0,coordinatedHistory:[report(1)]};
  const storage=new Map([[key,JSON.stringify(state)],[legacyKey,JSON.stringify([report(90)])]]);
  let tail=Promise.resolve(),blocked=false,handler=()=>{throw Error('unexpected network');},calls=0,locksEnabled=true;
  const locks={request:(_name,_opts,fn)=>{const p=tail.then(fn);tail=p.catch(()=>{});return p;}};
  try{
    Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>{if(blocked)throw Error('fixture quota');storage.set(k,String(v));}}});
    Object.defineProperty(globalThis,'navigator',{configurable:true,value:{onLine:true,get locks(){return locksEnabled?locks:undefined;}}});
    Object.defineProperty(globalThis,'fetch',{configurable:true,value:async(_url,opts)=>{calls++;return handler(JSON.parse(opts.body).p,calls);}});
    if(!globalThis.crypto)Object.defineProperty(globalThis,'crypto',{configurable:true,value:webcrypto});
    const make=()=>{let state;const client=createLogbookSync({url:'https://synthetic.invalid',key:'fixture',coordinatedPersistence:true},s=>state=s);return {client,state:()=>state};};
    await fn({make,storage,saved:()=>JSON.parse(storage.get(key)),block:v=>blocked=v,handle:h=>handler=h,calls:()=>calls,locks:v=>locksEnabled=v});
  }finally{for(const [k,d] of Object.entries(descriptors)){if(d)Object.defineProperty(globalThis,k,d);else delete globalThis[k];}}
}
test('coordinated real client atomically retains concurrent enqueue and canonical history',()=>fixture(async f=>{
  const a=f.make(),b=f.make();
  const [[idA],[idB]]=await Promise.all([a.client.enqueue([report(2)]),b.client.enqueue([report(3)])]);
  assert.deepEqual(f.saved().pending.map(c=>c.change_id).sort(),['synthetic-1',idA,idB].sort());
  assert.equal(f.saved().coordinatedHistory.length,3);
  assert.equal(a.client.coordinatedHistory().some(r=>r.key===report(90).key),false);
}));
test('coordinated real client delayed ack keeps peer enqueue and commits history with cursor',()=>fixture(async f=>{
  const a=f.make(),b=f.make();let release,started;
  const entered=new Promise(r=>started=r),reply=new Promise(r=>release=r);
  f.handle((p,n)=>{if(n===1){started(p);return reply;}throw Error('fixture offline');});
  const flight=a.client.sync(()=>{});
  assert.deepEqual((await entered).changes.map(c=>c.change_id),['synthetic-1']);
  const [idB]=await b.client.enqueue([report(2)]);
  release(response([{sequence:8,payload:report(3)}]));await flight;
  assert.deepEqual(f.saved().pending.map(c=>c.change_id),[idB]);
  assert.equal(f.saved().cursor,8);assert.equal(f.saved().coordinatedHistory.length,3);
  assert.equal(a.state().issue,'fixture offline');
}));
test('coordinated real client refuses stale page and storage failure without acknowledging queue',()=>fixture(async f=>{
  const a=f.make(),b=f.make();let release,started;
  const entered=new Promise(r=>started=r),reply=new Promise(r=>release=r);
  f.handle((_p,n)=>{if(n===1){started();return reply;}return response([{sequence:8,payload:report(3)}]);});
  const flight=a.client.sync(()=>{});await entered;await b.client.sync(()=>{});
  const before=f.storage.get(key);release(response([{sequence:9,payload:report(4)}]));await flight;
  assert.equal(f.storage.get(key),before);assert.equal(a.state().issue,'LOCAL SYNC CONTEXT CHANGED');
  f.block(true);await assert.rejects(b.client.enqueue([report(5)]),/fixture quota/);assert.equal(f.storage.get(key),before);
}));
test('coordinated real client fails closed without locks or migration marker and blocks unsupported operations',()=>fixture(async f=>{
  const a=f.make(),before=f.storage.get(key);f.locks(false);
  await assert.rejects(async()=>a.client.enqueue([report(2)]),/LOCAL WRITE COORDINATION UNAVAILABLE/);
  await a.client.sync(()=>{});assert.equal(f.calls(),0);
  assert.throws(()=>a.client.masterControl('master-reset-all'),/COORDINATED OPERATION NOT AVAILABLE/);
  assert.equal(f.storage.get(key),before);f.locks(true);
  const legacy=f.saved();delete legacy.coordinatedSchema;f.storage.set(key,JSON.stringify(legacy));
  await assert.rejects(a.client.enqueue([report(2)]),/LOCAL SYNC STATE UNAVAILABLE/);
  assert.deepEqual(f.saved(),legacy);
}));
