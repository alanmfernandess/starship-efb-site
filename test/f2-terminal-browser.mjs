import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname } from 'node:path';
import assert from 'node:assert/strict';
import { parseSimBrief } from '../supabase/functions/simbrief-uplink/simbrief.mjs';
import { projectRcpSidecar } from '../supabase/functions/simbrief-uplink/rcp-entry.mjs';
const raw={aircraft:{icaocode:'STAR',reg:'N2000T'},params:{units:'LBS',time_generated:Math.floor(Date.now()/1000)},origin:{icao_code:'KSEA',iata_code:'SEA',elevation:433,plan_rwy:'16L'},destination:{icao_code:'KSFO',iata_code:'SFO',elevation:13,plan_rwy:'28R'},weather:{orig_metar:'KSEA 121900Z 09005KT 10SM CLR 10/05 A2992',dest_metar:'KSFO 121900Z 09005KT 10SM CLR 10/05 A2992'},weights:{est_zfw:10600,est_tow:13600,max_tow:14900,max_ldw:14500},fuel:{plan_takeoff:3000,plan_ramp:3100,taxi:100,plan_landing:1300,enroute_burn:1700,min_takeoff:2300,extra_optional:700,max_tanks:3752},times:{est_time_enroute:7200},navlog:{fix:[{ident:'TOC',type:'ltlg',altitude_feet:29000,fuel_plan_onboard:2700,time_total:900},{ident:'TOD',type:'ltlg',altitude_feet:29000,fuel_plan_onboard:1500,distance:500,stage:'CRZ',oat_isa_dev:0,track_true:90,wind_dir:90,wind_spd:0,time_leg:5400,time_total:6300}]}};
const payload={ok:true,data:{...parseSimBrief(raw),rcp:projectRcpSidecar(raw)}};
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
    const page=await context.newPage(),errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.route('**/functions/v1/simbrief-uplink',route=>route.fulfill({json:payload}));
    await page.route('**/*.supabase.co/**',route=>route.request().url().includes('/functions/v1/simbrief-uplink')?route.fallback():route.abort());
    await page.goto('http://127.0.0.1:'+server.address().port+'/');
    await page.locator('#startup').waitFor({state:'hidden'});
  const recording=page.locator('#recording-dialog');
  await recording.waitFor();
  assert.equal(await recording.locator('[data-record-module=f5][data-record-value=off]').getAttribute('aria-pressed'),'true');
  assert.equal(await recording.locator('[data-record-module=f6][data-record-value=off]').getAttribute('aria-pressed'),'true');
  await recording.locator('[data-record-module=f6][data-record-value=on]').click();
  await page.locator('#recording-confirm').click();
    await page.keyboard.press('F2');
    await page.locator('#f2-alerts').click();
    assert.match(await page.locator('#f2-dialog').innerText(),/IMPORT STARSHIP OFP/);
    assert.equal(await page.locator('#compare-delta-trip').textContent(),'—');
    await page.locator('#f2-close').click();
    await page.keyboard.press('F1');
    await page.locator('#pilot-id').fill('123');
    await page.locator('#uplink').click();
    await page.locator('#led.valid').waitFor();
    await page.keyboard.press('F2');
    const crz=page.locator('#cruise-view');await crz.waitFor();
    const sca=await crz.evaluate(async root=>{
      const controller=root.stepClimbAdvisor;
      const report=await controller.evaluate();
      return [typeof controller.propose,typeof controller.rollback,report.status,report.recommendation];
    });
    assert.deepEqual(sca,['function','function','UNAVAILABLE',null]);
    await page.evaluate(()=>document.fonts.ready);
    async function geometry(){
      const g=await crz.evaluate(root=>{
        const box=e=>e.getBoundingClientRect(),vis=e=>box(e).width>0&&box(e).height>0;
        const controls=[...root.querySelectorAll('.f2-commands button,.switches input+span')].filter(vis);
        const widths=[...root.querySelectorAll('.rcp-regime,.switches,.f2-pair')].map(g=>[...g.querySelectorAll('button,input+span')].filter(vis).map(e=>box(e).width));
        const cells=[...root.querySelectorAll('th,td,.card-row dt,.card-row dd')].filter(vis);
        const columns=[...root.querySelectorAll('.f2-panel')].filter(vis);
        const rows=columns.map(c=>[...c.querySelectorAll('h2,.card-row')].map(e=>box(e).top));
        const aligned=window.innerWidth<=610||(
          rows.every(col=>col.every((y,i)=>Math.abs(y-rows[0][i])<1))&&
          controls.every(b=>Math.abs(box(b).top-box(controls[0]).top)<1&&Math.abs(box(b).width-box(controls[0]).width)<=1));
        return {aligned,heights:controls.map(e=>box(e).height),widths,
          overflow:root.scrollWidth>root.clientWidth+1,
          clipping:[...controls,...cells].filter(e=>e.scrollWidth>e.clientWidth+1||e.scrollHeight>e.clientHeight+1).map(e=>e.textContent),
          native:root.querySelectorAll('select,input[type=checkbox]').length};
      });
      assert.equal(g.heights.length,6);assert.ok(g.aligned,'F2 row or control not aligned');assert.ok(g.heights.every(h=>Math.abs(h-44)<=1),JSON.stringify(g.heights));
      for(const widths of g.widths)if(widths.length)assert.ok(Math.max(...widths)-Math.min(...widths)<=1,JSON.stringify(widths));
      assert.equal(g.overflow,false);assert.deepEqual(g.clipping,[]);assert.equal(g.native,0);
    }
    await geometry();
    assert.equal(await page.locator('#rcp-recommendation').textContent(),'RECOMMENDED: RCP');
    assert.equal(await page.locator('#rcp-selected').textContent(),'MNOP');
    assert.equal(await page.locator('#compare-delta-time').textContent(),'+3 MIN');
    assert.match(await page.locator('#compare-delta-trip').textContent(),/^-28\.9 lb$/);
    assert.equal(await page.locator('#compare-delta-arrival').textContent(),'+28.9 lb');
    const dialog=page.locator('#f2-dialog');
    await page.locator('#f2-basis').click();
    assert.match(await dialog.innerText(),/NO ICE ACCUM/);
    await page.keyboard.press('Escape');
    assert.equal(await dialog.isVisible(),false);
    await page.locator('#f2-alerts').click();
    assert.match(await dialog.innerText(),/NO ACTIVE CRUISE ALERTS/);
    await page.locator('#f2-close').click();
    const before=await page.locator('#cruise-arrival').textContent();
    await page.locator('#select-rcp').click();
    assert.equal(await page.locator('#rcp-selected').textContent(),'RCP');
    assert.equal(await page.locator('#rcp-factor').textContent(),'N/A');
    assert.equal(await page.locator('#rcp-tas').textContent(),'319');
    await geometry();
    await page.locator('input[name=cruiseAntiIce][value=on]').evaluate(e=>e.click());
    assert.equal(await page.locator('#rcp-status').textContent(),'RCP ESTIMATE AVAILABLE');
    await geometry();
    assert.equal(await page.locator('#rcp-tas').textContent(),String(Math.round(payload.data.rcp.on.average.tas)));
    assert.equal(await page.locator('#rcp-factor').textContent(),'N/A');
    assert.equal(await page.locator('#rcp-selected').textContent(),'RCP');
    await page.locator('input[name=cruiseAntiIce][value=off]').evaluate(e=>e.click());
    assert.equal(await page.locator('#rcp-tas').textContent(),'319');
    await page.locator('#select-mnop').click();
    assert.equal(await page.locator('#cruise-arrival').textContent(),before);
    await geometry();
    const detail=page.locator('#cruise-detail');
    if(await detail.isVisible()){
      await page.locator('#f2-levels').click();
      assert.equal(await detail.evaluate(d=>d.open),true);
      await geometry();await detail.locator('summary').click();
    }
    // Fixture-only multi-level table layout: actual mission fixture above tests the calculation path.
    for(const [detailId,bodyId] of [['cruise-detail','cruise-levels'],['rcp-detail','rcp-levels']]){
      await page.evaluate(([detailId,bodyId])=>{
        const d=document.getElementById(detailId),body=document.getElementById(bodyId);
        d.hidden=false;d.open=true;body.closest('table').hidden=false;body.replaceChildren();
        for(const level of ['FL290','FL310']){const row=body.insertRow();for(const v of [level,'79.5%','990 lb/h','319 kt','305 kt','+12 °C'])row.insertCell().textContent=v;}
      },[detailId,bodyId]);
      await geometry();
      await page.evaluate(id=>{const e=document.getElementById(id);e.open=false;e.hidden=true;},detailId);
    }
    await page.keyboard.press('F6');
    await page.locator('[data-perf-screen=waypoints]').waitFor();
    assert.equal(await page.locator('#performance-view [data-perf-screen]').count(),1);
    for(const key of ['F1','F2','F3','F4','F5','F6'])await page.keyboard.press(key);
    await page.keyboard.press('F2');
    assert.ok(await page.evaluate(()=>document.querySelector('main').scrollWidth<=document.querySelector('main').clientWidth+1));
    assert.deepEqual(errors,[]);
    await context.close();
    console.log('F2 terminal geometry passed',viewport);
  }
}finally{await browser.close();await new Promise(ok=>server.close(ok));}
