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
  for(const viewport of [{width:1440,height:900},{width:1100,height:930},{width:390,height:844},{width:844,height:390},{width:768,height:1024},{width:1024,height:768},{width:320,height:568}]){
    const context=await browser.newContext({viewport,reducedMotion:'reduce',serviceWorkers:'block'});
    const page=await context.newPage();
    await page.goto('http://127.0.0.1:'+server.address().port+'/');
    await page.evaluate(()=>document.fonts.ready);
    const result=await page.evaluate(()=>{
      const expected=getComputedStyle(document.querySelector('#origin-metar')).fontSize;
      const nodes=[document.body,...document.body.querySelectorAll('*')];
      return {expected,bad:nodes.filter(e=>getComputedStyle(e).fontSize!==expected).map(e=>[e.tagName,e.id,getComputedStyle(e).fontSize])};
    });
    assert.equal(result.expected,viewport.width<=840?'16px':'20px');
    assert.deepEqual(result.bad,[]);
    console.log('METAR font uniformity passed',viewport,result.expected);
    await context.close();
  }
} finally {await browser.close();server.close();}
