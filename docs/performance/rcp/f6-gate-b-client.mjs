// Gate B: actual Node fetch through the repository's client, disposable CI only.
// Simulated localStorage/navigator, not browser or service worker acceptance.
import { createLogbookSync } from '../../../data-card/logbook-sync.js';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import path from 'node:path';
import process from 'node:process';

async function run(){
  assert.equal(process.env.GITHUB_ACTIONS,'true');
  assert.equal(process.env.GITHUB_REF,'refs/heads/research/rcp-prototype');
  assert.equal(process.cwd(),path.join(process.env.RUNNER_TEMP,'starship-rpc-gateway'));
  assert.ok(!['SUPABASE_ACCESS_TOKEN','SUPABASE_DB_PASSWORD','SUPABASE_PROJECT_ID'].some(k=>process.env[k]));
  const {CLIENT_API:api,CLIENT_ANON:key,CLIENT_GATEWAY:gateway}=process.env;
  for(const origin of [api,...(gateway?[gateway]:[])]){
    const u=new URL(origin);
    assert.ok(u.protocol==='http:'&&['127.0.0.1','localhost'].includes(u.hostname)&&u.origin===origin);
  }
  assert.ok(key);
  if(!globalThis.crypto) Object.defineProperty(globalThis,'crypto',{value:webcrypto});
  const config={url:api,key,...(gateway?{deviceRpcGatewayOrigin:gateway}:{})};
  const storageKey='starship.efb.logbook.sync.v1', nativeFetch=globalThis.fetch;
  let active, online=true, calls=[];
  Object.defineProperty(globalThis,'navigator',{configurable:true,value:{get onLine(){return online;}}});
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem:k=>active.get(k)??null,setItem:(k,v)=>active.set(k,String(v))
  }});
  globalThis.fetch=async(url,opts)=>{
    const u=new URL(url);
    assert.equal(u.origin,gateway||api);
    const allowed=gateway?['/rpc/logbook','/rpc/performance']:['/rest/v1/rpc/starship_logbook_device','/rest/v1/rpc/starship_aircraft_performance'];
    assert.ok(allowed.includes(u.pathname));
    calls.push({path:u.pathname,action:JSON.parse(opts.body).p.action});
    return nativeFetch(url,opts);
  };
  function device(){
    const store=new Map(), merged=new Map();
    const d={store,merged,issue:'',clears:0,perfClears:0};
    d.use=()=>{active=store;return d.sync;};
    d.reload=()=>{active=store;d.sync=createLogbookSync(config,s=>{d.issue=s.issue;},()=>{d.clears++;merged.clear();},()=>d.perfClears++);return d.sync;};
    d.saved=()=>JSON.parse(store.get(storageKey));
    d.merge=rows=>{for(const row of rows)merged.set(row.key,row);};
    d.reload();
    return d;
  }
  const a=device(), b=device();
  await a.use().startBook();
  const book=a.saved().book,recovery=a.saved().setupRecovery;
  assert.ok(book&&recovery);
  await b.use().recoverBook(recovery);
  assert.equal(b.saved().book,book);
  assert.notEqual(a.saved().deviceKey,b.saved().deviceKey);
  // report_key is UUID in both RPC implementations; payload.key must match.
  const reports=(prefix,n)=>Array.from({length:n},(_,i)=>({
    key:'00000000-0000-4000-8000-'+String((prefix==='history'?1000:2000)+i).padStart(12,'0'),
    synthetic:true
  }));
  a.use().enqueue(reports('history',101));
  await a.use().sync(a.merge);
  assert.equal(a.issue,'','initial history sync');
  assert.equal(a.saved().pending.length,0,'initial pending count');
  assert.equal(a.merged.size,101,'initial merged count');
  b.use().enqueue(reports('offline',26));
  const queued=b.saved().pending.map(x=>x.change_id),deviceKey=b.saved().deviceKey;
  let n=calls.length;online=false;
  await b.reload().sync(b.merge);
  assert.equal(calls.length,n);assert.deepEqual(b.saved().pending.map(x=>x.change_id),queued);
  online=true;n=calls.length;
  await b.use().sync(b.merge);
  assert.equal(b.issue,'');assert.equal(b.saved().pending.length,0);assert.equal(b.merged.size,127);
  assert.equal(calls.length-n,2); // 25+1 writes; 100+27 history rows
  assert.equal(b.saved().deviceKey,deviceKey);assert.equal(b.saved().book,book);
  await a.use().sync(a.merge);
  assert.equal(a.issue,'');assert.equal(a.merged.size,127);
  assert.deepEqual([...a.merged.keys()].sort(),[...b.merged.keys()].sort());
  const args={tail:'NDEMO',flight:'987/KAAA/KBBB/NDEMO'};
  const first=await a.use().performance('phase-set',{...args,stage:'off',point:{utc:'23:30',fuel:2500,event:false}});
  const changed=await b.use().performance('phase-correct',{...args,stage:'off',point:{utc:'23:31',fuel:2490},expected:first.points.off});
  assert.equal(changed.points.off.utc,'23:31');assert.equal(changed.points.off.fuel,2490);
  const read=await a.use().performance('phase-read',args);
  assert.deepEqual(read.points,changed.points);
  const old=a.use().resetContext();
  await a.use().masterControl('master-reset',old);
  assert.equal(a.clears,1);assert.equal(a.saved().book,book);
  n=calls.length;
  await assert.rejects(a.use().masterControl('master-reset-all',old),/RESET CONFIRMATION STALE/);
  assert.equal(calls.length,n);
  const retained=await a.use().performance('phase-read',args);
  assert.deepEqual(retained.points,changed.points);
  await b.use().sync(b.merge);
  assert.equal(b.issue,'');assert.equal(b.saved().generation,1);assert.equal(b.merged.size,0);
  await a.use().masterControl('master-reset-all',a.use().resetContext());
  assert.equal(a.saved().performanceGeneration,1);assert.equal(a.perfClears,1);
  const empty=await a.use().performance('phase-read',args);
  assert.deepEqual(empty.points,{});
  await b.use().sync(b.merge);
  assert.equal(b.saved().performanceGeneration,1);assert.equal(b.saved().generation,2);
  assert.equal(b.saved().deviceKey,deviceKey);assert.equal(b.saved().book,book);
  // Compare only deterministic semantic output; never emit keys, identifiers or payloads.
  console.log(JSON.stringify({history:101,merged:127,batches:2,correction:read.points.off,
    resetGeneration:a.saved().generation,performanceGeneration:a.saved().performanceGeneration,peerGeneration:b.saved().generation,
    peerPerformanceGeneration:b.saved().performanceGeneration,cleared:true}));
}
try {await run();} catch(e){
  // Fixed diagnostic location only; AssertionError actual/expected may hold credentials.
  console.error('GATE B CLIENT FAILURE '+(e?.stack?.split('\n').find(x=>x.includes('f6-gate-b-client.mjs'))?.trim()??'unknown'));
  process.exitCode=1;
}
