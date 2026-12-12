import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {request} from 'node:http';
import {once} from 'node:events';
const remote='https://rcp-test-space-8765.app.github.dev';
const local='http://127.0.0.1:8765';
const server=spawn(process.execPath,['scripts/rcp-simulator.mjs'],{stdio:'inherit',env:{...process.env,CODESPACES:'true',CODESPACE_NAME:'rcp-test-space',GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN:'app.github.dev'}});
function req(path,method='GET',headers={},body){
 return new Promise((resolve,reject)=>{
  const r=request(local+path,{method,headers},res=>{
   let s='';res.setEncoding('utf8');res.on('data',x=>s+=x);res.on('end',()=>resolve({status:res.statusCode,body:s,headers:res.headers}));
  });r.on('error',reject);r.end(body);
 });
}
try{
 let up=false;
 for(let i=0;i<100;i++){try{up=(await req('/data-card/')).status===200;if(up)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 assert.ok(up);
 const host=new URL(remote).host;
 const page=await req('/data-card/','GET',{Host:host});
 assert.equal(page.status,200);assert.ok(page.body.includes('content="'+remote+'"'));
 assert.ok(page.headers['content-security-policy'].includes("connect-src 'self'"));
 assert.ok(!page.body.includes('supabase.co'));
 const data=await req('/api/test-uplink','POST',{Host:host,Origin:remote,'Content-Type':'application/json'},'{}');
 assert.equal(data.status,200);assert.equal(JSON.parse(data.body).data.cruiseResearch.rcpApproved,false);
 assert.equal((await req('/api/test-uplink','POST',{Host:host,Origin:'https://other-8765.app.github.dev'},'{}')).status,403);
 assert.equal((await req('/api/test-uplink','POST',{Host:host},'{}')).status,403);
 assert.equal((await req('/data-card/','GET',{Host:'attacker.invalid'})).status,403);
 assert.equal((await req('/data-card/service-worker.js','GET',{Host:host})).status,404);
 console.log('Codespaces simulated forwarding: exact host/origin, synthetic uplink, CSP, no production endpoint/SW PASS');
}finally{server.kill();await once(server,'exit');}
