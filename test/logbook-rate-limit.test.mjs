import test from 'node:test';
import assert from 'node:assert/strict';
import { createLogbookSync } from '../data-card/logbook-sync.js';

const key = 'starship.efb.logbook.sync.v1';
const config = {url:'https://synthetic.invalid',key:'fixture'};
const stamp = Date.UTC(2026,0,1);
const changes = n => Array.from({length:n},(_,i)=>({change_id:'id-'+i,report_key:'report-'+i,payload:{key:'report-'+i}}));
const reply = (body={rows:[],performanceGeneration:0}) => ({ok:true,status:200,text:async()=>JSON.stringify(body)});
const limited = (retry=null) => ({ok:false,status:429,headers:{get:k=>k.toLowerCase()==='retry-after'?retry:null},json:async()=>{throw Error('must not parse 429 body')}});
async function fixture(run,{count=1,legacy=false}={}) {
  let now=stamp, online=true, unavailable=false, handler=()=>reply(), state, resets=0, perfResets=0;
  const calls=[], values=new Map();
  const initial={...(legacy?{owner:'fixture-owner',session:{access:'fixture',expires:stamp+86400000}}:{book:'fixture-book',deviceKey:'a'.repeat(64)}),pending:changes(count),cursor:7,generation:0,performanceGeneration:0};
  values.set(key,JSON.stringify(initial));
  const descriptors=Object.fromEntries(['localStorage','navigator','fetch'].map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)]));
  const oldNow=Date.now;
  try {
    Date.now=()=>now;
    Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:k=>{if(unavailable&&k!==key)throw Error('storage read');return values.get(k)??null},setItem:(k,v)=>{if(unavailable&&k!==key)throw Error('storage write');values.set(k,String(v))}}});
    Object.defineProperty(globalThis,'navigator',{configurable:true,value:{get onLine(){return online}}});
    Object.defineProperty(globalThis,'fetch',{configurable:true,value:async(url,opts)=>{const call={path:url.slice(config.url.length),body:opts.body?JSON.parse(opts.body):null};calls.push(call);return handler(call);}});
    const make=()=>createLogbookSync(config,s=>state=s,()=>resets++,()=>perfResets++);
    await run({make,calls,values,advance:ms=>now+=ms,now:()=>now,handle:h=>handler=h,offline:()=>online=false,online:()=>online=true,unavailable:()=>unavailable=true,state:()=>state,persisted:()=>JSON.parse(values.get(key)),resets:()=>[resets,perfResets]});
  } finally {
    Date.now=oldNow;
    for(const [k,d] of Object.entries(descriptors)) {if(d)Object.defineProperty(globalThis,k,d);else delete globalThis[k];}
  }
}
const merge=()=>{};
test('429 non-JSON respects delta seconds and preserves queue, cursor and generation',()=>fixture(async f=>{
  const s=f.make();f.handle(()=>limited('60'));
  await s.sync(merge);assert.equal(f.state().issue,'TRY AGAIN LATER');
  assert.deepEqual(f.persisted().pending,changes(1));assert.equal(f.persisted().cursor,7);
  assert.deepEqual(s.performanceContext(),{book:'fixture-book',generation:0});
  f.advance(59999);await s.sync(merge);assert.equal(f.calls.length,1);
  f.advance(1);f.handle(()=>reply());await s.sync(merge);
  assert.equal(f.calls.length,2);assert.equal(s.queuedReports().length,0);assert.equal(f.state().issue,'');
}));
test('HTTP-date respected after recreation and across instances; offline makes no request',()=>fixture(async f=>{
  const a=f.make(),b=f.make();f.handle(()=>limited(new Date(stamp+90000).toUTCString()));
  await a.sync(merge);await b.sync(merge);assert.equal(f.calls.length,1);
  const reloaded=f.make();f.advance(89999);await reloaded.sync(merge);assert.equal(f.calls.length,1);
  f.advance(1);f.offline();await reloaded.sync(merge);assert.equal(f.calls.length,1);
  f.online();f.handle(()=>reply());await reloaded.sync(merge);assert.equal(f.calls.length,2);
}));
for(const value of [null,'invalid','-1','1.5','999999999999999999999']) {
  test('invalid or unavailable Retry-After uses 60s fallback: '+String(value),()=>fixture(async f=>{
    const s=f.make();f.handle(()=>limited(value));await s.sync(merge);
    f.advance(59999);await s.sync(merge);assert.equal(f.calls.length,1);
    f.advance(1);f.handle(()=>reply());await s.sync(merge);assert.equal(f.calls.length,2);
  }));
}
for(const value of ['0',new Date(stamp-1000).toUTCString()]) {
  test('zero or past Retry-After has a minimum one-second cooldown: '+value,()=>fixture(async f=>{
    const s=f.make();f.handle(()=>limited(value));await s.sync(merge);
    f.advance(999);await s.sync(merge);assert.equal(f.calls.length,1);
    f.advance(1);f.handle(()=>reply());await s.sync(merge);assert.equal(f.calls.length,2);
  }));
}
test('storage failure retains in-memory cooldown and pending data',()=>fixture(async f=>{
  f.unavailable();const s=f.make();f.handle(()=>limited('60'));
  await s.sync(merge);await s.sync(merge);
  assert.equal(f.calls.length,1);assert.deepEqual(f.persisted().pending,changes(1));assert.equal(f.state().issue,'TRY AGAIN LATER');
}));
test('second batch 429 retains exactly unacknowledged change and retries same ID',()=>fixture(async f=>{
  const s=f.make();f.handle(()=>f.calls.length===1?reply():limited('5'));
  await s.sync(merge);assert.equal(f.calls.length,2);assert.deepEqual(f.persisted().pending,changes(26).slice(25));
  assert.equal(f.persisted().cursor,7);f.advance(5000);f.handle(()=>reply());await s.sync(merge);
  assert.deepEqual(f.calls[2].body.p.changes,changes(26).slice(25));assert.equal(s.queuedReports().length,0);
},{count:26}));
test('legacy POST throttling retains IDs and subsequent read is not attempted',()=>fixture(async f=>{
  const s=f.make();f.handle(()=>limited('5'));await s.sync(merge);assert.equal(f.calls.length,1);
  assert.deepEqual(f.persisted().pending,changes(1));f.advance(5000);
  f.handle(call=>reply(call.body?null:[]));await s.sync(merge);assert.equal(f.calls.length,3);
  assert.deepEqual(f.calls[1].body,changes(1));assert.equal(s.queuedReports().length,0);
},{legacy:true}));
test('legacy read throttling after acknowledged POST does not duplicate upload',()=>fixture(async f=>{
  const s=f.make();f.handle(()=>f.calls.length===1?reply(null):limited('5'));
  await s.sync(merge);assert.equal(f.calls.length,2);assert.equal(s.queuedReports().length,0);
  f.advance(5000);f.handle(()=>reply([]));await s.sync(merge);
  assert.equal(f.calls.length,3);assert.equal(f.calls[2].body,null);assert.equal(f.persisted().cursor,7);
},{legacy:true}));
test('F5 and F6 share data cooldown, no automatic reset or F6 mutation replay',()=>fixture(async f=>{
  const s=f.make();f.handle(()=>limited('5'));
  await assert.rejects(s.masterControl('master-reset-all',s.resetContext()),/TRY AGAIN LATER/);
  await assert.rejects(s.performance('save',{id:'fixture'}),/TRY AGAIN LATER/);
  await assert.rejects(s.refreshPairing(),/TRY AGAIN LATER/);
  assert.equal(f.calls.length,1);assert.deepEqual(f.resets(),[0,0]);assert.deepEqual(f.persisted().pending,changes(1));
  f.advance(5000);f.handle(()=>reply());await s.sync(merge);
  assert.equal(f.calls.length,2);assert.equal(f.calls[1].body.p.action,'sync');assert.deepEqual(f.resets(),[0,0]);
}));
test('Auth and data cooldowns independent',()=>fixture(async f=>{
  const s=f.make();f.handle(call=>call.path.startsWith('/auth/')?limited('120'):reply());
  await assert.rejects(s.sendCode('fixture@example.invalid'),/TRY AGAIN LATER/);
  await s.sync(merge);assert.equal(f.calls.length,2);assert.equal(s.queuedReports().length,0);
  await assert.rejects(s.sendCode('fixture@example.invalid'),/TRY AGAIN LATER/);assert.equal(f.calls.length,2);
}));
test('ordinary RPC rejection is unchanged and does not establish cooldown',()=>fixture(async f=>{
  const s=f.make();f.handle(()=>({ok:false,status:400,json:async()=>({message:'DEVICE NOT LINKED'})}));
  await assert.rejects(s.performance('read',{tail:'NDEMO'}),/DEVICE NOT LINKED/);
  f.handle(()=>reply());await s.sync(merge);assert.equal(f.calls.length,2);
}));
test('later successful in-flight response does not clear another request cooldown',()=>fixture(async f=>{
  const s=f.make();let release;f.handle(call=>call.body.p.action==='read'?new Promise(resolve=>release=resolve):limited('10'));
  const reading=s.performance('read',{tail:'NDEMO'});
  await s.sync(merge);release(reply());await reading;
  await s.sync(merge);assert.equal(f.calls.length,2);assert.deepEqual(f.persisted().pending,changes(1));
}));
