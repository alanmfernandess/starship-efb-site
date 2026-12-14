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
try {
 for(const viewport of [{width:1100,height:930},{width:390,height:844},{width:844,height:390},{width:768,height:1024},{width:1024,height:768},{width:320,height:568}]){
  const context=await browser.newContext({viewport,reducedMotion:'reduce',serviceWorkers:'block'});
  await context.addInitScript(()=>localStorage.setItem('starship.efb.logbook.sync.v1',JSON.stringify({book:'fixture',deviceKey:'a'.repeat(64),generation:0,performanceGeneration:0})));
  const page=await context.newPage(),errors=[],saved=[];
  page.on('pageerror',e=>errors.push(e.message));
  const factors={MNOP:2.5,RCP:-1.5}, revisions={MNOP:1,RCP:2};
  const points={off:{utc:'23:00',fuel:2500,event:false},toc:{utc:'23:20',fuel:2200,event:false}};
  const response=regime=>({regime,factor:factors[regime],revision:revisions[regime],performanceGeneration:0,rows:saved.filter(r=>r.sample.regime===regime),flights:[]});
  await page.route('**/functions/v1/simbrief-uplink',route=>route.fulfill({json:payload}));
  await page.route('**/rest/v1/rpc/starship_aircraft_performance',async route=>{
    const p=route.request().postDataJSON().p;
    if(p.action==='aircraft-list')return route.fulfill({json:{tails:['N2000T','PS-MBB'],performanceGeneration:0}});
    if(p.action==='aircraft-flights')return route.fulfill({json:{factor:factors.MNOP,flights:[],performanceGeneration:0}});
    if(p.action==='phase-read')return route.fulfill({json:{points,performanceGeneration:0}});
    if(p.action==='read')return route.fulfill({json:response(p.regime??'MNOP')});
    if(p.action==='save'){assert.equal(p.recordingF5,false);assert.equal(p.recordingF6,true);saved.push({id:p.id,captured_at:new Date().toISOString(),sample:p.sample});return route.fulfill({json:response(p.regime)});}
    if(p.action==='factor-master-reset'){factors[p.regime]=0;return route.fulfill({json:response(p.regime)});}
    throw Error('UNEXPECTED ACTION '+p.action);
  });
  const aircraft=new Map(),snapshot='fixture';
  const getAircraft=tail=>{if(!aircraft.has(tail))aircraft.set(tail,{state:null,revision:0,history:[]});return aircraft.get(tail);};
  await page.route('**/rest/v1/rpc/starship_aircraft_maintenance',async route=>{
    const p=route.request().postDataJSON().p;
    if(p.action==='list')return route.fulfill({json:{tails:['N2000T','PS-MBB'],performanceGeneration:0}});
    const a=getAircraft(p.tail), summary=p.tail==='N2000T'?{minutes:90,completed:1,timed:1}:{minutes:0,completed:0,timed:0};
    if(p.action==='append'){
      assert.equal(p.snapshot,snapshot);
      if(p.expectedRevision!==a.revision)return route.fulfill({status:409,json:{message:'MAINTENANCE RECORD CHANGED'}});
      a.state=p.state;a.revision++;a.history.unshift({entry:p.entry});
      return route.fulfill({json:{saved:true,revision:a.revision,performanceGeneration:0}});
    }
    return route.fulfill({json:{...a,summary,snapshot,performanceGeneration:0}});
  });
  await page.route('**/rest/v1/rpc/starship_logbook_device',route=>route.fulfill({json:{book:'fixture',generation:0,performanceGeneration:0,rows:[],devices:[]}}));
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
  await page.keyboard.press('F6');
  await page.locator('#perf-rcp-lock').waitFor({state:'hidden'});
  await page.evaluate(()=>document.fonts.ready);
  async function recordGeometry(id){
    const root=page.locator(id);await root.waitFor();
    const g=await root.evaluate(root=>{
      const box=e=>e.getBoundingClientRect(),vis=e=>box(e).width>0&&box(e).height>0;
      const controls=[...root.querySelectorAll('button,input,textarea')].filter(vis).filter(e=>!e.closest('#sl-maintenance-content'));
      const variable=e=>e.closest('#sl-list,#sl-catalog-lines');
      const groups=[...root.querySelectorAll('.log-actions,nav,.sl-function-row,.perf-actions,.log-fields,.perf-fields')].filter(vis).filter(e=>!e.closest('#sl-maintenance-content')).map(group=>{
        const fields=group.matches('.log-fields,.perf-fields');
        return [...group.querySelectorAll(fields?'label input,.sl-short-field button':' :scope > button')].filter(vis).filter(e=>!e.closest('.log-wide')).map(e=>box(e).width);
      });
      return {bad:controls.filter(e=>(e.id==='perf-stable'&&window.innerWidth<=350?box(e).height<43:Math.abs(box(e).height-(e.tagName==='TEXTAREA'?88:44))>1)&&!variable(e)).map(e=>[e.id||e.textContent,box(e).height]),
        clipping:controls.filter(e=>e.tagName==='BUTTON'&&(e.scrollWidth>e.clientWidth+1||e.scrollHeight>e.clientHeight+1)).map(e=>e.textContent),
        groups,overflow:root.scrollWidth>root.clientWidth+1,
        native:[...root.querySelectorAll('select,input[type=checkbox]')].filter(vis).length};
    });
    assert.deepEqual(g.bad,[]);assert.deepEqual(g.clipping,[]);assert.equal(g.overflow,false);assert.equal(g.native,0);
    for(const widths of g.groups)if(widths.length)assert.ok(Math.max(...widths)-Math.min(...widths)<=1,JSON.stringify(widths));
  }
  await recordGeometry('#performance-view');
  const f6Controls=page.locator('#performance-view [aria-label="F6 recording"]');
  await crtClick(f6Controls.locator('[data-record-value=off]'));
  assert.ok(await page.locator('[data-perf-page=start]').first().isDisabled());
  assert.ok(await page.locator('[data-flight-point=tod] [data-confirm-point]').isDisabled());
  await page.keyboard.press('F5');
  assert.ok(await page.locator('#sl-new').isDisabled());assert.ok(await page.locator('#sl-log-event').isDisabled());
  const f5Controls=page.locator('#logbook-view [aria-label="F5 recording"]');
  await crtClick(f5Controls.locator('[data-record-value=on]'));
  assert.ok(await page.locator('#sl-new').isEnabled());assert.ok(await page.locator('#sl-log-event').isEnabled());
  await recordGeometry('#logbook-view');
  await crtClick(page.locator('#sl-new'));await recordGeometry('#logbook-view');
  await crtClick(page.locator('#sl-phase-key'));await page.locator('#sl-catalog').waitFor();await recordGeometry('#logbook-view');
  await crtClick(page.locator('#sl-catalog-back'));
  await crtClick(page.locator('#sl-postflight-open'));await recordGeometry('#logbook-view');
  await crtClick(page.locator('#sl-postflight-end'));await crtClick(page.locator('#sl-cancel'));
  await crtClick(page.locator('#sl-log-event'));await recordGeometry('#logbook-view');
  await crtClick(page.locator('#sl-event-category'));await page.locator('#sl-catalog').waitFor();await recordGeometry('#logbook-view');
  await crtClick(page.locator('#sl-catalog-back'));await crtClick(page.locator('#sl-event-cancel'));
  await crtClick(page.locator('#sl-aircraft'));await page.waitForFunction(()=>document.querySelector('#sl-aircraft-message').textContent==='FLIGHT RECORDS LOADED');await recordGeometry('#logbook-view');
  await crtClick(page.locator('#sl-aircraft-back'));
  await crtClick(page.locator('#sl-export'));await recordGeometry('#logbook-view');await crtClick(page.locator('#sl-export-back'));
  await crtClick(page.locator('#sl-sync'));await recordGeometry('#logbook-view');
  // Private paired books intentionally hide the legacy email control.
  assert.equal(await page.locator('#sl-legacy-toggle').isVisible(),false);
  await crtClick(page.locator('#sl-sync-back'));
  for(const view of ['history','events','flight']){await crtClick(page.locator('#logbook-view nav [data-view='+view+']'));await recordGeometry('#logbook-view');}
  await page.keyboard.press('F6');
  assert.ok(await page.locator('[data-flight-point=tod] [data-confirm-point]').isEnabled());
  assert.ok(await page.locator('[data-perf-page=start]').first().isDisabled());
  await crtClick(f6Controls.locator('[data-record-value=on]'));
  assert.ok(await page.locator('[data-perf-page=start]').first().isEnabled());
  await page.keyboard.press('F5');
  await crtClick(f5Controls.locator('[data-record-value=off]'));
  assert.ok(await page.locator('#sl-log-event').isDisabled());
  await page.keyboard.press('F6');
  assert.ok(await page.locator('[data-perf-page=start]').first().isEnabled());
  await crtClick(page.locator('nav [data-perf-page=history]'));
  await page.waitForFunction(()=>document.querySelector('#perf-factors').textContent.includes('RCP -1.5%'));
  await recordGeometry('#performance-view');
  await crtClick(page.locator('[data-perf-history-regime=RCP]'));
  await page.waitForFunction(()=>document.querySelector('#perf-suggestion').textContent.includes('RCP ACTIVE -1.5%'));
  await page.keyboard.press('F2');
  await crtClick(page.locator('#select-rcp'));
  await page.waitForFunction(()=>document.querySelector('#rcp-factor').textContent==='-1.5%');
  await page.keyboard.press('F6');
  await crtClick(page.locator('nav [data-perf-page=start]'));
  await recordGeometry('#performance-view');
  await crtClick(page.locator('[data-perf-regime=RCP]'));await recordGeometry('#performance-view');
  for(const [name,value] of Object.entries({start:'23:30',startFuel:'2000',level:'290',isa:'0',rpm:'1600',torque:'70'}))
    await page.locator('[name='+name+']').fill(value);
  await crtClick(page.locator('[data-perf-screen=start] [data-perf-page=end]'));
  await recordGeometry('#performance-view');
  await page.locator('[name=end]').fill('00:00');
  await page.locator('[name=endFuel]').fill('1625');
  await crtClick(page.locator('#perf-stable'));
  await crtClick(page.locator('[data-perf-screen=end] [data-perf-page=review]'));
  await page.locator('#perf-save:not([disabled])').waitFor();await recordGeometry('#performance-view');
  await crtClick(page.locator('#perf-save'));
  await page.waitForFunction(()=>document.querySelector('#perf-message').textContent==='SAMPLE SAVED TO DATABASE');
  assert.equal(saved.length,1);assert.equal(saved[0].sample.regime,'RCP');assert.equal(saved[0].sample.regimeConfirmed,true);
  assert.equal(saved[0].sample.factor,-1.5);
  await crtClick(page.locator('nav [data-perf-page=history]'));
  await crtClick(page.locator('[data-perf-history-regime=RCP]'));
  await page.waitForFunction(()=>document.querySelector('#perf-suggestion').textContent.includes('RCP ACTIVE -1.5%'));
  if(await page.locator('#perf-history .perf-sample').count()){await crtClick(page.locator('#perf-history .perf-sample').first());await recordGeometry('#performance-view');}
  await crtClick(page.locator('#perf-master-reset'));
  await recordGeometry('#performance-view');
  await crtClick(page.locator('#perf-master-confirm'));
  await page.waitForFunction(()=>document.querySelector('#perf-factors').textContent.includes('RCP 0.0%'));
  assert.equal(factors.MNOP,2.5);assert.equal(saved.length,1);
  await page.keyboard.press('F5');
  await crtClick(page.locator('#sl-maintenance'));
  const amm=page.locator('#sl-maintenance-content');
  await amm.locator('.amm-values tr').filter({hasText:'TOTAL AIRFRAME TIME'}).getByText('1:30 H',{exact:true}).waitFor();
  await amm.locator('.amm-values tr').filter({hasText:'AIRCRAFT BASELINE'}).getByText('0:00 H',{exact:true}).waitFor();
  assert.equal(getAircraft('N2000T').revision,1);
  assert.equal(getAircraft('N2000T').state.baseline.offsetMinutes,0);
  await crtClick(amm.getByRole('button',{name:'AIRCRAFT BASELINE'}));
  async function geometry(){
    const g=await amm.evaluate(root=>{
      const bounds=e=>e.getBoundingClientRect();
      const visible=e=>bounds(e).width>0&&bounds(e).height>0;
      const inputs=[...root.querySelectorAll('input')].filter(visible);
      const buttons=[...root.querySelectorAll('button')].filter(visible);
      const groups=[...root.querySelectorAll('.amm-tail-buttons,.amm-navigation,.amm-actions,.amm-choice-buttons')].map(g=>[...g.querySelectorAll('button')].filter(visible).map(e=>bounds(e).width));
      return {badInputs:inputs.filter(e=>Math.abs(bounds(e).height-44)>1).length,
        badButtons:buttons.filter(e=>Math.abs(bounds(e).height-44)>1).length,
        inputWidths:inputs.map(e=>bounds(e).width),groups,
        overflow:root.scrollWidth>root.clientWidth+1,
        textOverflow:buttons.filter(e=>e.scrollHeight>e.clientHeight+1||e.scrollWidth>e.clientWidth+1).map(e=>e.textContent),
        native:root.querySelectorAll('select,input[type=checkbox],input[type=radio]').length};
    });
    assert.equal(g.badInputs,0);assert.equal(g.badButtons,0);assert.equal(g.native,0);
    assert.equal(g.overflow,false);assert.deepEqual(g.textOverflow,[]);
    for(const widths of [g.inputWidths,...g.groups])if(widths.length)assert.ok(Math.max(...widths)-Math.min(...widths)<=1,JSON.stringify(widths));
  }
  await geometry();
  const duration=amm.getByLabel('CURRENT TOTAL HOURS HH:MM');
  await duration.fill('');
  await duration.pressSequentially('10000');
  await duration.press('Tab');
  assert.equal(await duration.inputValue(),'100:00');
  await duration.fill('100:00');
  await duration.press('End');
  await duration.pressSequentially('x');
  assert.equal(await duration.inputValue(),'100:00');
  // Simulate a browser paste where beforeinput does not expose clipboard data.
  await duration.evaluate(input=>{
    input.dispatchEvent(new InputEvent('beforeinput',{bubbles:true,cancelable:true,inputType:'insertFromPaste',data:null}));
    input.value='abc123';
    input.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertFromPaste',data:null}));
  });
  assert.equal(await duration.inputValue(),'100:00');
  // Exercise the actual terminal dialog and numeric keys via its touch activation path.
  await duration.dispatchEvent('pointerdown',{pointerType:'touch',pointerId:91,isPrimary:true,clientX:1,clientY:1});
  await duration.dispatchEvent('pointerup',{pointerType:'touch',pointerId:91,isPrimary:true,clientX:1,clientY:1});
  const keyboard=page.locator('#terminal-keyboard');
  await keyboard.waitFor({state:'visible'});
  await crtClick(keyboard.locator('[data-key-action=clear]'));
  for(const digit of '10099')await crtClick(keyboard.locator('[data-key="'+digit+'"]'));
  await crtClick(keyboard.locator('[data-key-action=enter]'));
  await keyboard.getByText('COMPLETE THE ENTRY').waitFor();
  await crtClick(keyboard.locator('[data-key-action=clear]'));
  for(const digit of '10000')await crtClick(keyboard.locator('[data-key="'+digit+'"]'));
  await crtClick(keyboard.locator('[data-key-action=enter]'));
  await keyboard.waitFor({state:'hidden'});
  assert.equal(await duration.inputValue(),'100:00');
  for(const c of ['A','B','C','D'])await amm.getByLabel('LAST COMPLIED NOMINAL '+c+' HOURS', {exact:false}).fill('0');
  const date=new Date().toISOString().slice(0,10);
  for(const name of ['LAST C','LAST ALTIMETER/STATIC','LAST TRANSPONDER'])await amm.getByLabel(name+' · YYYY-MM-DD',{exact:true}).fill(date);
  const historical=amm.getByLabel('LAST C · YYYY-MM-DD',{exact:true});
  await historical.fill('');
  await historical.pressSequentially('20240229');
  assert.equal(await historical.inputValue(),'2024-02-29');
  await historical.fill('');
  await historical.pressSequentially('20240230');
  assert.notEqual(await historical.inputValue(),'2024-02-30');
  await historical.fill(date);
  await crtClick(amm.getByRole('group',{name:'FIRST A AFTER MANUFACTURE PENDING?',exact:false}).getByRole('button',{name:'YES',exact:true}));
  await duration.fill('10099');
  await crtClick(amm.getByRole('button',{name:'SAVE',exact:true}));
  await amm.getByText('INVALID ENTRY · CURRENT TOTAL HOURS HH:MM',{exact:false}).waitFor();
  assert.equal(getAircraft('N2000T').revision,1);
  await duration.fill('100:00');
  await amm.getByLabel('BASELINE SOURCE / RECONCILIATION NOTE').fill('FIXTURE');
  await crtClick(amm.getByRole('button',{name:'SAVE',exact:true}));
  await amm.locator('.amm-values tr').filter({hasText:'TOTAL AIRFRAME TIME'}).getByText('100:00 H',{exact:true}).waitFor();
  await crtClick(amm.getByRole('button',{name:'PERFORM INSPECTION'}));
  await geometry();
  for(const item of await amm.locator('[data-task]').all())await crtClick(item);
  await crtClick(amm.getByRole('button',{name:'SAVE',exact:true}));
  await amm.locator('[data-check=A]').getByText('200:00',{exact:true}).waitFor();
  assert.equal(getAircraft('N2000T').revision,3);assert.equal(getAircraft('N2000T').state.baseline.lastNominal.A,6000);
  await crtClick(amm.getByRole('button',{name:'MAINTENANCE HISTORY'}));
  await amm.getByText('INSPECTION',{exact:false}).last().waitFor();
  await crtClick(amm.getByRole('group',{name:'Aircraft registration'}).getByRole('button',{name:'PS-MBB',exact:true}));
  await amm.locator('.amm-values tr').filter({hasText:'TOTAL AIRFRAME TIME'}).getByText('0:00 H',{exact:true}).waitFor();
  assert.equal(getAircraft('PS-MBB').revision,1);
  assert.equal(getAircraft('PS-MBB').state.baseline.offsetMinutes,0);
  await crtClick(amm.getByRole('group',{name:'Aircraft registration'}).getByRole('button',{name:'N2000T',exact:true}));
  await amm.locator('.amm-values tr').filter({hasText:'TOTAL AIRFRAME TIME'}).getByText('100:00 H',{exact:true}).waitFor();
  assert.equal(getAircraft('N2000T').revision,3);
  await geometry();
  await crtClick(amm.getByRole('button',{name:'CALENDAR ITEMS',exact:true}));await geometry();
  const calendarButtons=amm.locator('.amm-calendar-record .amm-toggle');
  for(const b of await calendarButtons.all())await crtClick(b);
  await geometry();
  for(const b of await calendarButtons.all())await crtClick(b);
  await crtClick(amm.getByRole('button',{name:'SERVICE BULLETINS',exact:true}));await geometry();
  await crtClick(amm.getByRole('button',{name:'OVERVIEW',exact:true}));await geometry();
  await page.keyboard.press('F3');
  await page.locator('#sl-maintenance-page').waitFor({state:'hidden'});
  assert.deepEqual(errors,[]);
  await context.close();
  console.log('F5/F6 terminal and AMM geometry passed',viewport);
 }
}finally{await browser.close();await new Promise(ok=>server.close(ok));}
