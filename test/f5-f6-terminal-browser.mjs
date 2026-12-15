import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname } from 'node:path';
import assert from 'node:assert/strict';
import { parseSimBrief } from '../supabase/functions/simbrief-uplink/simbrief.mjs';
import { projectRcpSidecar } from '../supabase/functions/simbrief-uplink/rcp-entry.mjs';
import {importF6Routes} from '../supabase/functions/simbrief-uplink/f6-navlog.mjs';
const raw={aircraft:{icaocode:'STAR',reg:'N2000T'},params:{units:'LBS',time_generated:Math.floor(Date.now()/1000)},origin:{icao_code:'KSEA',iata_code:'SEA',elevation:433,plan_rwy:'16L'},destination:{icao_code:'KSFO',iata_code:'SFO',elevation:13,plan_rwy:'28R'},weather:{orig_metar:'KSEA 121900Z 09005KT 10SM CLR 10/05 A2992',dest_metar:'KSFO 121900Z 09005KT 10SM CLR 10/05 A2992'},weights:{est_zfw:10600,est_tow:13600,max_tow:14900,max_ldw:14500},fuel:{plan_takeoff:3000,plan_ramp:3100,taxi:100,plan_landing:1300,enroute_burn:1700,min_takeoff:2300,extra_optional:700,max_tanks:3752},times:{est_time_enroute:7200},navlog:{fix:[{ident:'TOC',type:'ltlg',altitude_feet:29000,fuel_plan_onboard:2700,time_total:900},{ident:'TOD',type:'ltlg',altitude_feet:29000,fuel_plan_onboard:1500,distance:500,stage:'CRZ',oat_isa_dev:0,track_true:90,wind_dir:90,wind_spd:0,time_leg:5400,time_total:6300}]}};
const f6Fix=(ident,type,stage,altitude_feet,distance,time_leg)=>({ident,type,stage,altitude_feet,distance,time_leg,oat_isa_dev:0,track_true:90,wind_dir:90,wind_spd:0});
const f6Routes=importF6Routes({...raw,alternate:{icao_code:'KLAX',elevation:125},
  navlog:{fix:[raw.navlog.fix[0],f6Fix('KSFO','apt','DSC',5000,100,1200)]},
  alternate_navlog:{fix:[f6Fix('FIRST','wpt','CLB',5100,6,111),f6Fix('KLAX','apt','DSC',5000,12,240)]}});
