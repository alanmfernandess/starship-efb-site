import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { createLogbookSync } from '../data-card/logbook-sync.js';

// Diagnostic: two independent instances, same localStorage record, no backend.
// A failing TODO is a known unresolved defect, not an acceptance pass.
test('concurrent tab snapshots must preserve both independently enqueued changes', {
  todo: 'Gate B: known stale snapshot overwrite; remove TODO only after a validated fix'
}, () => {
  const key='starship.efb.logbook.sync.v1';
  const state={book:'fixture-book',deviceKey:'a'.repeat(64),cursor:7,pending:[],known:[],generation:2,performanceGeneration:3};
  const storage=new Map([[key,JSON.stringify(state)]]);
  const descriptors=Object.fromEntries(['localStorage','crypto'].map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)]));
  try {
    Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,String(v))}});
    if(!globalThis.crypto) Object.defineProperty(globalThis,'crypto',{configurable:true,value:webcrypto});
    const config={url:'https://synthetic.invalid',key:'fixture'};
    const a=createLogbookSync(config,()=>{});
    const b=createLogbookSync(config,()=>{});
    const [idA]=a.enqueue([{key:'00000000-0000-4000-8000-000000000001'}]);
    const [idB]=b.enqueue([{key:'00000000-0000-4000-8000-000000000002'}]);
    const persisted=JSON.parse(storage.get(key));
    // Only counts and booleans in diagnostics, not payloads or credentials.
    assert.equal(persisted.book===state.book&&persisted.generation===2&&persisted.performanceGeneration===3,true);
    assert.equal(persisted.pending.some(c=>c.change_id===idB),true);
    assert.equal(persisted.pending.some(c=>c.change_id===idA),true,'first tab pending ID lost after second tab enqueue');
    assert.equal(persisted.pending.length,2);
  } finally {
    for(const [k,d] of Object.entries(descriptors)){
      if(d)Object.defineProperty(globalThis,k,d);else delete globalThis[k];
    }
  }
});


// A stale asynchronous acknowledgement must not overwrite another tab's new
// pending record. This also guards against a fix that only refreshes enqueue().
test('in-flight sync acknowledgement must retain another tab enqueue', {
  timeout: 5000,
  todo: 'Gate B: stale write after await; remove TODO only after a validated fix'
}, async () => {
  const key='starship.efb.logbook.sync.v1';
  const original={change_id:'00000000-0000-4000-8000-000000000010',report_key:'00000000-0000-4000-8000-000000000011',payload:{key:'00000000-0000-4000-8000-000000000011'}};
  const state={book:'fixture-book',deviceKey:'a'.repeat(64),cursor:7,pending:[original],known:[],generation:2,performanceGeneration:3};
  const storage=new Map([[key,JSON.stringify(state)]]);
  const descriptors=Object.fromEntries(['localStorage','crypto','fetch','navigator'].map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)]));
  let release, started;
  const entered=new Promise(resolve=>{started=resolve;});
  const response=new Promise(resolve=>{release=resolve;});
  let requests=0, flight;
  try {
    Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,String(v))}});
    if(!globalThis.crypto) Object.defineProperty(globalThis,'crypto',{configurable:true,value:webcrypto});
    Object.defineProperty(globalThis,'navigator',{configurable:true,value:{onLine:true}});
    Object.defineProperty(globalThis,'fetch',{configurable:true,value:async(_url,opts)=>{
      requests++;
      const ids=JSON.parse(opts.body).p.changes.map(c=>c.change_id);
      if(requests===1){started(ids);return response;}
      // Do not acknowledge the second tab's change: verify durable retention
      // even if the next batch hits infrastructure failure.
      throw new Error('fixture network unavailable');
    }});
    const config={url:'https://synthetic.invalid',key:'fixture'};
    const a=createLogbookSync(config,()=>{}), b=createLogbookSync(config,()=>{});
    flight=a.sync(()=>{});
    assert.deepEqual(await entered,[original.change_id]);
    const [idB]=b.enqueue([{key:'00000000-0000-4000-8000-000000000012'}]);
    release({ok:true,status:200,text:async()=>JSON.stringify({rows:[],performanceGeneration:3})});
    await flight;
    const persisted=JSON.parse(storage.get(key));
    assert.equal(persisted.book===state.book&&persisted.generation===2&&persisted.performanceGeneration===3,true);
    assert.equal(persisted.pending.some(c=>c.change_id===original.change_id),false);
    assert.equal(persisted.pending.some(c=>c.change_id===idB),true,'peer pending ID lost by stale acknowledgement');
  } finally {
    release({ok:true,status:200,text:async()=>JSON.stringify({rows:[],performanceGeneration:3})});
    if(flight) await flight;
    for(const [k,d] of Object.entries(descriptors)){
      if(d)Object.defineProperty(globalThis,k,d);else delete globalThis[k];
    }
  }
});
