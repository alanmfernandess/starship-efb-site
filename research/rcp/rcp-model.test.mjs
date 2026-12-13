import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRcpPrototype} from './rcp-model.mjs';
const data=JSON.parse(readFileSync(new URL('./rcp-raw.json',import.meta.url)));
const evalRcp=createRcpPrototype(data);
const key=p=>[p.isa_delta_c,p.weight_lb,p.pressure_alt_ft].join('/');
const flags=new Set(data.screening.flags.map(key));
const fields=['torque_pct_per_engine','fuel_flow_lb_hr_per_engine','fuel_flow_lb_hr_total','ias_kt','tas_kt','ioat_c','oat_c'];
const req=(h,w,i)=>({pressure_alt_ft:h,weight_lb:w,isa_delta_c:i});
test('all 628 exact source nodes; 617 reproduced, 11 blocked',()=>{
 let ok=0,blocked=0;
 for(const p of data.points){const r=evalRcp(p);if(flags.has(key(p))){assert.equal(r.status,'UNAVAILABLE');blocked++;}else{assert.equal(r.status,'PROTOTYPE_ONLY');for(const f of fields)assert.equal(r[f],p[f]);ok++;}}
 assert.deepEqual([ok,blocked],[617,11]);
});
test('all 8 blank source groups blocked',()=>{for(const p of data.blank_groups)assert.equal(evalRcp(p).status,'UNAVAILABLE');});
test('no extrapolation or clamping',()=>{for(const p of [req(-1,12500,0),req(41001,12500,0),req(20000,10999,0),req(20000,14501,0),req(20000,12500,-31),req(20000,12500,38),req(NaN,12500,0),req(20000,undefined,0)])assert.equal(evalRcp(p).status,'UNAVAILABLE');});
test('transition open interval blocked; tabulated endpoints preserved',()=>{for(const h of [10000.01,11000,11999.99])assert.equal(evalRcp(req(h,12500,0)).reason,'TRANSITION_UNRESOLVED');for(const h of [10000,12000])assert.equal(evalRcp(req(h,12500,0)).status,'PROTOTYPE_ONLY');});
test('contaminated cells and incomplete cells fail closed',()=>{for(const p of [req(18000,12500,0),req(19000,13000,-20),req(40000,14000,-20),req(32000,12000,-30)])assert.equal(evalRcp(p).reason,'UNSUPPORTED_CELL');});
test('configuration guard',()=>{for(const p of [{rpm:1500},{anti_ice:true},{ice_accumulation:true}])assert.equal(evalRcp({...req(29000,12500,0),...p}).reason,'UNVALIDATED_CONFIGURATION');});
test('hand-computed interpolation FL290 12500 lb ISA',()=>{const r=evalRcp(req(29000,12500,0));assert.equal(r.tas_kt,319.5);assert.equal(r.fuel_flow_lb_hr_total,750);assert.equal(r.torque_pct_per_engine,70);assert.equal(r.specific_range_nm_lb,319.5/750);});
test('all cell midpoints: weights sum to unity, convex hull and correct fuel-flow identity',()=>{
 const axes=[...new Set(data.points.map(p=>p.isa_delta_c))].sort((a,b)=>a-b),weights=[11000,12000,13000,14500],heights=[...new Set(data.points.map(p=>p.pressure_alt_ft))].sort((a,b)=>a-b);const map=new Map(data.points.map(p=>[key(p),p]));let available=0,blocked=0;
 for(let i=1;i<axes.length;i++)for(let w=1;w<weights.length;w++)for(let h=1;h<heights.length;h++){
 const r=evalRcp(req((heights[h]+heights[h-1])/2,(weights[w]+weights[w-1])/2,(axes[i]+axes[i-1])/2));
 const keys=[axes[i-1],axes[i]].flatMap(a=>[weights[w-1],weights[w]].flatMap(b=>[heights[h-1],heights[h]].map(c=>`${a}/${b}/${c}`)));
 const valid=heights[h-1]!==10000&&keys.every(k=>map.has(k)&&!flags.has(k));
 assert.equal(r.status==='PROTOTYPE_ONLY',valid);
 if(!valid){blocked++;continue;}available++;
 assert.equal(r.corners.length,8);assert.ok(Math.abs(r.corners.reduce((s,c)=>s+c.coefficient,0)-1)<1e-12);
 for(const f of fields){const vals=keys.map(k=>map.get(k)[f]);assert.ok(r[f]>=Math.min(...vals)-1e-9&&r[f]<=Math.max(...vals)+1e-9);assert.ok(Math.abs(r[f]-vals.reduce((a,b)=>a+b,0)/8)<1e-9);}
 assert.equal(r.fuel_flow_lb_hr_total,2*r.fuel_flow_lb_hr_per_engine);
 }
 console.log({available,blocked,total:available+blocked});
});
