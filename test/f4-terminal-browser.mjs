import { crtClick } from './crt-click.mjs';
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
  await crtClick(recording.locator('[data-record-module=f6][data-record-value=on]'));
  await crtClick(page.locator('#recording-confirm'));
    await page.locator('#pilot-id').fill('123');
    await crtClick(page.locator('#uplink'));
    await page.locator('#led.valid').waitFor();
    await page.keyboard.press('F4');
    const mmel=page.locator('#mmel-view'),index=page.locator('#mmel-index'),detail=page.locator('#mmel-detail'),search=page.locator('#mmel-search');
    await mmel.waitFor();await page.evaluate(()=>document.fonts.ready);
    async function geometry(){
      const g=await mmel.evaluate(root=>{
        const rect=e=>e.getBoundingClientRect(),vis=e=>rect(e).width>0&&rect(e).height>0;
        const controls=[...root.querySelectorAll('#mmel-search,#mmel-prev,#mmel-next,#mmel-back,#mmel-landing')].filter(vis);
        const rows=[...root.querySelectorAll('#mmel-list,.mmel-subitems')].map(g=>[...g.querySelectorAll('button')].filter(vis).map(e=>({w:rect(e).width,h:rect(e).height})));
        const groups=[...root.querySelectorAll('.mmel-criteria')].map(g=>[...g.children].filter(vis).map(e=>({w:rect(e).width,h:rect(e).height})));
        const pagination=[...root.querySelectorAll('#mmel-prev,#mmel-next')].filter(vis).map(e=>rect(e).width);
        const text=[...root.querySelectorAll('button,button span,button small,.mmel-criteria dt,.mmel-criteria dd,.mmel-remarks p,.mmel-source')].filter(vis).filter(e=>e.clientWidth>0&&e.clientHeight>0);
        return {heights:controls.map(e=>rect(e).height),rows,groups,pagination,
          overflow:root.scrollWidth>root.clientWidth+1,
          clipping:text.filter(e=>e.scrollWidth>e.clientWidth+1||e.scrollHeight>e.clientHeight+1).map(e=>e.textContent),
          native:[...root.querySelectorAll('select,input[type=checkbox]')].filter(vis).length};
      });
      assert.ok(g.heights.length>0);assert.ok(g.heights.every(h=>Math.abs(h-44)<=1),JSON.stringify(g.heights));
      for(const row of [...g.rows,...g.groups])if(row.length){assert.ok(row.every(e=>Math.abs(e.w-row[0].w)<=1&&Math.abs(e.h-row[0].h)<=1),JSON.stringify(row));}
      for(const row of g.rows)assert.ok(row.every(e=>e.h>=43));
      if(g.pagination.length)assert.ok(Math.max(...g.pagination)-Math.min(...g.pagination)<=1);
      assert.equal(g.overflow,false);assert.deepEqual(g.clipping,[]);assert.equal(g.native,0);
    }
    await geometry();
    await search.fill('');await search.dispatchEvent('input');
    assert.equal(await index.locator('#mmel-count').textContent(),'1–6 / 77');
    // Visit every page of the original 77-entry index; no synthetic catalogue rows.
    const keys=[];
    while(true){
      await geometry();
      keys.push(...await index.locator('button[data-item]').evaluateAll(es=>es.map(e=>e.dataset.item)));
      if(await page.locator('#mmel-next').isDisabled())break;
      await crtClick(page.locator('#mmel-next'));
    }
    assert.equal(keys.length,77);assert.equal(new Set(keys).size,77);
    await crtClick(page.locator('#mmel-prev'));await geometry();
    async function open(query,key){
      if(await page.locator('#mmel-back').isVisible())await crtClick(page.locator('#mmel-back'));
      await search.fill(query);await geometry();
      await crtClick(index.locator('button[data-item="'+key+'"]'));
      await detail.waitFor();await geometry();
      assert.ok((await detail.locator('.mmel-source a').getAttribute('href')).includes('be-2000-mmel-rev-0b.pdf#page='));
    }
    await open('21-01','21-01');
    assert.equal(await detail.locator('.mmel-option').count(),2);assert.equal(await detail.locator('.mmel-or').count(),1);
    assert.ok((await detail.locator('.mmel-remarks').first().textContent()).includes('unpressurized flight'));
    await open('Boom Microphones','23-05');
    await crtClick(detail.locator('button[data-item="23-05(1)"]'));await geometry();
    assert.ok((await detail.locator('h2').textContent()).includes('Boom Microphones'));
    await open('GPWS','34-15');
    assert.ok(await detail.locator('.mmel-subitems button').count()>0);
    await open('anti-skid','32-02');
    await crtClick(page.locator('#mmel-landing'));await page.locator('#landing-view').waitFor();
    await page.keyboard.press('F4');await mmel.waitFor();
    if(await page.locator('#mmel-back').isVisible())await crtClick(page.locator('#mmel-back'));
    await search.fill('ZZZZNOTANITEM');assert.equal(await index.locator('#mmel-count').textContent(),'0 ITEMS');await geometry();
    await search.fill('32-02');await geometry();
    assert.deepEqual(errors,[]);
    console.log('F4 terminal geometry passed',viewport);
    await context.close();
    
  }
}finally{await browser.close();await new Promise(ok=>server.close(ok));}
