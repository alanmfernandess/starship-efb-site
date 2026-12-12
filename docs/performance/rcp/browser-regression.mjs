// Real Chromium, local staged Pages build, synthetic OFP and mocked RPC transport.
// No real account, data, credentials or requests to remote application services.
import assert from 'node:assert/strict';
import {chromium, devices} from 'playwright';
const home='http://127.0.0.1:8765/data-card/';
const origin=new URL(home).origin;
let count=0;
const pass=(name)=>{count++;console.log('PASS',name);};
const browser=await chromium.launch({headless:true});
const plan={primaryLevelFt:26000,levels:[{altitudeFt:26000,average:{torque:80,fuelFlow:780,tas:320,gs:320,isa:-12}}],average:{torque:80,fuelFlow:780,tas:320,gs:320,isa:-12},propellerRpm:1600,cruiseBurnLb:780,arrivalFuelLb:1300,vsPlanLb:300,minimumArrivalFuelLb:1000,enrouteSeconds:5400,suggestedBlockFuelLb:2300,phaseBasis:{}};
const ofp={registration:'NDEMO',zeroFuelWeightLb:11880,generatedAt:123,origin:'KAAA',destination:'KBBB',originIata:'AAA',destinationIata:'BBB',weightLb:14180,runway:'30',originMetar:'KAAA 121200Z 30022G32KT 10SM CLR 15/05 A2992',departureWeather:{oatC:15,pressureAltitudeFt:0},departureRunway:{headingTrue:300,toraFt:9000,slopePct:0},enrouteSeconds:5400,cruise:{off:plan,on:plan}};
let points={}, rows=[], calls=[], factor=1.2, revision=7, book=false;
const uuid='00000000-0000-4000-8000-000000000099';
const state=()=>({factor,revision,rows,flights:[],performanceGeneration:0});
const failures=[];
async function mock(context){
  await context.route(/^https?:\/\/(?!127\.0\.0\.1:8765(?:\/|$))/,async route=>{
    const req=route.request(),url=new URL(req.url());
    // Fulfill or abort all external browser traffic; never continue it.
    if(!url.hostname.endsWith('.supabase.co'))return route.abort('blockedbyclient');
    const cors={'access-control-allow-origin':origin,'access-control-allow-methods':'POST,GET,OPTIONS','access-control-allow-headers':'*'};
    const reply=(data,status=200)=>route.fulfill({status,headers:cors,contentType:'application/json',body:JSON.stringify(data)});
    if(req.method()==='OPTIONS')return route.fulfill({status:204,headers:cors});
    if(url.pathname==='/functions/v1/simbrief-uplink')return reply({ok:true,data:ofp});
    const p=req.postDataJSON()?.p;
    if(!p){failures.push('unexpected path '+url.pathname);return reply({},400);}
    calls.push({path:url.pathname,action:p.action,p});
    if(url.pathname.endsWith('/starship_logbook_device')){
      if(p.action==='create')book=true;
      if(['create','status','sync'].includes(p.action))return reply({book:uuid,generation:0,performanceGeneration:0,rows:[],devices:[]});
    }
    if(url.pathname.endsWith('/starship_aircraft_performance')){
      if(p.action==='read')return reply(state());
      if(p.action==='phase-read')return reply({points,performanceGeneration:0});
      if(p.action==='phase-set'||p.action==='phase-correct'){points={...points,[p.stage]:p.point};return reply({points,performanceGeneration:0});}
      if(p.action==='save'){rows=[{id:p.id,captured_at:'2026-12-12T12:00:00Z',sample:{...p.sample,tocUtc:points.toc.utc}}];return reply(state());}
      if(p.action==='aircraft-list')return reply({tails:['NDEMO'],performanceGeneration:0});
      if(p.action==='aircraft-flights')return reply({flights:[],factor,performanceGeneration:0});
    }
    failures.push('unexpected RPC '+p.action);return reply({message:'REQUEST FAILED'},400);
  });
}
async function ready(page){await page.goto(home);await page.locator('#startup').waitFor({state:'hidden'});await page.locator('.phase-control[data-phase=takeoff]').waitFor({state:'visible'});}
async function until(fn){for(let i=0;i<100;i++){if(await fn())return;await new Promise(r=>setTimeout(r,100));}throw Error('condition timed out');}
const phase=(page,name)=>page.locator('[data-flight-point='+name+']');
const nav=(page,name)=>page.locator('nav [data-perf-page='+name+']');
async function confirmPoint(page,name,utc,fuel){
  const row=phase(page,name);
  await row.locator('[data-phase-utc]').fill(utc);
  await row.locator('[data-phase-fuel]').fill(String(fuel));
  await row.locator('[data-confirm-point]').click();
  await until(()=>row.locator('[data-confirm-point]').textContent().then(t=>t.includes('CONFIRMED')));
}
try{
  const context=await browser.newContext({viewport:{width:1440,height:1000},reducedMotion:'reduce'});
  await mock(context);
  const page=await context.newPage(), errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await ready(page);
  assert.equal(await page.locator('#takeoff-view').isVisible(),true);pass('reduced-motion startup enters F1');
  for(const [key,name] of [['F2','cruise'],['F3','landing'],['F4','mmel'],['F5','logbook'],['F6','performance'],['F1','takeoff']]){
    await page.keyboard.press(key);
    assert.equal(await page.locator('#'+name+'-view').isVisible(),true);
    assert.equal(await page.locator('.phase-control[data-phase='+name+']').getAttribute('aria-pressed'),'true');
    assert.equal(await page.locator('.phase-control[aria-pressed=true]').count(),1);
  }
  pass('hardware F1-F6 keyboard shortcuts and single active panel');
  await page.locator('#pilot-id').fill('12345');
  await page.locator('#uplink').click();
  await until(()=>page.locator('#footer-aircraft').textContent().then(t=>t==='NDEMO'));
  await until(()=>page.locator('#uplink').isEnabled());
  assert.equal(await page.locator('#wind-direction').inputValue(),'300');
  assert.equal(await page.locator('#wind-speed').inputValue(),'22');
  pass('mocked uplink and gust METAR import');
  await page.keyboard.press('F2');
  assert.equal(await page.locator('#cruise-mode-rcp').isDisabled(),true);
  assert.equal(await page.locator('input[name=cruiseMode]:checked').getAttribute('value'),'MNOP');
  assert.equal(await page.locator('#cruise-suggested-mode').textContent(),'—');
  pass('F2 MNOP default and RCP gate');
  await page.keyboard.press('F6');
  assert.equal(await page.locator('#perf-aircraft').textContent(),'NDEMO');
  await until(()=>phase(page,'off').locator('[data-confirm-point]').isEnabled());
  await confirmPoint(page,'off','10:00',2300);
  await confirmPoint(page,'toc','10:25',2050);
  assert.equal(book,true);
  assert.equal(points.toc.fuel,2050);
  pass('F6 first-book creation and OFF/TOC writes');
  await nav(page,'start').click();
  assert.equal(await page.locator('[data-perf-mode=MNOP]').getAttribute('aria-pressed'),'false');
  assert.equal(await page.locator('[data-perf-mode=RCP]').isDisabled(),true);
  assert.equal(await page.locator('#perf-enter-end').isDisabled(),true);
  await page.locator('[data-perf-mode=MNOP]').click();
  for(const [name,value] of Object.entries({start:'10:30',startFuel:'2000',level:'260',isa:'-12',rpm:'1600',torque:'80'}))await page.locator('[name='+name+']').fill(value);
  await page.locator('#perf-enter-end').click();
  await page.locator('[name=end]').fill('11:00');
  await page.locator('[name=endFuel]').fill('1610');
  assert.equal(await page.locator('#perf-enter-review').isDisabled(),true);
  await page.locator('#perf-stable').click();
  await page.locator('#perf-enter-review').click();
  await until(()=>page.locator('#perf-save').isEnabled());
  await page.locator('#perf-save').click();
  await until(()=>page.locator('#perf-message').textContent().then(t=>t.includes('SAMPLE SAVED')));
  const saved=calls.find(x=>x.action==='save').p;
  assert.equal(saved.calibrationProtocol,2);assert.equal(saved.regime,'MNOP');
  assert.equal(saved.sample.regimeEvidence,'MANUAL_STABLE_INTERVAL');
  assert.equal(saved.sample.factor,1.2);assert.equal(saved.sample.factorRevision,7);
  pass('F6 real DOM stable manual regime, review and mocked sample save');
  await nav(page,'history').click();
  await until(()=>page.locator('#perf-master-reset').isEnabled().then(async x=>x&&await page.locator('#perf-master-reset').isVisible()));
  await page.locator('[data-history-mode=RCP]').click();
  assert.equal(await page.locator('#perf-master-reset').isVisible(),false);
  await page.locator('[data-history-mode=MNOP]').click();
  await page.locator('#perf-master-reset').click();
  assert.match(await page.locator('#perf-master-copy').textContent(),/MNOP/);
  assert.match(await page.locator('#perf-master-copy').textContent(),/NDEMO/);
  await page.locator('#perf-master-cancel').click();
  assert.equal(calls.some(x=>x.action==='factor-master-reset'),false);
  pass('history regime filter and scoped reset cancellation');
  await page.keyboard.press('F2');
  assert.equal(await page.locator('#cruise-factor').textContent(),'+1.2%');
  pass('MNOP factor unchanged after RCP history selection');
  await page.screenshot({path:'/tmp/starship-f2.png'});
  await until(()=>page.evaluate(()=>!!navigator.serviceWorker.controller));
  const cache=await page.evaluate(async()=>{const keys=await caches.keys();const name=keys.find(k=>k.startsWith('starship-efb-shell-'));return {name,urls:(await (await caches.open(name)).keys()).map(r=>r.url)};});
  assert.match(cache.name,/starship-efb-shell-[0-9a-f]{12}$/);
  assert.ok(cache.urls.some(u=>u.includes('app.js?v=')));
  assert.ok(cache.urls.some(u=>u.includes('station-bitmap.woff')));
  await context.setOffline(true);
  await page.reload();
  await page.locator('#startup').waitFor({state:'hidden'});
  await page.keyboard.press('F2');
  assert.equal(await page.locator('#cruise-view').isVisible(),true);
  assert.equal(await page.locator('#cruise-mode-rcp').isDisabled(),true);
  pass('versioned service worker cache and offline reload/navigation');
  assert.deepEqual(errors,[]);assert.deepEqual(failures,[]);
  pass('no unhandled browser exceptions or unexpected mocked RPCs');
  await context.close();

  const mobile=await browser.newContext({...devices['iPhone 13'],reducedMotion:'reduce'});
  await mock(mobile);
  const phone=await mobile.newPage();
  await ready(phone);
  await phone.locator('#pilot-id').tap();
  const keyboard=phone.locator('#terminal-keyboard');
  await keyboard.waitFor({state:'visible'});
  for(const k of ['1','2','3'])await keyboard.locator('[data-key="'+k+'"]').tap();
  await keyboard.locator('[data-key-action=enter]').tap();
  assert.equal(await phone.locator('#pilot-id').inputValue(),'123');
  await phone.locator('#pilot-id').tap();
  await keyboard.locator('[data-key="4"]').tap();
  await keyboard.locator('[data-key-action=cancel]').tap();
  assert.equal(await phone.locator('#pilot-id').inputValue(),'123');
  pass('mobile touch terminal keyboard entry and cancel');
  await phone.locator('.phase-control[data-phase=cruise]').tap();
  assert.equal(await phone.locator('#cruise-view').isVisible(),true);
  assert.equal(await phone.locator('#cruise-mode-rcp').isDisabled(),true);
  await phone.screenshot({path:'/tmp/starship-mobile.png'});
  pass('mobile emulated Chromium navigation and gate');
  await mobile.close();
  console.log('BROWSER REGRESSION:',count,'groups passed');
}finally{await browser.close();}
