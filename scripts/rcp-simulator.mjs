// Isolated simulator runner: loopback, optionally GitHub Codespaces private port. No Supabase client, credential or private book.
import http from 'node:http';
import {readFile,realpath,stat} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseSimBrief,UnsupportedAircraftError} from '../supabase/functions/simbrief-uplink/simbrief.mjs';
import {handleUplink} from '../supabase/functions/simbrief-uplink/uplink.mjs';
const origin='http://127.0.0.1:8765';
// Only GitHub's own per-Codespace origin, never a wildcard or a request-provided origin.
const cloud=process.env.CODESPACES==='true';
const space=process.env.CODESPACE_NAME??'',domain=process.env.GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN??'';
if(cloud&&(!/^[a-z0-9][a-z0-9-]{0,120}$/.test(space)||domain!=='app.github.dev'))throw Error('Invalid Codespaces forwarding environment');
const forwarded=cloud?'https://'+space+'-8765.'+domain:null;
const hosts=new Set(['127.0.0.1:8765']);
const origins=new Set([origin]);
if(forwarded){
 hosts.add(new URL(forwarded).host);hosts.add(new URL(forwarded).host+':443');
 hosts.add('localhost:8765');hosts.add('localhost');hosts.add('127.0.0.1');
 origins.add(forwarded);
}

const root=await realpath(fileURLToPath(new URL('../data-card/',import.meta.url)));
const args=process.argv.slice(2);
if(!(args.length===0||args.length===1&&args[0]==='--simbrief'||args.length===2&&args[0]==='--ofp'))throw Error('Usage: node scripts/rcp-simulator.mjs [--simbrief | --ofp /path/to/ofp.json]');
const live=args[0]==='--simbrief',file=args[0]==='--ofp'?resolve(args[1]):null;
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.svg':'image/svg+xml','.ico':'image/x-icon','.woff':'font/woff','.woff2':'font/woff2','.ttf':'font/ttf','.otf':'font/otf','.wav':'audio/wav','.mp3':'audio/mpeg','.ogg':'audio/ogg'};
const fixture=()=>({aircraft:{icaocode:'STAR',reg:'NDEMO'},params:{units:'LBS',time_generated:Math.floor(Date.now()/1000)},
 origin:{icao_code:'KSEA'},destination:{icao_code:'KPDX'},
 weights:{est_zfw:11500,est_tow:14200,est_ldw:12900,max_tow:14900,max_ldw:14500},
 fuel:{plan_takeoff:2700,plan_landing:1400,enroute_burn:1300,min_takeoff:1800,extra_optional:900,plan_ramp:2750,taxi:50,max_tanks:4000},
 times:{est_time_enroute:4800},navlog:{fix:[{ident:'TOC',type:'ltlg',altitude_feet:22000,fuel_plan_onboard:2500,time_total:600},
 {ident:'TOD',type:'ltlg',stage:'CRZ',altitude_feet:22000,distance:300,time_leg:3600,time_total:4200,fuel_plan_onboard:1550,oat_isa_dev:0,track_true:0,wind_dir:180,wind_spd:20}]}});
function json(res,status,data){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(data));}
const server=http.createServer(async(req,res)=>{
 res.setHeader('Cache-Control','no-store');
 res.setHeader('X-Content-Type-Options','nosniff');
 res.setHeader('Referrer-Policy','no-referrer');
 res.setHeader('Content-Security-Policy',"default-src 'self'; connect-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; media-src 'self' blob:; worker-src 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'");
 try{
  if(!hosts.has(req.headers.host))return json(res,403,{ok:false});
  const url=new URL(req.url,origin);
  if(url.origin!==origin)return json(res,403,{ok:false});
  if(url.pathname==='/api/test-uplink'){
   if(req.method!=='POST'||!origins.has(req.headers.origin))return json(res,403,{ok:false});
   let bytes=0,chunks=[];
   for await(const chunk of req){bytes+=chunk.length;if(bytes>512)return json(res,413,{ok:false});chunks.push(chunk);}
   if(live){
    const response=await handleUplink(new Request(origin+'/api/test-uplink',{method:'POST',body:Buffer.concat(chunks),headers:{'Content-Type':'application/json'}}));
    return json(res,response.status,await response.json());
   }
   if(file&&(await stat(file)).size>5_000_000)return json(res,413,{ok:false});
   const raw=file?JSON.parse(await readFile(file,'utf8')):fixture();
   return json(res,200,{ok:true,data:parseSimBrief(raw)});
  }
  if(req.method!=='GET')return json(res,405,{ok:false});
  if(url.pathname==='/'){res.writeHead(302,{Location:'/data-card/'});return res.end();}
  if(!url.pathname.startsWith('/data-card/'))return json(res,404,{ok:false});
  const relative=decodeURIComponent(url.pathname.slice('/data-card/'.length))||'index.html';
  if(relative==='service-worker.js'||relative==='app.webmanifest')return json(res,404,{ok:false});
  const path=await realpath(resolve(root,relative));
  if(!path.startsWith(root+sep)||!mime[extname(path)])return json(res,404,{ok:false});
  res.writeHead(200,{'Content-Type':mime[extname(path)]});
  const body=await readFile(path);
  if(forwarded&&relative==='index.html'){
   // The runtime accepts the remote origin only when this server supplies the exact marker.
   return res.end(body.toString('utf8').replace('<head>','<head><meta name="rcp-simulator-origin" content="'+forwarded+'">'));
  }
  res.end(body);
 }catch(error){
  if(res.headersSent)return res.end();
  return json(res,error instanceof UnsupportedAircraftError?422:error.code==='ENOENT'?404:422,{ok:false,...(error instanceof UnsupportedAircraftError?{code:'STARSHIP_REQUIRED'}:{})});
 }
});
server.listen(8765,'127.0.0.1',()=>console.log('RCP SIM ONLY · '+(forwarded??origin)+'/data-card/ · '+(live?'SimBrief test (enter Pilot ID explicitly)':file?'local OFP JSON':'synthetic OFP NDEMO')+' · F5/F6 OFF'));
