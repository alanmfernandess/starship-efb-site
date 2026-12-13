import test from 'node:test';
import assert from 'node:assert/strict';
import raw from '../../supabase/functions/simbrief-uplink/rcp-raw.json' with {type:'json'};
import {createRcpPrototype} from '../../supabase/functions/simbrief-uplink/rcp-model.mjs';
import {calculateSample, PERF_BASIS, PERF_PROFILE, suggestFactor} from '../../data-card/perf-model.js';
import {calculateRegimeSample, suggestRegimeFactor, regimeOf, factorKey, RCP_BASIS, RCP_REFERENCE} from './calibration.mjs';
const evaluate=createRcpPrototype(raw);
const input={tail:'PS-MBB',flight:'1797100000/SBGL/SBGR/PS-MBB',regime:'RCP',regimeConfirmed:true,start:'23:30',end:'00:00',startFuel:2000,endFuel:1625,zfw:11000,level:290,isa:0,rpm:1600,torque:70,factor:0,stable:true,antiIce:'off',iceAccumulation:false};
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-9);
test('real RCP chart, observed mass quadrature and midnight',()=>{
 const s=calculateRegimeSample(input,evaluate);
 const read=f=>evaluate({pressure_alt_ft:29000,weight_lb:13000-375*f,isa_delta_c:0}).fuel_flow_lb_hr_total;
 close(s.baseBurn,(read(0)+4*read(.5)+read(1))/12);
 assert.equal(s.minutes,30);assert.equal(s.actual,375);assert.equal(regimeOf(s),'RCP');
});
test('anti-ice note 2, observation only',()=>{
 const off=calculateRegimeSample({...input,factor:3},evaluate);
 const on=calculateRegimeSample({...input,antiIce:'on',factor:3},evaluate);
 close(on.baseBurn,off.baseBurn*.9);assert.equal(on.factor,0);assert.equal(on.calibrationEligible,false);
});
test('fail closed for unconfirmed, unstable, transition altitude, icing and wrong flight tail',()=>{
 for(const change of [{regimeConfirmed:false},{stable:false},{level:110},{iceAccumulation:true},{rpm:1700},{tail:'PS-OTHER'},{antiIce:'unknown'},{level:500}])
  assert.throws(()=>calculateRegimeSample({...input,...change},evaluate));
});
test('MNOP delegate identical numerical results and legacy identification',()=>{
 const args={...input,regime:'MNOP'};
 const old=calculateSample(args); const now=calculateRegimeSample(args,evaluate);
 assert.deepEqual(now,{...old,regime:'MNOP',regimeConfirmed:true});
 assert.equal(regimeOf({basis:PERF_BASIS}),'MNOP');
 assert.equal(regimeOf({basis:PERF_BASIS,regime:'RCP'}),null);
 assert.equal(regimeOf({basis:RCP_BASIS,regime:'RCP',referenceVersion:'WRONG'}),null);
});
function rows(regime,tail,dev,count=8,extra={}){
 return Array.from({length:count},(_,i)=>({captured_at:new Date(Date.UTC(2026,0,i+1)).toISOString(),
 sample:{tail,flight:(1797100000+i)+'/SBGL/SBGR/'+tail,regime,basis:regime==='MNOP'?PERF_BASIS:RCP_BASIS,
 profile:PERF_PROFILE,referenceVersion:RCP_REFERENCE,regimeConfirmed:true,calibrationEligible:true,antiIce:'off',iceAccumulation:false,
 actual:1000*(1+dev/100),baseBurn:1000,deviation:dev,torqueDifference:0,...extra}}));
}
test('same aircraft two independent factors, other tail and anti-ice excluded',()=>{
 const mnop=rows('MNOP','PS-MBB',3);const rcp=rows('RCP','PS-MBB',-3);
 const all=[...mnop,...rcp,...rows('RCP','PS-OTHER',5),...rows('RCP','PS-MBB',5,8,{antiIce:'on'})];
 assert.deepEqual(suggestRegimeFactor(all,'PS-MBB','MNOP'),suggestFactor(mnop));
 assert.deepEqual(suggestRegimeFactor(all,'PS-MBB','RCP'),{count:8,factor:-3});
 assert.notEqual(factorKey('PS-MBB','MNOP'),factorKey('PS-MBB','RCP'));
});
test('two flights and repeated segments are insufficient; no automatic factor',()=>{
 const two=rows('RCP','PS-MBB',3,2);
 assert.deepEqual(suggestRegimeFactor([...two,...two,...two],'PS-MBB','RCP'),{count:2,factor:null});
});
test('holdout must improve; torque and basis mismatch rejected',()=>{
 const all=rows('RCP','PS-MBB',3);
 all.slice(-3).forEach(r=>{r.sample.actual=970;r.sample.deviation=-3;});
 assert.equal(suggestRegimeFactor(all,'PS-MBB','RCP').factor,null);
 assert.equal(suggestRegimeFactor(rows('RCP','PS-MBB',3,8,{torqueDifference:6}),'PS-MBB','RCP').count,0);
 assert.equal(suggestRegimeFactor(rows('RCP','PS-MBB',3,8,{referenceVersion:'WRONG'}),'PS-MBB','RCP').count,0);
});
