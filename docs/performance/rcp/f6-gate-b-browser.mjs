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
const diagnostic=process.env.GATE_B_NETWORK_MODE??'baseline';
assert.ok(['baseline','emulated','origin-down','emulated-confirmed','origin-down-confirmed'].includes(diagnostic));
const confirmed=diagnostic.endsWith('-confirmed');
const originDown=diagnostic.startsWith('origin-down');
const traced=diagnostic!=='baseline';
const home='http://127.0.0.1:'+ (traced?8768:8765) +'/data-card/';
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
let shellServer;
const root=path.resolve('_site');
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.wav':'audio/wav','.woff2':'font/woff2','.webmanifest':'application/manifest+json','.ico':'image/x-icon'};
async function serveShell(req,res){
  try {
    const url=new URL(req.url,home);
    let file=path.resolve(root,'.'+decodeURIComponent(url.pathname));
    if(!file.startsWith(root+path.sep))throw Error('outside fixture');
    if(url.pathname.endsWith('/'))file=path.join(file,'index.html');
    const body=await readFile(file);
    res.writeHead(200,{'content-type':mime[path.extname(file)]??'application/octet-stream','cache-control':'no-store'});
    res.end(body);
  } catch {res.writeHead(404);res.end();}
}
async function startShell(){
  shellServer=createServer(serveShell);
  await new Promise((resolve,reject)=>{shellServer.once('error',reject);shellServer.listen(8768,'127.0.0.1',resolve);});
}
async function stopShell(){
  if(!shellServer?.listening)return;
  shellServer.closeAllConnections();
  await new Promise(resolve=>shellServer.close(resolve));
}
function instrument(source){
  // Memory-only ring, no I/O or await on the request path. Query after the trial.
  const trace=`
const fixtureTrace=[];
const fixtureBoot=Date.now()+'-'+Math.random().toString(36).slice(2);
function fixtureNote(event,fields={}){
  fixtureTrace.push({event,version,at:Date.now(),...fields});
  if(fixtureTrace.length>128)fixtureTrace.shift();
}
fixtureNote('boot');
self.addEventListener('message',e=>{
  if(e.data==='GATE_B_TRACE'&&e.ports[0])e.ports[0].postMessage({version,boot:fixtureBoot,events:fixtureTrace});
});
`;
  let result=source;
  function sub(a,b){if(result.split(a).length!==2)throw Error('worker diagnostic source changed: '+a);result=result.replace(a,()=>b);}
  sub("self.addEventListener('install', event => {",trace+"\\nself.addEventListener('install', event => {\\n  fixtureNote('install');".replaceAll('\\n','\n'));
  sub("    await self.clients.claim();","    await self.clients.claim();\n    fixtureNote('claim-complete');");
  sub("  const url = new URL(request.url);","  const url = new URL(request.url);\n  fixtureNote('dispatch',{path:url.pathname+url.search,mode:request.mode,destination:request.destination,client:event.clientId,resulting:event.resultingClientId});");
  sub("        if (latest.ok) return latest;","        if (latest.ok) {fixtureNote('navigation-network',{status:latest.status});return latest;}");
  sub("      return await cache.match(home) ?? Response.error();","      const hit=await cache.match(home);fixtureNote('navigation-cache',{hit:!!hit,status:hit?.status??null});return hit??Response.error();");
  sub("  if (!shell.includes(path)) return;","  if (!shell.includes(path)) {fixtureNote('not-in-shell',{path});return;}");
  sub("    return await cache.match(request) ?? fetch(request);","    const hit=await cache.match(request);fixtureNote('module-cache',{path,hit:!!hit,status:hit?.status??null});return hit??fetch(request);");
  return result;
}
async function traceFrom(page){
  return page.evaluate(()=>new Promise(resolve=>{
    const controller=navigator.serviceWorker.controller;
    if(!controller){resolve({error:'no controller'});return;}
    const channel=new MessageChannel();
    const timer=setTimeout(()=>{channel.port1.close();resolve({error:'trace unavailable'});},1500);
    channel.port1.onmessage=e=>{clearTimeout(timer);channel.port1.close();resolve(e.data);};
    controller.postMessage('GATE_B_TRACE',[channel.port2]);
  }));
}
// This barrier is diagnostic only. It verifies the actual controller version,
// not the presence of a cache, a shared script URL or an activation state.
async function controllerVersion(page){
  return page.evaluate(()=>new Promise(resolve=>{
    const sw=navigator.serviceWorker.controller;
    if(!sw){resolve(null);return;}
    const channel=new MessageChannel();
    const timer=setTimeout(()=>{channel.port1.close();resolve(null);},500);
    channel.port1.onmessage=e=>{
      clearTimeout(timer);channel.port1.close();
      resolve(navigator.serviceWorker.controller===sw&&sw.state==='activated'?e.data.version??null:null);
    };
    sw.postMessage('GATE_B_TRACE',[channel.port2]);
  }));
}
async function waitForConfirmedController(page,version){
  const deadline=Date.now()+10000,observed=[];
  while(Date.now()<deadline){
    const actual=await controllerVersion(page);
    if(observed.at(-1)!==actual||!observed.length)observed.push(actual);
    if(actual===version){console.log('GATE B CONTROLLER VERSION BARRIER',JSON.stringify({expected:version,observed}));return;}
    await new Promise(resolve=>setTimeout(resolve,50));
  }
  throw Error('controller version not confirmed '+JSON.stringify({expected:version,observed}));
}
const pass=label=>{count++;console.log('GATE B BROWSER PASS',label);};
try{
  await replace(path.join(card,'index.html'),fixtureHtml(v1));
  if(traced){await replace(worker,instrument(originalWorker));await startShell();}
  console.log('GATE B NETWORK MODE',diagnostic);
  browser=await chromium.launch({headless:true});
  context=await browser.newContext();
  let mode='ok', calls=[], unexpected=[];
  // Passive diagnostics, only on origin-down trials. No request header/body changes.
  const httpTrace=[], browserTrace=[], socketIds=new WeakMap(), socketRequests=new WeakMap();
  let socketSequence=0, browserSequence=0;
  const requestIds=new WeakMap();
  const note=(trace,event)=>{trace.push({at:Date.now(),...event});if(trace.length>128)trace.shift();};
  const transportFailures=[];
  let gatewayServer;
  // Real loopback mock HTTP endpoints, no CDP request interception at any point.
  // A separate direct endpoint records unexpected fallbacks without public traffic.
  function listen(port,handler){
    return new Promise((resolve,reject)=>{
      const server=createServer(handler);
      server.once('error',reject);
      server.listen(port,'127.0.0.1',()=>{servers.push(server);resolve(server);});
    });
  }
  await listen(8767,(req,res)=>{
    unexpected.push('direct:'+req.method);
    res.writeHead(503);res.end();
  });
  async function handleGateway(req,res){
    const u=new URL(req.url,gateway);
    const cors={'access-control-allow-origin':origin,'access-control-allow-methods':'POST, OPTIONS',
      'access-control-allow-headers':'content-type,authorization','access-control-expose-headers':'Retry-After','cache-control':'no-store'};
    const socket=req.socket;
    let connection, requestOnConnection;
    if(originDown){
      if(!socketIds.has(socket))socketIds.set(socket,++socketSequence);
      connection=socketIds.get(socket);
      requestOnConnection=(socketRequests.get(socket)??0)+1;
      socketRequests.set(socket,requestOnConnection);
      note(httpTrace,{event:'headers',connection,requestOnConnection,mode,method:req.method,path:u.pathname});
    }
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
      if(originDown)note(httpTrace,{event:'post-received',connection,requestOnConnection,mode,action:p.action,ids:p.changes?.map(c=>c.change_id)??[]});
      if(mode==='disconnected'){
        if(originDown)note(httpTrace,{event:'destroy-before-response',connection,requestOnConnection});
        req.socket.destroy();return;
      }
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
  }
  async function startGateway(){gatewayServer=await listen(8766,handleGateway);}
  async function stopGateway(){
    gatewayServer.closeAllConnections();
    await new Promise(resolve=>gatewayServer.close(resolve));
    servers.splice(servers.indexOf(gatewayServer),1);
  }
  await startGateway();
  const a=await context.newPage(),b=await context.newPage();
  const pageErrors=[],shellEvents=[];
  if(traced)await context.addInitScript(()=>{
    window.fixtureControllerEvents=[];
    navigator.serviceWorker?.addEventListener('controllerchange',()=>window.fixtureControllerEvents.push({at:Date.now(),state:navigator.serviceWorker.controller?.state??null}));
  });
  for(const page of [a,b]){
    if(originDown){
      const tab=page===a?'a':'b';
      const relevant=req=>new URL(req.url()).origin===gateway;
      page.on('request',req=>{
        if(!relevant(req))return;
        const id=++browserSequence;requestIds.set(req,id);
        note(browserTrace,{event:'request',tab,id,method:req.method(),path:new URL(req.url()).pathname});
      });
      page.on('requestfailed',req=>{
        if(relevant(req))note(browserTrace,{event:'failed',tab,id:requestIds.get(req),method:req.method(),error:req.failure()?.errorText});
      });
      page.on('response',res=>{
        const req=res.request();
        if(relevant(req))note(browserTrace,{event:'response',tab,id:requestIds.get(req),method:req.method(),status:res.status()});
      });
    }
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
  if(confirmed){
    await Promise.all([a,b].map(page=>waitForConfirmedController(page,v2)));
    assert.equal(await b.evaluate(()=>window.fixtureVersion),v1);
    // No preflight fetch of the new module and no reload before the outage.
  }
  if(originDown){
    await stopShell();
    // Verify the actual listening socket is unavailable independently of Chromium.
    await assert.rejects(fetch(home,{signal:AbortSignal.timeout(1500)}));
    mode='disconnected';
    assert.equal(await a.evaluate(()=>navigator.onLine),true);
  }else{
    await context.setOffline(true);
    await Promise.all([a,b].map(page=>page.waitForFunction(()=>!navigator.onLine)));
  }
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
    if(traced){
      console.error('GATE B WORKER TRACE BEFORE PROBE',JSON.stringify(await traceFrom(a)));
      console.error('GATE B CONTROLLER EVENTS',JSON.stringify(await a.evaluate(()=>window.fixtureControllerEvents)));
    }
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
    if(traced)console.error('GATE B WORKER TRACE AFTER PROBE',JSON.stringify(await traceFrom(a)));
    throw e;
  }
  if(traced){
    const trace=await traceFrom(a);
    console.log('GATE B WORKER TRACE SUCCESS',JSON.stringify(trace));
    if(confirmed)assert.equal(trace.version,v2);
  }
  await client(a);
  const n=calls.length;
  async function observedSync(label){
    const h=httpTrace.length, b0=browserTrace.length, before=calls.length;
    // Count the application fetch invocations for this single explicit sync.
    // Forward unchanged arguments and restore the exact original fetch.
    const result=await a.evaluate(async()=>{
      const original=window.fetch;
      let fetches=0;
      window.fetch=function(...args){fetches++;return Reflect.apply(original,this,args);};
      try{await window.syncClient.sync(()=>{});return {fetches,issuePresent:!!window.lastIssue};}
      finally{window.fetch=original;}
    });
    console.log('GATE B HTTP DIAGNOSTIC',JSON.stringify({label,...result,posts:calls.length-before,http:httpTrace.slice(h),browser:browserTrace.slice(b0)}));
    assert.equal(result.fetches,1);
    return result;
  }
  if(originDown)await observedSync('response-lost');
  else await a.evaluate(()=>window.syncClient.sync(()=>{}));
  if(originDown){
    // Keep the original exact-count assertion mandatory, but collect the
    // remaining safety evidence before failing this trial.
    try{assert.equal(calls.length,n+1);}
    catch(error){transportFailures.push(error);console.error('GATE B ORIGINAL POST COUNT FAILURE',error.message);}
    assert.deepEqual(calls.at(-1).ids,pending);
    assert.notEqual(await a.evaluate(()=>window.lastIssue),'');
  }else assert.equal(calls.length,n);
  assert.deepEqual((await saved(a)).pending.map(x=>x.change_id),pending);
  assert.equal((await saved(a)).deviceKey,initial.deviceKey);
  assert.equal((await saved(a)).performanceGeneration,3);
  if(originDown){
    assert.ok(calls.length>n);
    for(const call of calls.slice(n)){
      assert.equal(call.action,'sync');
      assert.deepEqual(call.ids,pending);
    }
    const state=await saved(a);
    assert.equal(state.book,initial.book);assert.equal(state.cursor,initial.cursor);
    assert.equal(state.generation,initial.generation);
    assert.deepEqual(unexpected,[]);
    console.log('GATE B LOST RESPONSE STATE RETAINED');
  }
  if(!transportFailures.length)pass('offline reload into updated shell retains device and pending data');
  else console.log('GATE B RELOAD STATE RETAINED BUT POST COUNT FAILED');
  if(originDown)await startShell();
  else await context.setOffline(false);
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
  if(originDown){
    // Separate controls after the original reconnect: keep the same real
    // client and queue, but distinguish HTTP 503 from no listener at all.
    await a.evaluate(()=>window.syncClient.enqueue([{key:'transport-control'}]));
    const expected=(await saved(a)).pending.map(x=>x.change_id);
    const retained=async()=>{
      const state=await saved(a);
      assert.deepEqual(state.pending.map(x=>x.change_id),expected);
      for(const field of ['book','deviceKey','cursor','generation','performanceGeneration'])
        assert.equal(state[field],initial[field]);
      assert.notEqual(await a.evaluate(()=>window.lastIssue),'');
      assert.deepEqual(unexpected,[]);
    };
    mode='unavailable';
    let before=calls.length;
    await observedSync('explicit-503');
    assert.equal(calls.length,before+1);
    assert.deepEqual(calls.at(-1).ids,expected);
    await retained();
    await stopGateway();
    await assert.rejects(fetch(gateway+'/rpc/logbook',{signal:AbortSignal.timeout(1500)}));
    before=calls.length;
    await observedSync('no-listener');
    assert.equal(calls.length,before);
    await retained();
    mode='ok';await startGateway();
    before=calls.length;
    await observedSync('explicit-control-reconnect');
    assert.equal(calls.length,before+1);
    assert.deepEqual(calls.at(-1).ids,expected);
    assert.equal((await saved(a)).pending.length,0);
    assert.equal(await a.evaluate(()=>window.lastIssue),'');
    console.log('GATE B HTTP CONTROLS COMPLETE');
  }
  // A separate unlinked synthetic state; only exercise actual waiting expiry path.
  await a.evaluate(({k})=>localStorage.setItem(k,JSON.stringify({deviceKey:'b'.repeat(64),cursor:0,pending:[],known:[],generation:0,performanceGeneration:0,waiting:{challenge:'fixture',expires:new Date(Date.now()-1000).toISOString()}})),{k:storageKey});
  await client(a);mode='unlinked';
  assert.match(await errorOf(a,'status'),/PAIRING EXPIRED/);
  assert.equal((await saved(a)).waiting,undefined);
  assert.equal((await saved(a)).deviceKey,'b'.repeat(64));
  pass('expired pairing clears waiting state without changing device credential');
  assert.deepEqual(unexpected,[]);
  assert.deepEqual(pageErrors,[]);
  if(transportFailures.length)throw new AggregateError(transportFailures,'Original mandatory transport assertions failed');
  console.log('GATE B BROWSER COMPLETE',count,'groups');
}finally{
  await context?.close();await browser?.close();
  for(const server of servers){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
  await stopShell();
  for(const [file,source] of backups)await writeFile(file,source);
}
