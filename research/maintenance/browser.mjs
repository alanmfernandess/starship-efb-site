import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname } from 'node:path';
import assert from 'node:assert/strict';
import { parseSimBrief } from '../../supabase/functions/simbrief-uplink/simbrief.mjs';
import { projectRcpSidecar } from '../../supabase/functions/simbrief-uplink/rcp-entry.mjs';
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
 for(const viewport of [{width:1100,height:930},{width:390,height:844}]){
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
    if(p.action==='phase-read')return route.fulfill({json:{points,performanceGeneration:0}});
    if(p.action==='read')return route.fulfill({json:response(p.regime??'MNOP')});
    if(p.action==='save'){saved.push({id:p.id,captured_at:new Date().toISOString(),sample:p.sample});return route.fulfill({json:response(p.regime)});}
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
  await recording.locator('[data-record-module=f6][data-record-value=on]').click();
  await page.locator('#recording-confirm').click();
  await page.locator('#pilot-id').fill('123');
  await page.locator('#uplink').click();
  await page.locator('#led.valid').waitFor();
  await page.keyboard.press('F6');
  await page.locator('#perf-rcp-lock').waitFor({state:'hidden'});
  await page.locator('nav [data-perf-page=history]').click();
  await page.waitForFunction(()=>document.querySelector('#perf-factors').textContent.includes('RCP -1.5%'));
  await page.locator('[data-perf-history-regime=RCP]').click();
  await page.waitForFunction(()=>document.querySelector('#perf-suggestion').textContent.includes('RCP ACTIVE -1.5%'));
  await page.keyboard.press('F2');
  await page.locator('#select-rcp').click();
  await page.waitForFunction(()=>document.querySelector('#rcp-factor').textContent==='-1.5%');
  await page.keyboard.press('F6');
  await page.locator('nav [data-perf-page=start]').click();
  await page.locator('[data-perf-regime=RCP]').click();
  for(const [name,value] of Object.entries({start:'23:30',startFuel:'2000',level:'290',isa:'0',rpm:'1600',torque:'70'}))
    await page.locator('[name='+name+']').fill(value);
  await page.locator('[data-perf-screen=start] [data-perf-page=end]').click();
  await page.locator('[name=end]').fill('00:00');
  await page.locator('[name=endFuel]').fill('1625');
  await page.locator('#perf-stable').click();
  await page.locator('[data-perf-screen=end] [data-perf-page=review]').click();
  await page.locator('#perf-save:not([disabled])').waitFor();
  await page.locator('#perf-save').click();
  await page.waitForFunction(()=>document.querySelector('#perf-message').textContent==='SAMPLE SAVED TO DATABASE');
  assert.equal(saved.length,1);assert.equal(saved[0].sample.regime,'RCP');assert.equal(saved[0].sample.regimeConfirmed,true);
  assert.equal(saved[0].sample.factor,-1.5);
  await page.locator('nav [data-perf-page=history]').click();
  await page.locator('[data-perf-history-regime=RCP]').click();
  await page.waitForFunction(()=>document.querySelector('#perf-suggestion').textContent.includes('RCP ACTIVE -1.5%'));
  await page.locator('#perf-master-reset').click();
  await page.locator('#perf-master-confirm').click();
  await page.waitForFunction(()=>document.querySelector('#perf-factors').textContent.includes('RCP 0.0%'));
  assert.equal(factors.MNOP,2.5);assert.equal(saved.length,1);
  await page.keyboard.press('F5');
  await page.locator('#sl-maintenance').click();
  const amm=page.locator('#sl-maintenance-content');
  await amm.getByText('TOTAL AIRFRAME TIME · 1:30 H').waitFor();
  await amm.getByText('AIRCRAFT BASELINE · 0:00 H').waitFor();
  assert.equal(getAircraft('N2000T').revision,1);
  assert.equal(getAircraft('N2000T').state.baseline.offsetMinutes,0);
  await amm.getByRole('button',{name:'AIRCRAFT BASELINE'}).click();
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
  await amm.getByLabel('FIRST A AFTER MANUFACTURE PENDING?',{exact:false}).selectOption('YES');
  await duration.fill('10099');
  await amm.getByRole('button',{name:'SAVE',exact:true}).click();
  await amm.getByText('INVALID ENTRY · CURRENT TOTAL HOURS HH:MM',{exact:false}).waitFor();
  assert.equal(getAircraft('N2000T').revision,1);
  await duration.fill('100:00');
  await amm.getByLabel('BASELINE SOURCE / RECONCILIATION NOTE').fill('FIXTURE');
  await amm.getByRole('button',{name:'SAVE',exact:true}).click();
  await amm.getByText('TOTAL AIRFRAME TIME · 100:00 H').waitFor();
  await amm.getByRole('button',{name:'PERFORM INSPECTION'}).click();
  for(const item of await amm.locator('[data-task]').all())await item.check();
  await amm.getByRole('button',{name:'SAVE',exact:true}).click();
  await amm.getByText('CHECK A · 200:00 H',{exact:false}).waitFor();
  assert.equal(getAircraft('N2000T').revision,3);assert.equal(getAircraft('N2000T').state.baseline.lastNominal.A,6000);
  await amm.getByRole('button',{name:'MAINTENANCE HISTORY'}).click();
  await amm.getByText('INSPECTION',{exact:false}).last().waitFor();
  await amm.getByRole('combobox',{name:'Aircraft registration'}).selectOption('PS-MBB');
  await amm.getByText('TOTAL AIRFRAME TIME · 0:00 H').waitFor();
  assert.equal(getAircraft('PS-MBB').revision,1);
  assert.equal(getAircraft('PS-MBB').state.baseline.offsetMinutes,0);
  await amm.getByRole('combobox',{name:'Aircraft registration'}).selectOption('N2000T');
  await amm.getByText('TOTAL AIRFRAME TIME · 100:00 H').waitFor();
  assert.equal(getAircraft('N2000T').revision,3);
  await page.keyboard.press('F3');
  await page.locator('#sl-maintenance-page').waitFor({state:'hidden'});
  assert.deepEqual(errors,[]);
  await context.close();
  console.log('Dual-regime browser passed',viewport);
 }
}finally{await browser.close();await new Promise(ok=>server.close(ok));}
