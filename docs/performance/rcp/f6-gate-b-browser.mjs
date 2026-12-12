// Gate B browser-only fixture. Real Chromium/storage/service worker, mocked HTTP
// gateway; no production access. Mutates only the ephemeral Pages staging directory.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { readFile, writeFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import {createServer} from 'node:http';

assert.equal(process.env.GITHUB_ACTIONS,'true');
assert.equal(process.env.GITHUB_REF,'refs/heads/research/rcp-prototype');
const card=path.resolve('_site/data-card'), worker=path.join(card,'service-worker.js');
const originalWorker=await readFile(worker,'utf8');
const v1=originalWorker.match(/const version = "([0-9a-f]{12})";/)?.[1];
assert.ok(v1);
const v2=v1==='000000000000'?'111111111111':'000000000000';
const home='http://127.0.0.1:8765/data-card/';
const origin=new URL(home).origin;
const gateway='http://127.0.0.1:8766';
const direct='http://127.0.0.1:8767';
const storageKey='starship.efb.logbook.sync.v1';
const cooldownKey='starship.efb.rate-limit.v1.'+direct+'.data';
const initial={book:'synthetic-book',deviceKey:'a'.repeat(64),generation:2,performanceGeneration:3,cursor:7,pending:[],known:[]};
const config={url:direct,key:'synthetic-anon',deviceRpcGatewayOrigin:gateway};
const backups=new Map();
async function replace(file,source){
  if(!backups.has(file))backups.set(file,await readFile(file,'utf8'));
  await writeFile(file,source);
}
async function scripts(dir){
  const result=[];
  for(const entry of await readdir(dir,{withFileTypes:true})){
    const file=path.join(dir,entry.name);
    if(entry.isDirectory())result.push(...await scripts(file));
    else if(entry.name.endsWith('.js'))result.push(file);
  }
  return result;
}
const fixtureHtml=version=>'<html><meta charset="utf-8"><script type="module">import {createLogbookSync} from "./logbook-sync.js?v='+version+'"; window.fixtureVersion="'+version+'"; window.makeSync=createLogbookSync; navigator.serviceWorker.register("./service-worker.js");</script><body>Disposable browser fixture</body></html>';
let browser,context,count=0;
const servers=[];
const pass=label=>{count++;console.log('GATE B BROWSER PASS',label);};
try{
  await replace(path.join(card,'index.html'),fixtureHtml(v1));
  browser=await chromium.launch({headless:true});
  context=await browser.newContext();
  let mode='ok', calls=[], unexpected=[];
  // Real loopback mock HTTP endpoints, no CDP request interception at any point.
  // A separate direct endpoint records unexpected fallbacks without public traffic.
  function listen(port,handler){
    return new Promise((resolve,reject)=>{
      const server=createServer(handler);
      server.once('error',reject);
      server.listen(port,'127.0.0.1',()=>{servers.push(server);resolve();});
    });
  }
  await listen(8767,(req,res)=>{
    unexpected.push('direct:'+req.method);
    res.writeHead(503);res.end();
  });
  await listen(8766,async(req,res)=>{
    const u=new URL(req.url,gateway);
    const cors={'access-control-allow-origin':origin,'access-control-allow-methods':'POST, OPTIONS',
      'access-control-allow-headers':'content-type,authorization','access-control-expose-headers':'Retry-After','cache-control':'no-store'};
    try{
      if(!['/rpc/logbook','/rpc/performance'].includes(u.pathname)){
        unexpected.push('gateway-route');res.writeHead(404,cors);res.end();return;
      }
      if(req.method==='OPTIONS'){res.writeHead(204,cors);res.end();return;}
      assert.equal(req.method,'POST');
      assert.equal(req.headers.apikey,undefined);
      const chunks=[];let size=0;
      for await(const chunk of req){
        size+=chunk.length;if(size>65536)throw Error('fixture request too large');
        chunks.push(chunk);
      }
      const p=JSON.parse(Buffer.concat(chunks)).p;
      calls.push({path:u.pathname,action:p.action,ids:p.changes?.map(c=>c.change_id)});
      let status=200,body={book:initial.book,rows:[],generation:2,performanceGeneration:3};
      if(mode==='throttle'){status=429;body={message:'TRY AGAIN LATER'};}
      if(mode==='unavailable'){status=503;body={message:'DEVICE REVOKED'};}
      if(mode==='unlinked'){status=400;body={message:'DEVICE NOT LINKED'};}
      res.writeHead(status,{...cors,'content-type':'application/json',...(status===429?{'retry-after':'2'}:{})});
      res.end(JSON.stringify(body));
    }catch{
      unexpected.push('gateway-fixture-request');
      if(!res.headersSent)res.writeHead(500,cors);
      res.end();
    }
  });
  const a=await context.newPage(),b=await context.newPage();
  const pageErrors=[],shellEvents=[];
  for(const page of [a,b]){
    page.on('pageerror',e=>pageErrors.push(e.name));
    page.on('requestfailed',req=>{
      const u=new URL(req.url());
      if(u.origin===origin&&u.pathname.startsWith('/data-card/'))
        shellEvents.push({event:'failed',path:u.pathname+u.search,error:req.failure()?.errorText});
    });
    page.on('response',res=>{
      const u=new URL(res.url());
      if(u.origin===origin&&/\/(?:logbook-sync\.js|index\.html)?$/.test(u.pathname))
        shellEvents.push({event:'response',path:u.pathname+u.search,status:res.status(),worker:res.fromServiceWorker()});
    });
  }
  async function ready(page,version){
    await page.goto(home);
    await page.waitForFunction(v=>window.fixtureVersion===v,version);
    await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
  }
  async function client(page){
    await page.evaluate(cfg=>{
      window.lastIssue='';window.clears=0;
      window.syncClient=window.makeSync(cfg,s=>window.lastIssue=s.issue,()=>window.clears++,()=>window.clears++);
    },config);
  }
  const saved=page=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)),storageKey);
  const errorOf=(page,op)=>page.evaluate(async op=>{
    try{await (op==='read'?window.syncClient.performance('read',{tail:'NDEMO'}):window.syncClient.refreshPairing());return '';}
    catch(e){return e.message;}
  },op);
  await ready(a,v1);
  await a.evaluate(({k,value})=>localStorage.setItem(k,JSON.stringify(value)),{k:storageKey,value:initial});
  await ready(b,v1);
  await client(a);await client(b);
  await a.evaluate(()=>window.syncClient.enqueue([{key:'queued-before-update'}]));
  const pending=(await saved(a)).pending.map(x=>x.change_id);
  mode='throttle';
  await a.evaluate(()=>window.syncClient.sync(()=>{}));
  assert.equal(await a.evaluate(()=>window.lastIssue),'TRY AGAIN LATER');
  assert.ok(Number(await b.evaluate(k=>localStorage.getItem(k),cooldownKey))>Date.now());
  const before=calls.length;
  assert.equal(await errorOf(b,'read'),'TRY AGAIN LATER');
  assert.equal(calls.length,before);
  assert.deepEqual((await saved(b)).pending.map(x=>x.change_id),pending);
  pass('real two-tab shared cooldown and pending identifiers');
  await a.waitForFunction(k=>Date.now()>=Number(localStorage.getItem(k)),cooldownKey);
  mode='unavailable';
  assert.equal(await errorOf(b,'status'),'REQUEST FAILED');
  assert.equal((await saved(b)).book,initial.book);
  assert.equal(await b.evaluate(()=>window.clears),0);
  assert.deepEqual((await saved(b)).pending.map(x=>x.change_id),pending);
  pass('infrastructure 503 does not unlink or fall back');
  // Re-stage the shell using the same version substitutions as Pages.
  for(const file of await scripts(card)){
    const source=await readFile(file,'utf8');
    const updated=source.replaceAll('?v='+v1,'?v='+v2);
    if(updated!==source)await replace(file,updated);
  }
  await replace(worker,(await readFile(worker,'utf8')).replace('const version = "'+v1+'";','const version = "'+v2+'";'));
  await replace(path.join(card,'index.html'),fixtureHtml(v2));
  await a.evaluate(async()=>{const reg=await navigator.serviceWorker.getRegistration();await reg.update();});
  await a.waitForFunction(async v=>{
    const keys=(await caches.keys()).filter(k=>k.startsWith('starship-efb-shell-'));
    return keys.length===1&&keys[0]==='starship-efb-shell-'+v;
  },v2);
  assert.equal(await b.evaluate(()=>window.fixtureVersion),v1); // existing tab still runs old code
  assert.equal(await errorOf(b,'status'),'REQUEST FAILED');
  assert.deepEqual((await saved(b)).pending.map(x=>x.change_id),pending);
  pass('worker activation removes old cache but does not imply loaded tab convergence');
  // Cache deletion is not by itself proof that activation/claim finished.
  await a.waitForFunction(async v=>{
    const reg=await navigator.serviceWorker.getRegistration();
    if(!reg?.active||reg.active.state!=='activated'||navigator.serviceWorker.controller!==reg.active)return false;
    const cache=await caches.open('starship-efb-shell-'+v);
    const html=await cache.match(new URL('index.html',location.href));
    const module=await cache.match(new URL('logbook-sync.js?v='+v,location.href));
    return !!module&&!!html&&(await html.text()).includes('window.fixtureVersion="'+v+'"');
  },v2);
  await context.setOffline(true);
  await Promise.all([a,b].map(page=>page.waitForFunction(()=>!navigator.onLine)));
  await a.reload();
  try{
    await a.waitForFunction(v=>window.fixtureVersion===v,v2,{timeout:10000});
  }catch(e){
    // Bounded diagnostics: no application records, credentials or request bodies.
    console.error('OFFLINE SHELL DIAGNOSTIC',await a.evaluate(()=>({
      version:window.fixtureVersion??null,documentReady:document.readyState,
      controller:navigator.serviceWorker.controller?.state??null,
      online:navigator.onLine,
      // This document is the synthetic fixture, not the real EFB.
      modules:[...document.scripts].map(s=>({type:s.type,importVersion:s.textContent.match(/logbook-sync\.js\?v=([0-9a-f]{12})/)?.[1]??null}))
    })));
    console.error('OFFLINE SHELL NETWORK',JSON.stringify(shellEvents.slice(-16)));
    console.error('OFFLINE SHELL PAGE ERRORS',JSON.stringify(pageErrors));
    // Probe only after a failed reload, so the probe cannot prime the test.
    console.error('OFFLINE SHELL PROBE',await a.evaluate(async v=>{
      const url=new URL('logbook-sync.js?v='+v,location.href);
      const cache=await caches.open('starship-efb-shell-'+v);
      const stored=await cache.match(url);
      let fetched=false, status=null, error=null;
      try { const response=await fetch(url); fetched=response.ok; status=response.status; }
      catch(e){error=e.name;}
      return {cached:!!stored,cachedStatus:stored?.status??null,fetched,status,error};
    },v2));
    throw e;
  }
  await client(a);
  const n=calls.length;
  await a.evaluate(()=>window.syncClient.sync(()=>{}));
  assert.equal(calls.length,n);
  assert.deepEqual((await saved(a)).pending.map(x=>x.change_id),pending);
  assert.equal((await saved(a)).deviceKey,initial.deviceKey);
  assert.equal((await saved(a)).performanceGeneration,3);
  pass('offline reload into updated shell retains device and pending data');
  await context.setOffline(false);
  await a.waitForFunction(()=>navigator.onLine);
  mode='ok';
  await a.evaluate(()=>window.syncClient.sync(()=>{}));
  assert.equal((await saved(a)).pending.length,0);
  assert.deepEqual(calls.at(-1).ids,pending);
  assert.equal(await a.evaluate(()=>window.lastIssue),'');
  await ready(b,v2);await client(b);
  assert.equal((await saved(b)).book,initial.book);
  assert.equal((await saved(b)).cursor,7);
  assert.equal((await saved(b)).pending.length,0);
  pass('explicit reconnect sync uses original IDs and second tab reload sees acknowledgement');
  // A separate unlinked synthetic state; only exercise actual waiting expiry path.
  await a.evaluate(({k})=>localStorage.setItem(k,JSON.stringify({deviceKey:'b'.repeat(64),cursor:0,pending:[],known:[],generation:0,performanceGeneration:0,waiting:{challenge:'fixture',expires:new Date(Date.now()-1000).toISOString()}})),{k:storageKey});
  await client(a);mode='unlinked';
  assert.match(await errorOf(a,'status'),/PAIRING EXPIRED/);
  assert.equal((await saved(a)).waiting,undefined);
  assert.equal((await saved(a)).deviceKey,'b'.repeat(64));
  pass('expired pairing clears waiting state without changing device credential');
  assert.deepEqual(unexpected,[]);
  assert.deepEqual(pageErrors,[]);
  console.log('GATE B BROWSER COMPLETE',count,'groups');
}finally{
  await context?.close();await browser?.close();
  for(const server of servers){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
  for(const [file,source] of backups)await writeFile(file,source);
}
