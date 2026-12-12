import test from 'node:test';
import assert from 'node:assert/strict';
import { createLogbookSync } from '../data-card/logbook-sync.js';

const key='starship.efb.logbook.sync.v1';
const api='https://synthetic.invalid';
const gateway='https://gateway.synthetic.invalid';
const changes=Array.from({length:26},(_,i)=>({change_id:'id-'+i,report_key:'r-'+i,payload:{key:'r-'+i}}));
const ok=(body)=>({status:200,ok:true,text:async()=>JSON.stringify(body)});
const error=(status,message)=>({status,ok:false,json:async()=>({message}),headers:{get:()=>null}});
const paired={book:'fixture-book',deviceKey:'a'.repeat(64),generation:2,performanceGeneration:3,cursor:7,pending:changes,known:['existing']};
async function fixture(run,{initial=paired,origin=gateway,legacyDefault=false}={}){
  const values=new Map([[key,JSON.stringify(initial)]]),calls=[];
  let online=true, handler=()=>ok({rows:[],performanceGeneration:3}), resets=0, state;
  const descriptors=Object.fromEntries(['localStorage','navigator','fetch'].map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)]));
  try{
    Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,String(v))}});
    Object.defineProperty(globalThis,'navigator',{configurable:true,value:{get onLine(){return online}}});
    Object.defineProperty(globalThis,'fetch',{configurable:true,value:async(url,opts)=>{
      const call={url,opts,body:opts.body?JSON.parse(opts.body):null};calls.push(call);return handler(call);
    }});
    const make=()=>createLogbookSync({url:api,key:'fixture',...(legacyDefault?{}:{deviceRpcGatewayOrigin:origin})},s=>state=s,()=>resets++,()=>resets++);
    await run({make,calls,handle:h=>handler=h,stored:()=>JSON.parse(values.get(key)),state:()=>state,resetCount:()=>resets,offline:()=>online=false,online:()=>online=true});
  }finally{
    for(const [k,d] of Object.entries(descriptors)){if(d)Object.defineProperty(globalThis,k,d);else delete globalThis[k];}
  }
}
test('default transport preserves exact original RPC routes and headers',()=>fixture(async f=>{
  const s=f.make();await s.performance('read',{tail:'NDEMO'});await s.sync(()=>{});
  assert.equal(f.calls[0].url,api+'/rest/v1/rpc/starship_aircraft_performance');
  assert.equal(f.calls[1].url,api+'/rest/v1/rpc/starship_logbook_device');
  assert.equal(f.calls[0].opts.headers.apikey,'fixture');assert.equal(f.calls[0].opts.redirect,undefined);
},{legacyDefault:true}));
test('opt-in gateway maps only two routes, preserves envelope and does not forward API key',()=>fixture(async f=>{
  const s=f.make();await s.performance('read',{tail:'NDEMO'});await s.sync(()=>{});
  assert.equal(f.calls[0].url,gateway+'/rpc/performance');assert.equal(f.calls[1].url,gateway+'/rpc/logbook');
  assert.deepEqual(f.calls[0].body,{p:{tail:'NDEMO',action:'read',secret:paired.deviceKey,performanceGeneration:3}});
  assert.deepEqual(f.calls[1].body,{p:{action:'sync',secret:paired.deviceKey,changes:changes.slice(0,25),cursor:7,generation:2}});
  for(const c of f.calls){assert.equal(c.opts.method,'POST');assert.equal(c.opts.redirect,'error');assert.equal(c.opts.credentials,'omit');assert.equal(c.opts.headers.apikey,undefined);}
  assert.equal(f.stored().book,paired.book);assert.equal(f.stored().deviceKey,paired.deviceKey);assert.equal(f.resetCount(),0);
}));
test('both routes retain same batch IDs, page cursor and history across 26 changes and 101 records',async()=>{
  const results=[];
  for(const legacyDefault of [true,false]) await fixture(async f=>{
    const rows=Array.from({length:101},(_,i)=>({sequence:i+8,payload:{key:'h-'+i}})), merged=[];
    f.handle(()=>ok({rows:f.calls.length===1?rows.slice(0,100):rows.slice(100),performanceGeneration:3}));
    await f.make().sync(rs=>merged.push(...rs));
    assert.equal(f.calls.length,2);assert.deepEqual(f.calls[1].body.p.changes,changes.slice(25));assert.equal(f.calls[1].body.p.cursor,107);
    assert.equal(f.stored().cursor,108);assert.equal(f.stored().pending.length,0);assert.equal(merged.length,101);
    results.push({payloads:f.calls.map(c=>c.body),stored:f.stored(),merged});
  },{legacyDefault});
  assert.deepEqual(results[0],results[1]);
});
test('second batch ambiguous response retains unacknowledged ID across offline reload',()=>fixture(async f=>{
  f.handle(()=>f.calls.length===1?ok({rows:[],performanceGeneration:3}):error(503,'DEVICE REVOKED'));
  await f.make().sync(()=>{});assert.equal(f.calls.length,2);assert.deepEqual(f.stored().pending,changes.slice(25));
  assert.equal(f.stored().book,paired.book);assert.equal(f.resetCount(),0);
  f.offline();const reloaded=f.make();await reloaded.sync(()=>{});assert.equal(f.calls.length,2);
  f.online();f.handle(()=>ok({rows:[],performanceGeneration:3}));await reloaded.sync(()=>{});
  assert.equal(f.calls.length,3);assert.deepEqual(f.calls[2].body.p.changes,changes.slice(25));
}));
for(const status of [401,404,503]) test('gateway '+status+' never detaches or falls back',()=>fixture(async f=>{
  f.handle(()=>error(status,'DEVICE REVOKED'));const s=f.make();
  await assert.rejects(s.refreshPairing(),/REQUEST FAILED/);
  await assert.rejects(s.performance('read',{tail:'NDEMO'}),/REQUEST FAILED/);
  assert.equal(f.calls.length,2);assert.ok(f.calls.every(c=>c.url.startsWith(gateway+'/rpc/')));
  assert.deepEqual(f.stored(),paired);assert.equal(f.resetCount(),0);
}));
test('gateway 400 preserves business rejection; uncertain mutation has no automatic replay',()=>fixture(async f=>{
  const s=f.make();f.handle(()=>error(400,'FLIGHT POINT CHANGED'));
  await assert.rejects(s.performance('phase-correct',{tail:'NDEMO'}),/FLIGHT POINT CHANGED/);
  f.handle(()=>{throw new Error('network unavailable')});
  await assert.rejects(s.masterControl('master-reset-all',s.resetContext()),/network unavailable/);
  assert.equal(f.calls.length,2);assert.deepEqual(f.stored(),paired);assert.equal(f.resetCount(),0);
}));
test('malformed successful gateway response does not acknowledge queued changes',()=>fixture(async f=>{
  f.handle(()=>({status:200,ok:true,text:async()=>'<html>'}));await f.make().sync(()=>{});
  assert.equal(f.calls.length,1);assert.deepEqual(f.stored(),paired);assert.equal(f.state().issue,'REQUEST FAILED');
}));
test('gateway cooldown shared across instances and F5/F6, Auth remains independent',()=>fixture(async f=>{
  f.handle(()=>error(429,'TRY AGAIN LATER'));const s=f.make();await s.sync(()=>{});
  const reload=f.make();await assert.rejects(reload.performance('read',{tail:'NDEMO'}),/TRY AGAIN LATER/);
  assert.equal(f.calls.length,1);
  f.handle(()=>ok({}));await reload.sendCode('fixture@example.invalid');
  assert.equal(f.calls[1].url,api+'/auth/v1/otp');assert.equal(f.calls[1].opts.headers.apikey,'fixture');
  assert.deepEqual(f.stored(),paired);
}));
test('legacy account table and Auth stay on original API, verified token only for gateway linking',()=>fixture(async f=>{
  f.handle(c=>c.url===gateway+'/rpc/logbook'?ok({book:'new-book',generation:0,performanceGeneration:0}):ok(c.opts.method==='POST'?null:[]));
  const s=f.make();await s.sync(()=>{});await s.startBook();
  assert.equal(f.calls[0].url,api+'/rest/v1/starship_logbook_changes?on_conflict=owner_id,change_id');
  assert.ok(f.calls[1].url.startsWith(api+'/rest/v1/starship_logbook_changes?select='));
  assert.equal(f.calls[2].url,gateway+'/rpc/logbook');assert.equal(f.calls[2].opts.headers.Authorization,'Bearer fixture-token');
  assert.equal(f.calls[2].body.p.legacy,true);assert.equal(f.calls[2].opts.headers.apikey,undefined);
},{initial:{owner:'fixture-owner',session:{access:'fixture-token',expires:4102444800000},deviceKey:paired.deviceKey,cursor:0,pending:changes.slice(0,1),known:[],generation:0,performanceGeneration:0}}));
for(const origin of ['https://gateway.synthetic.invalid/path','https://x@gateway.synthetic.invalid','http://gateway.synthetic.invalid',null,'https://gateway.synthetic.invalid?x=1']) test('invalid configured origin fails closed: '+String(origin),()=>fixture(async f=>{
  await assert.rejects(f.make().performance('read',{tail:'NDEMO'}),/REQUEST FAILED/);
  assert.equal(f.calls.length,0);assert.deepEqual(f.stored(),paired);
},{origin}));
test('literal HTTP loopback permitted for disposable integration',()=>fixture(async f=>{
  await f.make().performance('read',{tail:'NDEMO'});assert.equal(f.calls[0].url,'http://127.0.0.1:9000/rpc/performance');
},{origin:'http://127.0.0.1:9000'}));
