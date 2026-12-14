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
  const bootContext=await browser.newContext({viewport:{width:1100,height:930},reducedMotion:'no-preference',serviceWorkers:'block'});
  const bootPage=await bootContext.newPage();
  await bootPage.goto('http://127.0.0.1:'+server.address().port+'/');
  const inner=bootPage.locator('#startup .startup-inner:not([hidden])');
  await inner.waitFor({state:'visible',timeout:5000});
  const warm=await inner.evaluate(el=>({
    name:getComputedStyle(el).animationName,
    duration:getComputedStyle(el).animationDuration,
    filter:getComputedStyle(el).filter
  }));
  assert.equal(warm.name,'startup-warm','boot uses the CRT warm-up animation');
  assert.ok(parseFloat(warm.duration)>=3.8,'warm-up remains a brief part of the existing boot');
  assert.match(warm.filter,/blur\(/,'boot begins softly out of focus');
  await bootContext.close();

  for(const viewport of [{width:1100,height:930},{width:390,height:844},{width:844,height:390},{width:768,height:1024},{width:1024,height:768},{width:320,height:568}]){
    const context=await browser.newContext({viewport,reducedMotion:'reduce',serviceWorkers:'block'});
    const page=await context.newPage(),errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.goto('http://127.0.0.1:'+server.address().port+'/');
    await page.locator('#startup').waitFor({state:'hidden'});
    await page.locator('#recording-confirm').click();
    const visual=await page.evaluate(()=>{
      const app=document.querySelector('.app'),main=document.querySelector('main');
      const heading=document.querySelector('#rwy-plot-title');
      const overlay=getComputedStyle(app,'::before').backgroundImage;
      const css=[...document.styleSheets].map(sheet=>{try{return [...sheet.cssRules].map(rule=>rule.cssText).join('\n')}catch{return ''}}).join('\n');
      return {
        radius:parseFloat(getComputedStyle(app).borderTopLeftRadius),
        filter:getComputedStyle(app).filter,
        transform:getComputedStyle(app).transform,
        halo:getComputedStyle(heading).textShadow,
        rasterLayers:(overlay.match(/repeating-linear-gradient/g)||[]).length,
        hasSyncKeyframe:css.includes('@keyframes crt-sync-settle'),
        reducedMotion:matchMedia('(prefers-reduced-motion: reduce)').matches,
        oldFrameAnimation:css.match(/::view-transition-old\(starship-display\)\s*\{[^}]+\}/)?.[0]??'',
        reducedMotionOverride:css.includes('animation: none !important')
      };
    });
    assert.equal(visual.radius,0,'CRT stays flat at every viewport');
    assert.equal(visual.filter,'none','no geometric distortion is applied');
    assert.equal(visual.transform,'none','operational controls and raster do not move');
    assert.ok(visual.halo.split(',').length>=2,'beam bloom has a sharp core and a visible soft halo');
    assert.ok(visual.rasterLayers>=3,'raster uses both scanlines and gentle intensity bands');
    assert.equal(visual.hasSyncKeyframe,true,'brief sync-settle keyframe is present');
    assert.match(visual.oldFrameAnimation,/crt-sync-settle/,'sync settle is confined to the outgoing transition frame');
    assert.equal(visual.reducedMotion,true);
    assert.equal(visual.reducedMotionOverride,true,'reduced motion cancels transition animations');

    await page.evaluate(()=>{
      const nativeMatch=window.matchMedia.bind(window);
      window.__nativeMatchMedia=nativeMatch;
      window.__crtTransitionCount=0;
      window.matchMedia=query=>query==='(prefers-reduced-motion: reduce)'
        ? nativeMatch('(prefers-reduced-motion: no-preference)') : nativeMatch(query);
      if(typeof document.startViewTransition==='function'){
        const nativeStart=document.startViewTransition.bind(document);
        document.startViewTransition=(callback,options)=>{
          window.__crtTransitionCount++;
          return nativeStart(callback,options);
        };
      }
    });
    if(await page.evaluate(()=>typeof document.startViewTransition==='function')){
      await page.locator('.phase-control[data-phase=cruise]').click();
      await page.locator('.phase-control[data-phase=cruise][aria-pressed=true]').waitFor();
      assert.equal(await page.evaluate(()=>window.__crtTransitionCount),1,'module change starts one short transition');
      await page.evaluate(()=>{window.matchMedia=query=>query==='(prefers-reduced-motion: reduce)'
        ? window.__nativeMatchMedia('(prefers-reduced-motion: reduce)') : window.__nativeMatchMedia(query)});
      await page.locator('.phase-control[data-phase=takeoff]').click();
      await page.locator('.phase-control[data-phase=takeoff][aria-pressed=true]').waitFor();
      assert.equal(await page.evaluate(()=>window.__crtTransitionCount),1,'reduced-motion preference disables persistence and sync settle');
    }
    assert.deepEqual(errors,[]);
    console.log('CRT immersion effects passed',viewport);
    await context.close();
  }
}finally{
  await browser.close();
  server.close();
}
