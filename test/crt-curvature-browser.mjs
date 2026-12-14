import { chromium, webkit } from 'playwright';
import { sourcePoint,visualPoint } from '../data-card/crt-geometry.js';
import { crtClick } from './crt-click.mjs';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname } from 'node:path';
import assert from 'node:assert/strict';
const root=resolve('data-card'), mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.woff':'font/woff','.png':'image/png','.wav':'audio/wav'};
const server=createServer(async(req,res)=>{
  try {
    const pathname=new URL(req.url,'http://localhost').pathname,file=resolve(root,'.'+(pathname==='/'?'/index.html':pathname));
    if(!file.startsWith(root+'/')){res.writeHead(403).end();return;}
    res.setHeader('Content-Type',mime[extname(file)]??'application/octet-stream');res.end(await readFile(file));
  }catch{res.writeHead(404).end();}
});
await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
const engine=process.env.CRT_BROWSER==='webkit'?webkit:chromium;
const browser=await engine.launch({headless:true});
try {
 for(const viewport of [{width:1100,height:930},{width:390,height:844},{width:844,height:390},{width:768,height:1024},{width:1024,height:768},{width:320,height:568}]){
  const context=await browser.newContext({viewport,reducedMotion:'reduce',serviceWorkers:'block',hasTouch:true});
  const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:'+server.address().port+'/');
  await page.locator('#startup').waitFor({state:'hidden'});
  await crtClick(page.locator('#recording-confirm'));
  const curved=viewport.width>=1000||(viewport.width>=600&&viewport.height>=600);
  const state=await page.evaluate(curved=>{
    const app=document.querySelector('.app'),glass=document.querySelector('.crt-glass');
    const r=glass.getBoundingClientRect();
    return {glass:[r.x,r.y,r.width,r.height],glassDisplay:getComputedStyle(glass).display,pointer:getComputedStyle(glass).pointerEvents,appFilter:getComputedStyle(app).filter,bootFilter:getComputedStyle(document.querySelector('#startup')).filter,rasterFilter:getComputedStyle(app,'::before').filter,scale:document.querySelector('#crt-glass-curve feDisplacementMap').getAttribute('scale'),motion:getComputedStyle(app,'::after').display};
  },curved);
  assert.deepEqual(state.glass,curved?[0,0,viewport.width,viewport.height]:[0,0,0,0]);assert.equal(state.pointer,'none');
  assert.equal(state.glassDisplay,curved?'block':'none');
  assert.equal(state.appFilter.includes('crt-glass-curve'),curved);assert.equal(state.bootFilter.includes('crt-glass-curve'),curved);
  assert.equal(state.rasterFilter,'none');assert.equal(state.scale,'.09');assert.equal(state.motion,'none');
  for(const phase of ['cruise','landing','mmel','logbook','performance','takeoff']){
    await crtClick(page.locator('[data-phase="'+phase+'"]'));
    assert.equal(await page.locator('[data-phase="'+phase+'"]').getAttribute('aria-pressed'),'true');
  }
  if(curved){
    // Real mouse/touch on displaced adjacent controls, including a point where
    // native hit testing alone would select a different element.
    const probe=await page.evaluate(()=>{
      const app=document.querySelector('.app'),r=app.getBoundingClientRect();
      const holder=document.createElement('div');holder.id='crt-hit-probe';holder.style.cssText='position:absolute;inset:0;z-index:70;pointer-events:none';
      for(let i=0;i<2;i++){
        const b=document.createElement('button');b.id='crt-hit-'+i;b.type='button';b.textContent=String(i);
        b.style.cssText='position:absolute;pointer-events:auto;left:'+(6+i*44)+'px;top:6px;width:44px;height:44px;background:#396b40';
        b.addEventListener('click',()=>{holder.dataset.hits=(holder.dataset.hits||'')+i;});holder.append(b);
      }
      app.append(holder);
      return {left:r.left,top:r.top,width:r.width,height:r.height};
    });
    const p=visualPoint(probe.left+28,probe.top+28,probe);
    const q=visualPoint(probe.left+72,probe.top+28,probe);
    await page.mouse.click(p.x,p.y);
    await page.touchscreen.tap(q.x,q.y);
    assert.equal(await page.locator('#crt-hit-probe').getAttribute('data-hits'),'01');
    await page.locator('#crt-hit-probe').evaluate(e=>e.remove());
  }

  // Touch input must open the existing virtual keyboard and commit to the
  // intended original field through the distorted modal.
  const id=page.locator('#pilot-id');
  await id.scrollIntoViewIfNeeded();
  const field=await id.evaluate(e=>{const b=e.getBoundingClientRect(),r=e.closest('.app').getBoundingClientRect();return {x:b.x+b.width/2,y:b.y+b.height/2,rect:{left:r.left,top:r.top,width:r.width,height:r.height}};});
  const tap=visualPoint(field.x,field.y,field.rect);
  await page.touchscreen.tap(tap.x,tap.y);
  const keyboard=page.locator('#terminal-keyboard');
  await keyboard.waitFor({state:'visible'});
  for(const key of '123')await crtClick(keyboard.locator('[data-key="'+key+'"]'));
  await crtClick(keyboard.locator('[data-key-action=enter]'));
  assert.equal(await id.inputValue(),'123');
  assert.deepEqual(errors,[]);
  // Probe the actual app raster, not a separate element with a test-only filter.
  if(viewport.width===1100){
    await page.evaluate(()=>{
      const el=document.createElement('div');el.id='crt-pixel-probe';
      el.style.cssText='position:absolute;inset:0;z-index:80;pointer-events:none;background:linear-gradient(to bottom,#000 0 180px,#fff 180px 184px,#000 184px 100%)';
      document.querySelector('.app').append(el);
    });
    const png=await page.screenshot();
    const peaks=await page.evaluate(async data=>{
      const image=new Image();image.src='data:image/png;base64,'+data;await image.decode();
      const c=document.createElement('canvas');c.width=image.width;c.height=image.height;const ctx=c.getContext('2d');ctx.drawImage(image,0,0);
      return [165,550,935].map(x=>{let max=-1,at=-1;for(let y=170;y<240;y++){const v=ctx.getImageData(x,y,1,1).data[0];if(v>max){max=v;at=y;}}return {at,max};});
    },png.toString('base64'));
    assert.ok(peaks.every(v=>v.max>150),JSON.stringify(peaks));
    assert.ok(peaks[0].at-peaks[1].at>=3&&peaks[2].at-peaks[1].at>=3,JSON.stringify(peaks));
    console.log('Actual full app raster curved',peaks);
    await page.locator('#crt-pixel-probe').evaluate(e=>e.remove());
  }
  console.log('Full CRT raster and trusted input passed',engine.name(),viewport);
  await context.close();
 }
} finally {await browser.close();server.close();}
