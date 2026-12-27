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
    await page.locator('#pilot-id').fill('123');
    await page.locator('#uplink').click();
    await page.locator('#led.valid').waitFor();
    await page.keyboard.press('F1');
    const to=page.locator('#takeoff-view'),oei=page.locator('#oei-departure-review');
    await to.waitFor();await oei.waitFor();
    await page.evaluate(()=>document.fonts.ready);
    const dialog=page.locator('#f1-dialog');
    const source=id=>page.locator('#'+id+' + .f1-source').textContent();
    assert.equal(await source('weight'),'AUTO');
    assert.equal(await source('tora'),'');
    if(viewport.width>=1024){
      const cards=await page.locator('.f1-panel').evaluateAll(nodes=>nodes.map(n=>{
        const {x,y,width}=n.getBoundingClientRect(); return [x,y,width];
      }));
      assert.equal(cards.length,9);
      for(const [i,[x,y,w]] of cards.entries()){
        assert.ok(Math.abs(w-cards[0][2])<=1);
        assert.equal(x,cards[i%3][0]);
        assert.equal(y,cards[i-i%3][1]);
      }
    }
    async function acknowledge(){
      if(await dialog.isVisible()){
        assert.ok(await page.locator('#f1-reason').textContent());
        await page.locator('#f1-close').click();
      }
    }
    async function geometry(){
      await acknowledge();
      const g=await page.evaluate(()=>{
        const box=e=>e.getBoundingClientRect(),vis=e=>box(e).width>0&&box(e).height>0;
        const roots=[document.querySelector('#takeoff-view'),document.querySelector('#oei-departure-review')];
        const controls=roots.flatMap(r=>[...r.querySelectorAll('.field input,.switches input+span,.oei-review-nav button,.trajectory-plot button')]).filter(vis);
        const groups=roots.flatMap(r=>[...r.querySelectorAll('.field-grid,.switches,.oei-review-nav,.trajectory-plot')]).map(g=>[...g.querySelectorAll('.field input,.switches input+span,button')].filter(vis).map(e=>box(e).width));
        return {heights:controls.map(e=>box(e).height),groups,
          textOverflow:controls.filter(e=>e.tagName!=='INPUT'&&(e.scrollHeight>e.clientHeight+1||e.scrollWidth>e.clientWidth+1)).map(e=>e.textContent),
          overflow:roots.some(r=>r.scrollWidth>r.clientWidth+1),
          native:roots.reduce((n,r)=>n+r.querySelectorAll('select,input[type=checkbox]').length,0)};
      });
      assert.ok(g.heights.length>0);
      assert.ok(g.heights.every(h=>Math.abs(h-44)<=1),JSON.stringify(g.heights));
      for(const widths of g.groups)if(widths.length)assert.ok(Math.max(...widths)-Math.min(...widths)<=1,JSON.stringify(widths));
      assert.deepEqual(g.textOverflow,[]);assert.equal(g.overflow,false);assert.equal(g.native,0);
    }
    for(const [id,value] of Object.entries({runway:'16L',tora:'10000',oat:'15',altitude:'500',weight:'13000','wind-direction':'160','wind-speed':'0','runway-heading':'160',gradient:'0'})){
      await page.locator('#'+id).fill(value);await page.locator('#'+id).press('Tab');
    }
    await geometry();
    const snapshot=async()=>Object.fromEntries(await Promise.all(['v1','vr','v2','tofl','torque','margin','v35','climb-limit','tire-limit','two-rate','two-gradient'].map(async id=>[id,await page.locator('#'+id).textContent()])));
    const before=await snapshot();assert.notEqual(before.v2,'—');assert.notEqual(before.tofl,'—');
    assert.equal(await page.locator('#status').isVisible(),false);
    assert.equal(await page.locator('#f1-percent').textContent(),(Number(before.tofl)/100).toFixed(1)+'%');
    await page.locator('#f1-alerts').click();
    assert.equal(await dialog.isVisible(),true);
    await page.keyboard.press('Escape');
    await page.locator('#f1-afm').click();
    assert.equal(await page.locator('#f1-basis').isVisible(),true);
    await page.locator('#f1-close').click();
    await page.locator('#f1-profile').click();
    assert.equal(await page.locator('#nadp-ruler').isVisible(),true);
    await geometry();
    assert.equal(await source('weight'),'MAN');
    await page.locator('#f1-path').click();
    await page.locator('#tora').fill('1000');
    await page.locator('#tora').press('Tab');
    await dialog.waitFor({timeout:2500});
    assert.match(await page.locator('#f1-reason').textContent(),/TOFL/i);
    assert.equal(await page.locator('#f1-remaining').isVisible(),false);
    assert.ok(parseFloat(await page.locator('#f1-percent').textContent())>100);
    await page.locator('#f1-close').click();
    assert.equal(await page.locator('#f1-alerts').getAttribute('data-active'),'');
    await page.locator('#f1-alerts').click();
    await page.keyboard.press('Escape');
    await page.locator('#tora').fill('10000');
    await page.locator('#tora').press('Tab');
    assert.equal(await page.locator('#f1-alerts').getAttribute('data-active'),null);
    assert.equal(await page.locator('#f1-remaining').isVisible(),true);
    assert.deepEqual(await snapshot(),before);
    for(const name of ['flaps','antiIce','antiSkid','nadp']){
      const group=to.locator('input[name='+name+']');
      const selected=await to.locator('input[name='+name+']:checked').getAttribute('value');
      const options=await group.all();
      for(const option of options){await option.evaluate(e=>e.click());await geometry();}
      await to.locator('input[name='+name+'][value='+selected+']').evaluate(e=>e.click());
    }
    assert.deepEqual(await snapshot(),before);
    await page.locator("#f1-path").click();
    for(const step of await oei.locator('[data-step]').all()){await step.click();await geometry();}
    await oei.getByRole('button',{name:'OBSTACLE',exact:true}).click();
    await page.locator('#obstacle-height').fill('100');await page.locator('#obstacle-distance').fill('8000');
    await geometry();
    await oei.getByRole('button',{name:'CEILING',exact:true}).click();
    await page.locator('#ceiling-oat').fill('-10');await geometry();
    await oei.getByRole('button',{name:'FLIGHT PATH',exact:true}).click();
    await geometry();
    assert.deepEqual(await snapshot(),before);
    await page.keyboard.press('F3');await page.locator('#landing-view').waitFor();assert.equal(await oei.isVisible(),false);
    assert.equal(await page.locator('#f1-use').isVisible(),false);
    assert.equal(await page.locator('#f1-alerts').isVisible(),false);
    await page.keyboard.press('F1');await geometry();
    assert.equal(await page.locator('#f1-use').isVisible(),true);
    assert.deepEqual(await snapshot(),before);
    assert.deepEqual(errors,[]);
    console.log('F1 terminal geometry passed',viewport);
    await context.close();
    
  }
}finally{await browser.close();await new Promise(ok=>server.close(ok));}
