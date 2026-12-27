import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname } from 'node:path';
import assert from 'node:assert/strict';
import { parseSimBrief } from '../supabase/functions/simbrief-uplink/simbrief.mjs';
import { projectRcpSidecar } from '../supabase/functions/simbrief-uplink/rcp-entry.mjs';
import {execFileSync} from 'node:child_process';
import {createF6WaypointSession} from '../data-card/f6-waypoint-session.js';
const {data,records}=JSON.parse(execFileSync(process.execPath,['test/f6-waypoint-db-fixture.mjs','--json'],{encoding:'utf8'}));
const raw={aircraft:{icaocode:'STAR',reg:'N2000T'},params:{units:'LBS',time_generated:Math.floor(Date.now()/1000)},origin:{icao_code:'KSEA',iata_code:'SEA',elevation:433,plan_rwy:'16L'},destination:{icao_code:'KSFO',iata_code:'SFO',elevation:13,plan_rwy:'28R'},weather:{orig_metar:'KSEA 121900Z 09005KT 10SM CLR 10/05 A2992',dest_metar:'KSFO 121900Z 09005KT 10SM CLR 10/05 A2992'},weights:{est_zfw:10600,est_tow:13600,max_tow:14900,max_ldw:14500},fuel:{plan_takeoff:3000,plan_ramp:3100,taxi:100,plan_landing:1300,enroute_burn:1700,min_takeoff:2300,extra_optional:700,max_tanks:3752},times:{est_time_enroute:7200},navlog:{fix:[{ident:'TOC',type:'ltlg',altitude_feet:29000,fuel_plan_onboard:2700,time_total:900},{ident:'TOD',type:'ltlg',altitude_feet:29000,fuel_plan_onboard:1500,distance:500,stage:'CRZ',oat_isa_dev:0,track_true:90,wind_dir:90,wind_spd:0,time_leg:5400,time_total:6300}]}};
const payload={ok:true,data:{...parseSimBrief(raw),rcp:projectRcpSidecar(raw)}};

const input=payload.data;
Object.assign(input,data);
input.f6Routes.main.points=['FIX','TOD'].map((ident,sequence)=>({...data.f6Routes.main.points[0],sequence,ident,type:sequence?'ltlg':'wpt',
  stage:'CRZ',altitudeFt:26000,distanceNm:sequence?350:0,isaDeviationC:0,windKt:20,windFrom:90,trackTrue:90}));
