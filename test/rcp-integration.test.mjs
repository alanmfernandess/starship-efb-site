import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { handleUplink } from '../supabase/functions/simbrief-uplink/uplink.mjs';
import { parseSimBrief } from '../supabase/functions/simbrief-uplink/simbrief.mjs';
import { projectRcpSidecar } from '../supabase/functions/simbrief-uplink/rcp-entry.mjs';
import { cruiseComparison, createRcpView } from '../data-card/rcp-view.js';
import { createRcpCaptureGuard } from '../data-card/rcp-capture-guard.js';
import { applyCruiseFactor } from '../data-card/perf-model.js';

export const fixture = () => ({aircraft:{icaocode:'STAR',reg:'N2000T'},params:{units:'LBS',time_generated:Math.floor(Date.now()/1000)},origin:{icao_code:'KSEA',iata_code:'SEA',elevation:433,plan_rwy:'16L'},destination:{icao_code:'KSFO',iata_code:'SFO',elevation:13,plan_rwy:'28R'},weather:{orig_metar:'KSEA 121900Z 09005KT 10SM CLR 10/05 A2992',dest_metar:'KSFO 121900Z 09005KT 10SM CLR 10/05 A2992'},weights:{est_zfw:10600,est_tow:13600,max_tow:14900,max_ldw:14500},fuel:{plan_takeoff:3000,plan_ramp:3100,taxi:100,plan_landing:1300,enroute_burn:1700,min_takeoff:2300,extra_optional:700,max_tanks:3752},times:{est_time_enroute:7200},navlog:{fix:[{ident:'TOC',type:'ltlg',altitude_feet:29000,fuel_plan_onboard:2700,time_total:900},{ident:'TOD',type:'ltlg',altitude_feet:29000,fuel_plan_onboard:1500,distance:500,stage:'CRZ',oat_isa_dev:0,track_true:90,wind_dir:90,wind_spd:0,time_leg:5400,time_total:6300}]}});
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,`${a} != ${b}`);
test('candidate uplink additive: full original response unchanged; no private/raw OFP', async t=>{
  const raw=fixture(), before=JSON.stringify(raw);
  t.mock.method(globalThis,'fetch',async url=>{
    assert.equal(url.hostname,'www.simbrief.com');
    return Response.json(raw);
  });
  const response=await handleUplink(new Request('https://test.invalid/uplink',{method:'POST',body:JSON.stringify({pilotId:'123'})}));
  assert.equal(response.status,200);
  const {data}=await response.json();
  const {rcp,...original}=data;
  assert.deepEqual(original,JSON.parse(JSON.stringify(parseSimBrief(raw))));
  assert.equal(JSON.stringify(raw),before);
  assert.equal(rcp.schema,'RCP_OFFLINE_V1');
  assert.ok(!JSON.stringify(rcp).includes('navlog'));
  near(data.cruise.off.arrivalFuelLb,1295.0085823856007);
  near(rcp.off.arrivalFuelLb,1323.8891707053008);
  assert.equal(rcp.off.primaryLevelFt,29000);
  assert.equal(rcp.off.levels.length,1);
  assert.equal(rcp.off.enrouteSeconds,7446);
  assert.equal(rcp.on.status,'UNAVAILABLE');
});
test('unsupported RCP leaves original uplink operational; non-STAR remains rejected',async t=>{
  const raw=fixture(); raw.navlog.fix.forEach(x=>x.altitude_feet=11000);
  t.mock.method(globalThis,'fetch',async()=>Response.json(raw));
  const request=()=>new Request('https://test.invalid/uplink',{method:'POST',body:JSON.stringify({pilotId:'123'})});
  let response=await handleUplink(request());
  assert.equal(response.status,200);
  let {data}=await response.json(); assert.equal(data.rcp.off.status,'UNAVAILABLE');
  const {rcp,...original}=data;
  assert.deepEqual(original,JSON.parse(JSON.stringify(parseSimBrief(raw))));
  raw.aircraft.icaocode='B738';
  response=await handleUplink(request());assert.equal(response.status,422);assert.equal((await response.json()).code,'STARSHIP_REQUIRED');
});
test('client comparison and existing factor separation',()=>{
  const raw=fixture(),m=parseSimBrief(raw).cruise.off,rcp=projectRcpSidecar(raw),route={key:'flight',rcp};
  assert.equal(cruiseComparison(route,m,m,'off').comparison.recommended,'RCP');
  assert.equal(cruiseComparison(route,m,m,'on').rcp.status,'UNAVAILABLE');
  const adjusted=applyCruiseFactor(m,-5);
  assert.equal(cruiseComparison(route,m,adjusted,'off').comparison.reason,'MNOP_FACTOR_CHANGES_DECISION');
  assert.equal(rcp.off.arrivalFuelLb,projectRcpSidecar(raw).off.arrivalFuelLb);
  assert.ok(!cruiseComparison({key:'legacy'},m,m,'off').comparison.recommended);
});
test('local F6 guard sticky, isolates flights, works across reload and storage failure',()=>{
  const values=new Map(),storage=()=>({getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v)});
  const g=createRcpCaptureGuard(storage);g.mark('one');
  assert.ok(g.blocked('one'));assert.ok(!g.blocked('two'));assert.ok(createRcpCaptureGuard(storage).blocked('one'));
  const f=createRcpCaptureGuard(()=>{throw Error('storage unavailable')});f.mark('one');assert.ok(f.blocked('one'));
});
test('F2 recommendation never selects; manual choices, guard refusal, unavailable and new OFP',()=>{
  const raw=fixture(),m=parseSimBrief(raw).cruise.off,route={key:'flight',rcp:projectRcpSidecar(raw)};
  const nodes=new Map();
  const $=id=>{if(!nodes.has(id))nodes.set(id,{textContent:'',hidden:false,dataset:{},attrs:{},handlers:{},addEventListener(t,f){this.handlers[t]=f},setAttribute(k,v){this.attrs[k]=v},replaceChildren(){},insertRow(){return {insertCell(){return {}}}}});return nodes.get(id)};
  let allowed=true,context={route,basePlan:m,plan:m,factor:0,antiIce:'off'};
  const v=createRcpView({$,units:{display:x=>x,label:()=>'lb'},format:(x,d=0)=>Number.isFinite(x)?x.toFixed(d):'—',plannedLevel:x=>'FL'+x/100,flightDuration:x=>String(x??'—'),onSelectRcp:()=>allowed,refresh:()=>v.render(context)});
  v.render(context);assert.equal($('rcp-selected').textContent,'MNOP');assert.equal($('rcp-recommendation').textContent,'RECOMMENDED: RCP');
  allowed=false;$('select-rcp').handlers.click();assert.equal($('rcp-selected').textContent,'MNOP');
  allowed=true;$('select-rcp').handlers.click();assert.equal($('rcp-selected').textContent,'RCP');assert.equal($('rcp-factor').textContent,'N/A');
  $('select-mnop').handlers.click();assert.equal($('rcp-selected').textContent,'MNOP');
  $('select-rcp').handlers.click();context={...context,antiIce:'on'};v.render(context);assert.equal($('rcp-tas').textContent,'—');assert.equal($('rcp-selected').textContent,'RCP');
  context={...context,route:{...route,key:'next'}};v.render(context);assert.equal($('rcp-selected').textContent,'MNOP');
  const html=readFileSync(new URL('../data-card/index.html',import.meta.url),'utf8'),ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(x=>x[1]);
  assert.equal(ids.length,new Set(ids).size);
  for(const id of nodes.keys())assert.ok(ids.includes(id),id+' absent from HTML');
});
