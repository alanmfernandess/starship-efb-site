import { chromium } from 'playwright';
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
const browser=await chromium.launch({headless:true});
try {
  for(const viewport of [{width:1100,height:930},{width:390,height:844},{width:844,height:390},{width:768,height:1024},{width:1024,height:768},{width:320,height:568}]){
    const context=await browser.newContext({viewport,reducedMotion:'reduce',serviceWorkers:'block'});
    const page=await context.newPage();
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    await page.goto('http://127.0.0.1:'+server.address().port+'/');
    await page.locator('#startup').waitFor({state:'hidden'});
    await page.locator('#recording-confirm').click();
    const geometry=await page.evaluate(()=>{
      const app=document.querySelector('.app'),glass=document.querySelector('.crt-glass');
      const g=getComputedStyle(glass),r=glass.getBoundingClientRect();
      const phase=[...document.querySelectorAll('.phase-control')].map(e=>{
        const b=e.getBoundingClientRect();const hit=document.elementFromPoint(b.x+b.width/2,b.y+b.height/2);
        return e===hit||e.contains(hit);
      });
      return {glass:[r.x,r.y,r.width,r.height],pointer:g.pointerEvents,appFilter:getComputedStyle(app).filter,rasterFilter:getComputedStyle(app,'::before').filter,bootFilter:getComputedStyle(document.querySelector('#startup'),'::before').filter,phase,scale:document.querySelector('#crt-glass-curve feDisplacementMap').getAttribute('scale'),motion:getComputedStyle(app,'::after').display};
    });
    assert.deepEqual(geometry.glass,[0,0,viewport.width,viewport.height]);
    assert.equal(geometry.pointer,'none');assert.equal(geometry.appFilter,'none');assert.equal(geometry.scale,'.09');
    assert.match(geometry.rasterFilter,/crt-glass-curve/);assert.match(geometry.bootFilter,/crt-glass-curve/);
    assert.ok(geometry.phase.every(Boolean));assert.equal(geometry.motion,'none');
    for(const phase of ['cruise','landing','mmel','logbook','performance','takeoff']){
      await page.locator('[data-phase="'+phase+'"]').click();
      assert.equal(await page.locator('[data-phase="'+phase+'"]').getAttribute('aria-pressed'),'true');
    }
    await page.locator('#pilot-id').click();
    await page.locator('#pilot-id').fill('123');
    assert.equal(await page.locator('#pilot-id').inputValue(),'123');
    assert.deepEqual(errors,[]);
    // Render a separate probe through the same SVG filter to verify actual curvature, not just CSS.
    if(viewport.width===1100){
      await page.evaluate(()=>{
        const p=document.createElement('div');p.id='crt-probe';p.style.cssText='position:fixed;z-index:100;left:0;top:0;width:400px;height:300px;background:linear-gradient(to bottom,#000 0 74px,#fff 74px 77px,#000 77px 100%);filter:url(#crt-glass-curve)';document.body.append(p);
      });
      const png=await page.locator('#crt-probe').screenshot();
      const ys=await page.evaluate(async data=>{
        const image=new Image();image.src='data:image/png;base64,'+data;await image.decode();
        const canvas=document.createElement('canvas');canvas.width=image.width;canvas.height=image.height;
        const c=canvas.getContext('2d');c.drawImage(image,0,0);
        return [45,200,355].map(x=>{let max=-1,at=-1;for(let y=60;y<100;y++){const p=c.getImageData(x,y,1,1).data;if(p[0]>max){max=p[0];at=y;}}return {at,max};});
      },png.toString('base64'));
      assert.ok(ys.every(v=>v.max>100),JSON.stringify(ys));
      assert.ok(Math.abs(ys[0].at-ys[1].at)>=2&&Math.abs(ys[2].at-ys[1].at)>=2,JSON.stringify(ys));
      console.log('Rendered radial raster verified',ys);
    }
    console.log('CRT optical curvature and interaction passed',viewport);
    await context.close();
  }
} finally {await browser.close();server.close();}
