import {chromium, devices} from 'playwright';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
const server=spawn('python3',['-m','http.server','8765','--bind','127.0.0.1','--directory','_site'],{stdio:'ignore'});
const origin='http://127.0.0.1:8765';
let browser;
try{
 for(let i=0;i<100;i++){try{if((await fetch(origin+'/data-card/')).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch();
 for(const [label,options] of [['desktop',{viewport:{width:1440,height:1000}}],['mobile',devices['iPhone 13']]]){
  const context=await browser.newContext({...options,reducedMotion:'reduce',serviceWorkers:'block'});
  await context.route(/^https?:\/\/(?!127\.0\.0\.1:8765(?:\/|$))/,r=>r.abort('blockedbyclient'));
  const page=await context.newPage();
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(origin+'/data-card/');
  await page.locator('#startup').waitFor({state:'hidden'});
  await page.locator('[data-phase="cruise"]').click();
  assert.equal(await page.locator('#cruise-view').isVisible(),true);
  assert.equal(await page.locator('#cruise-title + span').textContent(),'MNOP');
  const keys=await page.evaluate(()=>Object.fromEntries(Object.entries(localStorage)));
  const entry=page.locator('#cruise-rcp-entry');
  assert.ok(await entry.isVisible());
  const popupPromise=page.waitForEvent('popup');
  await entry.click();
  const popup=await popupPromise;
  popup.on('pageerror',e=>errors.push(e.message));
  await popup.waitForLoadState('domcontentloaded');
  await popup.locator('#startup').waitFor({state:'hidden'});
  assert.equal(popup.url(),origin+'/rcp-test/#cruise');
  assert.equal(await popup.locator('#cruise-view').isVisible(),true);
  assert.equal(await popup.locator('[data-phase="logbook"]').isDisabled(),true);
  assert.equal(await popup.locator('[data-phase="performance"]').isDisabled(),true);
  await popup.locator('#uplink').click();
  await popup.waitForFunction(()=>document.querySelector('#led').classList.contains('valid'));
  await popup.locator('#cruise-mode-rcp + span').click();
  assert.equal(await popup.locator('#cruise-active-mode').textContent(),'RCP');
  assert.equal(await popup.locator('#cruise-rpm').textContent(),'1600 RPM');
  assert.equal(await popup.locator('#cruise-arrival').textContent(),await popup.locator('#compare-rcp-arrival').textContent());
  assert.equal(await popup.locator('#rcp-return').getAttribute('href'),'../data-card/');
  assert.equal(await page.locator('#cruise-title + span').textContent(),'MNOP');
  assert.deepEqual(await page.evaluate(()=>Object.fromEntries(Object.entries(localStorage))),keys);
  assert.deepEqual(errors,[]);
  console.log('F2 ENTRY',label,'PASS: opens isolated RCP F2, actual selection, MNOP and private storage unchanged');
  await context.close();
 }
}finally{await browser?.close();server.kill();await once(server,'exit');}