const payload={ok:true,data:{...parseSimBrief(raw),rcp:projectRcpSidecar(raw),f6Routes}};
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
  let waypointArchive=null,waypointRevision=0;
  await page.route('**/rest/v1/rpc/starship_f6_waypoints_v1',async route=>{
    const p=route.request().postDataJSON().p;
    assert.equal(p.performanceGeneration,0);
    if(p.action==='read')return route.fulfill({json:{performanceGeneration:0,revision:waypointRevision,archive:waypointArchive}});
    assert.equal(p.action,'write');assert.equal(p.recordingF6,true);assert.equal(p.expectedRevision,waypointRevision);
    assert.equal(p.archive.events.length,waypointRevision+1);
    waypointRevision++;waypointArchive=p.archive;
    return route.fulfill({json:{performanceGeneration:0,revision:waypointRevision,archive:waypointArchive,saved:true}});
  });
  let historyRevision=0,confirmations=[],historyWrites=0,historyReads=0;
  await page.route('**/rest/v1/rpc/starship_f6_history_list_v1',route=>{
    const p=route.request().postDataJSON().p;
    const rows=waypointArchive&&p.tail===waypointArchive.input.registration?[{flightId:waypointArchive.flightId,revision:waypointRevision,updatedAt:new Date().toISOString(),legacySample:false}]:[];
    return route.fulfill({json:{book:'fixture',tail:p.tail,performanceGeneration:0,rows,nextCursor:null}});
  });
  await page.route('**/rest/v1/rpc/starship_f6_history_v2',route=>{
    const p=route.request().postDataJSON().p;
    assert.equal(p.flight,waypointArchive.flightId);
    if(p.action==='read'){historyReads++;assert.equal(Object.hasOwn(p,'performanceGeneration'),false);}
    else{
      assert.equal(p.recordingF6,true);assert.equal(p.expectedSourceRevision,waypointRevision);
      assert.equal(p.expectedHistoryRevision,historyRevision);historyRevision++;historyWrites++;
      confirmations=p.action==='clear'?[]:[{route:p.route,from_seq:p.from,to_seq:p.to,from_revision:p.fromRevision,to_revision:p.toRevision,revision:historyRevision,confirmation:p.confirmation}];
      if(p.action==='confirm'){assert.equal(p.confirmation.conditions.phase,'DESCENT');assert.equal(p.confirmation.phaseReplay.version,'F6_PHASE_EVIDENCE_V1');assert.equal(p.confirmation.conditions.elapsedSeconds,1200);}
    }
    return route.fulfill({json:{book:'fixture',performanceGeneration:0,revision:waypointRevision,archive:waypointArchive,historyRevision,confirmations,historyContractVersion:2,...(p.action==='read'?{}:{saved:true})}});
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
  await recording.locator('[data-record-module=f6][data-record-value=on]').click();
  await page.locator('#recording-confirm').click();
  await page.locator('#pilot-id').fill('123');
  await page.locator('#uplink').click();
  await page.locator('#led.valid').waitFor();
  await page.keyboard.press('F6');
  await page.locator('[data-perf-screen=waypoints]').waitFor();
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
  await page.locator('[data-perf-screen=waypoints]').waitFor();
  assert.equal(await page.locator('#wp-main-rows .wp-row').count(),2);
  assert.equal(await page.locator('#wp-alternate').isVisible(),false);
  await recordGeometry('#performance-view');
  await page.locator('#wp-anchor').fill('2500');await page.locator('#wp-save-anchor').click();
  assert.equal(await page.locator('#wp-main-rows .wp-row').first().locator('span').nth(1).textContent(),'2500');
  assert.equal(await page.locator('#wp-main-rows .wp-row button').first().textContent(),'—');
  await page.locator('#wp-save-actual:not([disabled])').waitFor();
  await page.locator('#wp-actual').fill('2400');await page.locator('#wp-save-actual').click();
  await page.waitForFunction(n=>document.querySelector('#wp-sync-status').textContent==='WAYPOINTS SAVED · REV '+n,1);
  assert.equal(await page.locator('#wp-main-rows .wp-row button').first().textContent(),'2400');
  assert.equal(await page.locator('#wp-main-rows .wp-row').first().locator('span').nth(1).textContent(),'2500');
  assert.ok(await page.locator('[data-wp-regime=RCP]').isDisabled());
  await page.locator('#wp-actual').fill('2300');await page.locator('#wp-save-actual').click();
  await page.waitForFunction(n=>document.querySelector('#wp-sync-status').textContent==='WAYPOINTS SAVED · REV '+n,2);
  assert.equal(await page.locator('#wp-main-rows .wp-row button').first().textContent(),'2300');
  await page.locator('#wp-main-rows .wp-row button').last().click();
  await page.locator('#wp-actual').fill('1800');await page.locator('#wp-save-actual').click();
  await page.waitForFunction(n=>document.querySelector('#wp-sync-status').textContent==='WAYPOINTS SAVED · REV '+n,3);
  const mainBefore=await page.locator('#wp-main-rows').innerText();
  await page.locator('#wp-toggle-alternate').click();await page.locator('#wp-alternate').waitFor();
  await recordGeometry('#performance-view');
  assert.ok(await page.locator('#wp-diversion-activate').isDisabled());
  await page.locator('#wp-diversion-distance').fill('6');await page.locator('#wp-diversion-time').fill('111');
  await page.locator('#wp-diversion-confirm').click();
  assert.ok(await page.locator('#wp-diversion-activate').isEnabled());
  await page.locator('#wp-diversion-time').fill('112');
  assert.ok(await page.locator('#wp-diversion-activate').isDisabled());
  await page.locator('#wp-diversion-time').fill('111');
  await page.locator('#wp-diversion-confirm').click();await page.locator('#wp-diversion-activate').click();
  await page.waitForFunction(()=>document.querySelector('#wp-sync-status').textContent==='WAYPOINTS SAVED · REV 4');
  assert.equal(await page.locator('#wp-diversion-activate').getAttribute('aria-pressed'),'true');
  assert.equal(await page.locator('#wp-main-rows').innerText(),mainBefore);
  assert.equal(await page.locator('#wp-alternate-rows .wp-row').first().locator('span').nth(1).textContent(),'—');
  assert.notEqual(await page.locator('#wp-alternate-rows .wp-row').first().locator('span').nth(2).textContent(),'—');
  await recordGeometry('#performance-view');
  await page.locator('#wp-toggle-alternate').click();
  assert.equal(await page.locator('#performance-view [data-perf-screen]').count(),1);
  assert.equal(await page.locator('#performance-view [data-flight-point]').count(),0);
  await recordGeometry('#performance-view');
  const f6Controls=page.locator('#performance-view [aria-label="F6 recording"]');
  await f6Controls.locator('[data-record-value=off]').click();
  assert.ok(await page.locator('#wp-save-actual').isDisabled());
  await page.locator('[data-f6-view=history]').click();
  await page.locator('#fh-load').click();
  await page.locator('#fh-flights button').first().click();
  await page.locator('#fh-intervals button').first().click();
  assert.ok(await page.locator('#fh-edit').isDisabled());assert.equal(historyWrites,0);
  const geometryHistory=async()=>{
    const result=await page.locator('#f6-history').evaluate(root=>{
      const visible=e=>e.getBoundingClientRect().width>0&&e.getBoundingClientRect().height>0;
      const controls=[...root.querySelectorAll('button,input')].filter(visible);
      return {overflow:root.scrollWidth>root.clientWidth+1,clipping:controls.filter(e=>e.tagName==='BUTTON'&&(e.scrollWidth>e.clientWidth+1||e.scrollHeight>e.clientHeight+1)).map(e=>e.textContent),
        tooSmall:controls.filter(e=>e.getBoundingClientRect().height<43).map(e=>e.id||e.textContent),native:[...root.querySelectorAll('select,input[type=checkbox]')].filter(visible).length};
    });
    assert.deepEqual(result,{overflow:false,clipping:[],tooSmall:[],native:0});
  };
  await geometryHistory();
  await f6Controls.locator('[data-record-value=on]').click();
  await page.locator('#fh-edit').click();
  await page.locator('[data-fh-phase=DESCENT]').click();
  await page.locator('[data-fh-ice=off]').click();
  for(const [kind,values] of Object.entries({field:{elapsedSeconds:1200,distanceNm:100,zeroFuelWeightLb:10600,startPressureAltitudeFt:29000,endPressureAltitudeFt:5000,meanIsaDeviationC:0,meanAlongTrackWindKt:0},bound:{fromFuelLb:5,toFuelLb:5,elapsedSeconds:1},extraBound:{startPressureAltitudeFt:50,endPressureAltitudeFt:50}})){
    for(const [key,value] of Object.entries(values))await page.locator('[data-fh-kind="'+kind+'"][data-fh-field="'+key+'"]').fill(String(value));
  }
  await geometryHistory();
  await page.locator('#fh-save').click();
  await page.waitForFunction(()=>document.querySelector('#fh-facts').textContent.includes('OBSERVATION ONLY'));
  assert.equal(historyWrites,1);assert.equal(await page.locator('#fh-evidence').isVisible(),false);
  await page.locator('#fh-edit').click();
  assert.equal(await page.locator('[data-fh-kind=field][data-fh-field=elapsedSeconds]').inputValue(),'1200');
  await page.locator('#fh-cancel').click();
  await f6Controls.locator('[data-record-value=off]').click();
  assert.ok(await page.locator('#fh-clear').isDisabled());
  await f6Controls.locator('[data-record-value=on]').click();
  await page.locator('#fh-clear').click();
  await page.waitForFunction(()=>document.querySelector('#fh-facts').textContent.includes('UNCONFIRMED'));
  assert.equal(historyWrites,2);
  await f6Controls.locator('[data-record-value=off]').click();
  const readsBefore=historyReads;
  await page.locator('[data-f6-view=waypoints]').click();
  await page.locator('[data-f6-view=history]').click();
  await page.waitForFunction(()=>document.querySelector('#fh-sync').textContent==='READY');
  assert.equal(historyReads,readsBefore+1);assert.equal(historyWrites,2);
  await page.locator('[data-f6-view=waypoints]').click();
  assert.equal(await page.locator('#wp-main-rows').innerText(),mainBefore);
  assert.equal(factors.MNOP,2.5);assert.equal(factors.RCP,-1.5);
  await page.keyboard.press('F5');
  await page.locator('#sl-flight-records').click();
  assert.ok(await page.locator('[data-flight-point=tod] [data-confirm-point]').isDisabled());
  await page.locator('#sl-flight-records-close').click();
  assert.ok(await page.locator('#sl-new').isDisabled());assert.ok(await page.locator('#sl-log-event').isDisabled());
  const f5Controls=page.locator('#logbook-view [aria-label="F5 recording"]');
  await f5Controls.locator('[data-record-value=on]').click();
  assert.ok(await page.locator('#sl-new').isEnabled());assert.ok(await page.locator('#sl-log-event').isEnabled());
  await recordGeometry('#logbook-view');
  await page.locator('#sl-new').click();await recordGeometry('#logbook-view');
  await page.locator('#sl-phase-key').click();await page.locator('#sl-catalog').waitFor();await recordGeometry('#logbook-view');
  await page.locator('#sl-catalog-back').click();
  await page.locator('#sl-postflight-open').click();await recordGeometry('#logbook-view');
  await page.locator('#sl-postflight-end').click();await page.locator('#sl-cancel').click();
  await page.locator('#sl-log-event').click();await recordGeometry('#logbook-view');
  await page.locator('#sl-event-category').click();await page.locator('#sl-catalog').waitFor();await recordGeometry('#logbook-view');
  await page.locator('#sl-catalog-back').click();await page.locator('#sl-event-cancel').click();
  await page.locator('#sl-aircraft').click();await page.waitForFunction(()=>document.querySelector('#sl-aircraft-message').textContent==='FLIGHT RECORDS LOADED');await recordGeometry('#logbook-view');
  await page.locator('#sl-aircraft-back').click();
  await page.locator('#sl-export').click();await recordGeometry('#logbook-view');await page.locator('#sl-export-back').click();
  await page.locator('#sl-sync').click();await recordGeometry('#logbook-view');
  // Private paired books intentionally hide the legacy email control.
  assert.equal(await page.locator('#sl-legacy-toggle').isVisible(),false);
  await page.locator('#sl-sync-back').click();
  for(const view of ['history','events','flight']){await page.locator('#logbook-view nav [data-view='+view+']').click();await recordGeometry('#logbook-view');}
  await page.locator('#sl-flight-records').click();
  await page.locator('[data-flight-point=tod] [data-confirm-point]:not([disabled])').waitFor();
  assert.equal(await page.locator('#sl-flight-records-dialog [data-perf-page=start]').first().isVisible(),false);
  await page.locator('#sl-flight-records-dialog nav [data-perf-page=history]').click();
  await page.waitForFunction(()=>document.querySelector('#perf-factors').textContent.includes('RCP -1.5%'));
  await page.locator('[data-perf-history-regime=RCP]').click();
  await page.waitForFunction(()=>document.querySelector('#perf-suggestion').textContent.includes('RCP ACTIVE -1.5%'));
  assert.equal(await page.locator('#perf-apply').isVisible(),false);
  await page.locator('#sl-flight-records-close').click();
  await page.keyboard.press('F6');
  await f6Controls.locator('[data-record-value=on]').click();
  await page.locator('#wp-save-actual:not([disabled])').waitFor();
  await page.keyboard.press('F5');
  await f5Controls.locator('[data-record-value=off]').click();
  assert.ok(await page.locator('#sl-log-event').isDisabled());
  await page.keyboard.press('F2');
  await page.locator('#select-rcp').click();
  await page.waitForFunction(()=>document.querySelector('#rcp-factor').textContent==='-1.5%');
  await page.keyboard.press('F6');
  await page.locator('[data-perf-screen=waypoints]').waitFor();
  assert.equal(saved.length,0);
  await page.keyboard.press('F5');
  await page.locator('#sl-flight-records').click();
  await page.locator('#sl-flight-records-dialog nav [data-perf-page=history]').click();
  await page.locator('[data-perf-history-regime=RCP]').click();
  await page.locator('#perf-master-reset').click();
  await page.locator('#perf-master-confirm').click();
  await page.waitForFunction(()=>document.querySelector('#perf-factors').textContent.includes('RCP 0.0%'));
  assert.equal(factors.MNOP,2.5);assert.equal(saved.length,0);
  await page.locator('#sl-flight-records-close').click();
  await page.locator('#sl-maintenance').click();
  const amm=page.locator('#sl-maintenance-content');
  await amm.locator('.amm-values tr').filter({hasText:'TOTAL AIRFRAME TIME'}).getByText('1:30 H',{exact:true}).waitFor();
  await amm.locator('.amm-values tr').filter({hasText:'AIRCRAFT BASELINE'}).getByText('0:00 H',{exact:true}).waitFor();
  assert.equal(getAircraft('N2000T').revision,1);
  assert.equal(getAircraft('N2000T').state.baseline.offsetMinutes,0);
  await amm.getByRole('button',{name:'AIRCRAFT BASELINE'}).click();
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
  await keyboard.locator('[data-key-action=clear]').click();
  for(const digit of '10099')await keyboard.locator('[data-key="'+digit+'"]').click();
  await keyboard.locator('[data-key-action=enter]').click();
  await keyboard.getByText('COMPLETE THE ENTRY').waitFor();
  await keyboard.locator('[data-key-action=clear]').click();
  for(const digit of '10000')await keyboard.locator('[data-key="'+digit+'"]').click();
  await keyboard.locator('[data-key-action=enter]').click();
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
  await amm.getByRole('group',{name:'FIRST A AFTER MANUFACTURE PENDING?',exact:false}).getByRole('button',{name:'YES',exact:true}).click();
  await duration.fill('10099');
  await amm.getByRole('button',{name:'SAVE',exact:true}).click();
  await amm.getByText('INVALID ENTRY · CURRENT TOTAL HOURS HH:MM',{exact:false}).waitFor();
  assert.equal(getAircraft('N2000T').revision,1);
  await duration.fill('100:00');
  await amm.getByLabel('BASELINE SOURCE / RECONCILIATION NOTE').fill('FIXTURE');
  await amm.getByRole('button',{name:'SAVE',exact:true}).click();
  await amm.locator('.amm-values tr').filter({hasText:'TOTAL AIRFRAME TIME'}).getByText('100:00 H',{exact:true}).waitFor();
  await amm.getByRole('button',{name:'PERFORM INSPECTION'}).click();
  await geometry();
  for(const item of await amm.locator('[data-task]').all())await item.click();
  await amm.getByRole('button',{name:'SAVE',exact:true}).click();
  await amm.locator('[data-check=A]').getByText('200:00',{exact:true}).waitFor();
  assert.equal(getAircraft('N2000T').revision,3);assert.equal(getAircraft('N2000T').state.baseline.lastNominal.A,6000);
  await amm.getByRole('button',{name:'MAINTENANCE HISTORY'}).click();
  await amm.getByText('INSPECTION',{exact:false}).last().waitFor();
  await amm.getByRole('group',{name:'Aircraft registration'}).getByRole('button',{name:'PS-MBB',exact:true}).click();
  await amm.locator('.amm-values tr').filter({hasText:'TOTAL AIRFRAME TIME'}).getByText('0:00 H',{exact:true}).waitFor();
  assert.equal(getAircraft('PS-MBB').revision,1);
  assert.equal(getAircraft('PS-MBB').state.baseline.offsetMinutes,0);
  await amm.getByRole('group',{name:'Aircraft registration'}).getByRole('button',{name:'N2000T',exact:true}).click();
  await amm.locator('.amm-values tr').filter({hasText:'TOTAL AIRFRAME TIME'}).getByText('100:00 H',{exact:true}).waitFor();
  assert.equal(getAircraft('N2000T').revision,3);
  await geometry();
  await amm.getByRole('button',{name:'CALENDAR ITEMS',exact:true}).click();await geometry();
  const calendarButtons=amm.locator('.amm-calendar-record .amm-toggle');
  for(const b of await calendarButtons.all())await b.click();
  await geometry();
  for(const b of await calendarButtons.all())await b.click();
  await amm.getByRole('button',{name:'SERVICE BULLETINS',exact:true}).click();await geometry();
  await amm.getByRole('button',{name:'OVERVIEW',exact:true}).click();await geometry();
  await page.keyboard.press('F3');
  await page.locator('#sl-maintenance-page').waitFor({state:'hidden'});
  assert.deepEqual(errors,[]);
  await context.close();
  console.log('F5/F6 terminal and AMM geometry passed',viewport);
 }
}finally{await browser.close();await new Promise(ok=>server.close(ok));}