input.zeroFuelWeightLb=10600;
input.rcp.basis={zfw:10600,minimum:500,limits:{tankCapacity:3752,maxLanding:14500,maxTakeoff:14900}};
const session=createF6WaypointSession(input,{regime:'MNOP',antiIce:'off',routeOptions:records[0].options});
session.setActual('MAIN',0,2400);
const archive=session.exportArchive();
const root=resolve('data-card'), mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.webmanifest':'application/manifest+json','.woff':'font/woff','.woff2':'font/woff2','.png':'image/png','.wav':'audio/wav','.pdf':'application/pdf'};
const server=createServer(async(req,res)=>{
  try{const pathname=new URL(req.url,'http://localhost').pathname, file=resolve(root,'.'+(pathname==='/'?'/index.html':pathname));
    if(!file.startsWith(root+'/')){res.writeHead(403).end();return;}
    res.setHeader('Content-Type',mime[extname(file)]??'application/octet-stream');res.end(await readFile(file));
  }catch{res.writeHead(404).end();}
});
await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
const browser=await chromium.launch({headless:true});
try{
  for(const viewport of [{width:1100,height:930},{width:390,height:844},{width:844,height:390},{width:768,height:1024},{width:1024,height:768},{width:320,height:568}]){
    const context=await browser.newContext({viewport,reducedMotion:'reduce',serviceWorkers:'block'});
  await context.addInitScript(()=>localStorage.setItem('starship.efb.logbook.sync.v1',JSON.stringify({book:'fixture',deviceKey:'a'.repeat(64),generation:0,performanceGeneration:0})));
    const page=await context.newPage(),errors=[];
    page.on('pageerror',e=>errors.push(e.message));

    await page.route('**/functions/v1/simbrief-uplink',route=>route.fulfill({json:payload}));

    page.setDefaultTimeout(5000);
    let reads=0,stale=false;
    await page.route('**/rest/v1/rpc/*',route=>{
      const p=route.request().postDataJSON().p;
      const rpc=route.request().url().split('/').at(-1);
      if(rpc==='starship_f6_waypoints_v1'){
        assert.equal(p.action,'read');assert.equal(p.flight,archive.flightId);
        reads++;
        return route.fulfill({json:{archive,revision:archive.events.length+(stale?1:0),performanceGeneration:0}});
      }
      if(rpc==='starship_f6_history_list_v1')return route.fulfill({json:{book:'fixture',tail:p.tail,performanceGeneration:0,rows:[],nextCursor:null}});
      if(rpc==='starship_logbook_device')return route.fulfill({json:{book:'fixture',generation:0,performanceGeneration:0,rows:[],devices:[]}});
      if(rpc==='starship_aircraft_performance'&&p.action==='read')
        return route.fulfill({json:{regime:p.regime??'MNOP',factor:0,revision:1,performanceGeneration:0,rows:[],flights:[]}});
      return route.abort();
    });
    await page.goto('http://127.0.0.1:'+server.address().port+'/');
    await page.locator('#startup').waitFor({state:'hidden'});
    const recording=page.locator('#recording-dialog');
    await recording.waitFor();
    assert.equal(await recording.locator('[data-record-module=f5][data-record-value=off]').getAttribute('aria-pressed'),'true');
    assert.equal(await recording.locator('[data-record-module=f6][data-record-value=off]').getAttribute('aria-pressed'),'true');

    await page.locator('#recording-confirm').click();
    await page.locator('#pilot-id').fill('123');
    await page.locator('#uplink').click();
    await page.locator('#led.valid').waitFor();
    await page.keyboard.press('F2');
    const crz=page.locator('#cruise-view');await crz.waitFor();

    const sca=page.locator('#sca'),status=sca.locator('#sca-status');
    const click=name=>sca.getByRole('button',{name,exact:true}).click();
    async function geometry(){
      assert.deepEqual(await sca.evaluate(r=>[r.scrollWidth>r.clientWidth+1,
        ...[...r.querySelectorAll('button,input')].filter(e=>e.scrollWidth>e.clientWidth+1||
          e.scrollHeight>e.clientHeight+1||e.getBoundingClientRect().height!==44).map(e=>e.textContent||e.dataset.scaField)]),[false]);
      assert.equal(await sca.locator('select,summary,[aria-haspopup],input[type=checkbox],input[type=radio]').count(),0);
    }
    await sca.waitFor();
    await sca.getByText('LOAD F6',{exact:true}).waitFor();
    const plot=sca.locator('.sca-plot');
    assert.equal(await plot.count(),0);
    const prior=reads;
    await geometry();
    await click('LOAD F6');
    await sca.getByText('LEVEL WX',{exact:true}).waitFor();
    assert.match(await sca.innerText(),/2400 LB/);
    await page.keyboard.press('2');
    await geometry();
    await click('COMPARE');
    assert.match(await status.innerText(),/CONFIRM PROFILE/);
    const fill=(k,value)=>sca.locator('[data-sca-field="'+k+'"]').fill(value);
    for(const [k,value] of Object.entries({level:'280',delay:'5',allowance:'300',source:'SYNTHETIC',validity:'120',
      '1-from':'270','1-kt':'60','1-isa':'0','1-up':'0'}))await fill(k,value);
    await click('CONFIRM');await click('COMPARE');
    assert.match(await status.innerText(),/TRANSITION WIND REQUIRED/);
    assert.equal(await plot.count(),0);
    await fill('1-down','0');
    assert.equal(await sca.getByText('CONFIRM',{exact:true}).getAttribute('aria-pressed'),'false');
    await click('CONFIRM');await click('COMPARE');
    await status.getByText('VALIDATION REQUIRED',{exact:false}).waitFor();
    assert.match(await status.innerText(),/VALIDATION REQUIRED/);
    assert.match(await sca.innerText(),/EST SAVING/);
    assert.equal(reads,prior+2);
    assert.match(await plot.getAttribute('aria-label'),/FL260.*FL280.*FL260/);
    const candidate=plot.locator('.sca-candidate'),baseline=plot.locator('.sca-baseline');
    const animation=node=>node.evaluate(e=>getComputedStyle(e).animationName);
    assert.equal(await animation(candidate),'none');
    assert.equal(await baseline.evaluate(e=>getComputedStyle(e).strokeDasharray),'none');
    assert.notEqual(await candidate.evaluate(e=>getComputedStyle(e).strokeDasharray),'none');
    await page.emulateMedia({reducedMotion:'no-preference'});
    assert.equal(await animation(candidate),'sca-candidate-fade');
    assert.equal(await animation(baseline),'none');
    await page.emulateMedia({reducedMotion:'reduce'});
    await geometry();
    if(viewport.width===1100){
      stale=true;
      await page.keyboard.press('2');await click('CONFIRM');await click('COMPARE');
      await status.getByText('F6 REQUIRED',{exact:false}).waitFor();
      assert.doesNotMatch(await sca.innerText(),/EST SAVING/);
      assert.equal(await plot.count(),0);
      stale=false;await click('LOAD F6');await sca.getByText('LEVEL WX',{exact:true}).waitFor();
    }
    await page.keyboard.press('2');
    await fill('level','290');
    assert.equal(await sca.locator('[data-sca-field="1-kt"]').inputValue(),'');
    assert.equal(await sca.locator('[data-sca-field=validity]').inputValue(),'');
    await sca.locator('[data-section=wx]').focus();await page.keyboard.press('3');
    await click('HISTORY');
    await status.getByText('NO HISTORY').waitFor();
    await geometry();
    await click('ROLLBACK');
    await page.keyboard.press('1');
    await click('RCP');
    assert.equal(await page.locator('#select-rcp').getAttribute('aria-pressed'),'true');
    assert.doesNotMatch(await sca.innerText(),/EST SAVING/);
    await click('MNOP');await click('LOAD F6');
    await sca.getByText('LEVEL WX',{exact:true}).waitFor();
    await click('LEVEL WX');
    assert.equal(await sca.locator('[data-sca-field=level]').inputValue(),'');
    await page.keyboard.press('F6');await page.keyboard.press('F2');
    assert.equal(await sca.locator('input').count(),0);
    assert.deepEqual(errors,[]);
    await context.close();
    console.log('SCA · F2/F6 · OFF ·',viewport);
  }
}finally{await browser.close();await new Promise(ok=>server.close(ok));}
