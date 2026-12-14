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
    await page.keyboard.press('F3');
    const ldg=page.locator('#landing-view'),oei=page.locator('#oei-arrival-review');
    await ldg.waitFor();await oei.waitFor();
    await page.evaluate(()=>document.fonts.ready);
    async function geometry(){
      const g=await page.evaluate(()=>{
        const box=e=>e.getBoundingClientRect(),vis=e=>box(e).width>0&&box(e).height>0;
        const roots=[document.querySelector('#landing-view'),document.querySelector('#oei-arrival-review')];
        const selector='.field input,.field .terminal-select,.field output,.switches input+span,.auto-setting';
        const controls=roots.flatMap(r=>[...r.querySelectorAll(selector)]).filter(vis);
        const groups=roots.flatMap(r=>[...r.querySelectorAll('.field-grid,.switches')]).map(g=>[...g.querySelectorAll(selector)].filter(vis).map(e=>box(e).width));
        return {heights:controls.map(e=>box(e).height),groups,
          textOverflow:controls.filter(e=>e.tagName!=='INPUT'&&(e.scrollHeight>e.clientHeight+1||e.scrollWidth>e.clientWidth+1)).map(e=>e.textContent),
          overflow:roots.some(r=>r.scrollWidth>r.clientWidth+1),
          native:roots.flatMap(r=>[...r.querySelectorAll('select,input[type=checkbox]')]).filter(vis).length};
      });
      assert.ok(g.heights.length>0);
      assert.ok(g.heights.every(h=>Math.abs(h-44)<=1),JSON.stringify(g.heights));
      for(const widths of g.groups)if(widths.length)assert.ok(Math.max(...widths)-Math.min(...widths)<=1,JSON.stringify(widths));
      assert.deepEqual(g.textOverflow,[]);assert.equal(g.overflow,false);assert.equal(g.native,0);
    }
    for(const [id,value] of Object.entries({'ldg-runway':'28R','ldg-heading':'280','ldg-lda':'10000','ldg-slope':'0','ldg-oat':'32','ldg-alt':'5500','ldg-wind-dir':'280','ldg-wind':'0','ldg-weight':'12155','ldg-ret-height':'0'})){
      await page.locator('#'+id).fill(value);await page.locator('#'+id).press('Tab');
    }
    async function choose(title,label){
      await crtClick(ldg.getByRole('button',{name:title,exact:true}));
      const menu=page.locator('#terminal-options');await menu.waitFor();
      await crtClick(menu.locator('[data-option-lines] button').filter({hasText:label}));
      await menu.waitFor({state:'hidden'});
    }
    await choose('SURFACE','DRY PAVED');await geometry();
    const snapshot=async()=>Object.fromEntries(await Promise.all(['ldg-vref','ldg-distance','ldg-margin','ldg-oei-gradient','oei-chart-speed','oei-estimated-vs','ldg-balked-rate','ldg-balked-gradient'].map(async id=>[id,await page.locator('#'+id).textContent()])));
    assert.notEqual(await page.locator('#ldg-distance').textContent(),'—');
    await crtClick(page.locator('#landing-climb summary'));
    await page.locator('#ldg-ext-height').fill('0');await page.locator('#ldg-ext-height').press('Tab');
    await geometry();
    const before=await snapshot();assert.equal(before['oei-chart-speed'],'112');assert.notEqual(before['ldg-oei-gradient'],'—');assert.notEqual(before['ldg-balked-rate'],'—');
    await ldg.locator('input[name=landingAntiIce][value=on]').evaluate(e=>e.click());
    await geometry();assert.equal(await page.locator('#oei-ice-penalty').textContent(),'−0.80 PP');
    const antiIce=await snapshot();
    await oei.locator('input[name=oeiNormalIce][value=yes]').evaluate(e=>e.click());
    await geometry();assert.equal(await page.locator('#oei-ice-penalty').textContent(),'−4.00 PP');
    const ice=await snapshot();assert.notEqual(ice['ldg-oei-gradient'],antiIce['ldg-oei-gradient']);
    for(const id of ['ldg-vref','ldg-distance','ldg-margin','ldg-balked-rate','ldg-balked-gradient'])assert.equal(ice[id],antiIce[id],id);
    await ldg.locator('input[name=landingAntiIce][value=off]').evaluate(e=>e.click());
    assert.equal(await page.locator('#oei-ice-penalty').textContent(),'0.00 PP');assert.deepEqual(await snapshot(),before);
    await crtClick(page.locator('#auto-arrival'));await geometry();
    await page.locator('#ldg-ret-alt').fill('5500');await page.locator('#ldg-ret-oat').fill('32');await geometry();
    assert.equal(await page.locator('#ldg-oei-gradient').textContent(),before['ldg-oei-gradient']);
    await crtClick(page.locator('#auto-arrival'));
    await crtClick(page.locator('#auto-extension'));await geometry();
    await page.locator('#ldg-ext-alt').fill('5500');await page.locator('#ldg-ext-oat').fill('32');await geometry();
    assert.equal(await page.locator('#ldg-balked-rate').textContent(),before['ldg-balked-rate']);
    await crtClick(page.locator('#auto-extension'));
    await choose('SURFACE','WET');await geometry();
    await choose('RWYCC','5 · GRV/PFC');await geometry();
    await choose('SURFACE','CONTAMINATED');await geometry();
    await choose('RWYCC','2 · MED-POOR');await geometry();
    await choose('SURFACE','DRY PAVED');
    await ldg.locator('input[name=landingAntiSkid][value=off]').evaluate(e=>e.click());await geometry();
    await ldg.locator('input[name=landingAntiSkid][value=on]').evaluate(e=>e.click());await geometry();
    assert.deepEqual(await snapshot(),before);
    await page.keyboard.press('F1');await page.locator('#takeoff-view').waitFor();assert.equal(await oei.isVisible(),false);
    await page.keyboard.press('F3');await geometry();
    assert.deepEqual(errors,[]);
    console.log('F3 terminal geometry passed',viewport);
    await context.close();
    
  }
}finally{await browser.close();await new Promise(ok=>server.close(ok));}
