import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname } from 'node:path';
import assert from 'node:assert/strict';

const root=resolve('data-card');
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.webmanifest':'application/manifest+json','.woff':'font/woff','.woff2':'font/woff2','.png':'image/png','.wav':'audio/wav','.pdf':'application/pdf'};
const server=createServer(async(req,res)=>{
  try{
    const pathname=new URL(req.url,'http://localhost').pathname;
    const file=resolve(root,'.'+(pathname==='/'?'/index.html':pathname));
    if(!file.startsWith(root+'/')){res.writeHead(403).end();return;}
    res.setHeader('Content-Type',mime[extname(file)]??'application/octet-stream');
    res.end(await readFile(file));
  }catch{res.writeHead(404).end();}
});
await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
const browser=await chromium.launch({headless:true});
try{
  for(const viewport of [{width:1100,height:930},{width:390,height:844},{width:844,height:390},{width:768,height:1024},{width:1024,height:768},{width:320,height:568}]){
    const context=await browser.newContext({viewport,reducedMotion:'reduce',serviceWorkers:'block'});
    const page=await context.newPage(),errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.goto('http://127.0.0.1:'+server.address().port+'/');
    await page.locator('#startup').waitFor({state:'hidden'});
    await page.locator('#recording-confirm').click();
    const styles=await page.evaluate(()=>{
      const app=document.querySelector('.app'),main=document.querySelector('main'),heading=document.querySelector('h2');
      return {
        radius:parseFloat(getComputedStyle(app).borderTopLeftRadius),
        filter:getComputedStyle(app).filter,
        hasCurveFilter:!!document.querySelector('#crt-glass-curve'),
        hasGlassOverlay:!!document.querySelector('.crt-glass'),
        transitionName:getComputedStyle(main).viewTransitionName,
        halo:getComputedStyle(heading).textShadow,
        edge:getComputedStyle(app,'::before').backgroundImage
      };
    });
    assert.equal(styles.radius,0,'screen geometry stays flat on every viewport');
    assert.equal(styles.filter,'none','CRT raster has no geometric distortion');
    assert.equal(styles.hasCurveFilter,false,'curvature SVG filter is absent');
    assert.equal(styles.hasGlassOverlay,false,'curved glass overlay is absent');
    assert.equal(styles.transitionName,'starship-display');
    assert.notEqual(styles.halo,'none');
    assert.match(styles.edge,/radial-gradient/);

    if(viewport.width===1100){
      await page.evaluate(()=>{
        window.__crtTransitionCount=0;
        const native=document.startViewTransition.bind(document);
        document.startViewTransition=function(callback,options){
          window.__crtTransitionCount++;
          return native(callback,options);
        };
      });
      await page.locator('.phase-control[data-phase=cruise]').click();
      await page.locator('.phase-control[data-phase=cruise][aria-pressed=true]').waitFor();
      assert.equal(await page.evaluate(()=>window.__crtTransitionCount),0,'reduced motion must bypass persistence');
      await page.evaluate(()=>{
        const native=window.matchMedia.bind(window);
        window.matchMedia=query=>query==='(prefers-reduced-motion: reduce)'
          ? native('(prefers-reduced-motion: no-preference)') : native(query);
      });
      await page.locator('.phase-control[data-phase=takeoff]').click();
      await page.locator('.phase-control[data-phase=takeoff][aria-pressed=true]').waitFor();
      assert.equal(await page.evaluate(()=>window.__crtTransitionCount),1,'module switch should use the CRT persistence transition');
      await page.waitForTimeout(260);
      assert.deepEqual(errors,[]);
    }
    console.log('CRT phosphor effects passed',viewport);
    await context.close();
  }
}finally{
  await browser.close();
  server.close();
}
