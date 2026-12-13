import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRcpPrototype} from './rcp-model.mjs';
import {createRcpMission,compareCruise,compareCruiseBasis} from './rcp-mission.mjs';
const data=JSON.parse(readFileSync(new URL('./rcp-raw.json',import.meta.url)));
const project=createRcpMission(createRcpPrototype(data));
const ofp=()=>({aircraft:{icaocode:'STAR'},params:{units:'LBS'},weights:{est_zfw:10600,est_tow:13600,max_tow:14900,max_ldw:14500},fuel:{plan_takeoff:3000,plan_ramp:3100,taxi:100,plan_landing:1300,enroute_burn:1700,min_takeoff:2300,extra_optional:700,max_tanks:3752},times:{est_time_enroute:7200},navlog:{fix:[{ident:'TOC',type:'ltlg',altitude_feet:29000,fuel_plan_onboard:2700},{ident:'TOD',type:'ltlg',altitude_feet:29000,fuel_plan_onboard:1500,distance:500,stage:'CRZ',oat_isa_dev:0,track_true:90,wind_dir:90,wind_spd:0,time_leg:5400}]}});
const synthetic=(arrivalFuelLb,enrouteSeconds=7200,minimumArrivalFuelLb=600)=>({arrivalFuelLb,enrouteSeconds,minimumArrivalFuelLb});
const near=(a,b,eps=1e-8)=>assert.ok(Math.abs(a-b)<eps,`${a} vs ${b}`);
test('actual RCP chart mission, conservation, time allowance and weight decrease',()=>{
 const raw=ofp(),r=project(raw);assert.equal(r.status,'PROTOTYPE_ONLY');near(r.cruiseBurnLb,13300-r.endCruiseWeightLb);near(r.arrivalFuelLb,2700-r.cruiseBurnLb-200);near(r.tripBurnLb,300+200+r.cruiseBurnLb);assert.equal(r.enrouteSeconds,Math.round(1800+r.cruiseSeconds));assert.equal(r.minimumArrivalFuelLb,600);assert.equal(r.suggestedBlockFuelLb,3100);near(r.distanceNm,500);assert.ok(r.endCruiseWeightLb<13300);
 console.log('SYNTHETIC RCP MISSION',JSON.stringify(r));
});
test('numerical convergence on actual RCP chart: 10 vs 5 vs 1 NM',()=>{
 const a=project(ofp()),b=project(ofp(),{stepNm:5}),c=project(ofp(),{stepNm:1});assert.ok([a,b,c].every(x=>x.status==='PROTOTYPE_ONLY'));assert.ok(Math.abs(a.cruiseBurnLb-c.cruiseBurnLb)<0.1);assert.ok(Math.abs(b.cruiseBurnLb-c.cruiseBurnLb)<0.1);assert.ok(Math.abs(a.cruiseSeconds-c.cruiseSeconds)<1);console.log('CONVERGENCE',a.cruiseBurnLb-c.cruiseBurnLb,a.cruiseSeconds-c.cruiseSeconds);
});
test('independent analytical constant-performance wind triangle and fuel burn',()=>{
 const raw=ofp();raw.navlog.fix[1].wind_dir=0;raw.navlog.fix[1].wind_spd=50;
 const r=createRcpMission(()=>({status:'PROTOTYPE_ONLY',tas_kt:300,fuel_flow_lb_hr_total:600,torque_pct_per_engine:70}))(raw);const speed=Math.sqrt(300**2-50**2);near(r.average.gs,speed);near(r.cruiseBurnLb,600*500/speed);near(r.cruiseSeconds,3600*500/speed);
});
test('headwind increases burn and time; tailwind decreases both',()=>{
 const raw=ofp(),calm=project(raw);raw.navlog.fix[1].wind_spd=30;const head=project(raw);raw.navlog.fix[1].wind_dir=270;const tail=project(raw);assert.ok(head.cruiseBurnLb>calm.cruiseBurnLb&&tail.cruiseBurnLb<calm.cruiseBurnLb);assert.ok(head.enrouteSeconds>calm.enrouteSeconds&&tail.enrouteSeconds<calm.enrouteSeconds);
});
test('KG conversion once, equivalent mission',()=>{const raw=ofp(),lb=project(raw);for(const obj of [raw.weights,raw.fuel])for(const k of Object.keys(obj))obj[k]*=0.45359237;for(const x of raw.navlog.fix)x.fuel_plan_onboard*=0.45359237;raw.params.units='KG';const kg=project(raw);near(lb.cruiseBurnLb,kg.cruiseBurnLb);near(lb.arrivalFuelLb,kg.arrivalFuelLb);assert.equal(lb.enrouteSeconds,kg.enrouteSeconds);});
test('step climb keeps OFP burn and time, not RCP charts for transitions',()=>{const raw=ofp();raw.navlog.fix.splice(1,0,{ident:'STEP',altitude_feet:31000,stage:'CLB',distance:20,fuel_plan_onboard:2600,time_leg:300});raw.navlog.fix[2].altitude_feet=31000;const r=project(raw);assert.equal(r.status,'PROTOTYPE_ONLY');assert.equal(r.transitionBurnLb,100);near(r.tripBurnLb,r.cruiseBurnLb+600);assert.equal(r.enrouteSeconds,Math.round(1800+r.cruiseSeconds));});
test('transition, quarantine, domain and anti-ice fail closed',()=>{for(const alt of [11000,18000,42000]){const raw=ofp();raw.navlog.fix.forEach(f=>f.altitude_feet=alt);assert.equal(project(raw).status,'UNAVAILABLE');}assert.equal(project(ofp(),{antiIce:'on'}).reason,'UNVALIDATED_CONFIGURATION');assert.equal(project(ofp(),{iceAccumulation:true}).reason,'UNVALIDATED_CONFIGURATION');});
test('route must remain inside weight domain through the end',()=>{const raw=ofp();raw.weights.est_zfw=10000;raw.weights.est_tow=13000;raw.navlog.fix[1].distance=1000;assert.equal(project(raw).status,'UNAVAILABLE');});
test('invalid OFP time, wind, units, balance and aircraft block',()=>{for(const edit of [r=>delete r.times.est_time_enroute,r=>delete r.navlog.fix[1].wind_spd,r=>r.params.units='GAL',r=>r.fuel.plan_takeoff=99,r=>r.aircraft.icaocode='B738']){const raw=ofp();edit(raw);assert.equal(project(raw).status,'UNAVAILABLE');}});
test('recommendation minimizes total trip fuel at equal departure fuel and reports time',()=>{const raw=ofp(),r=project(raw),m=synthetic(r.arrivalFuelLb-100,r.enrouteSeconds-600);const result=compareCruise(raw,m,r);assert.equal(result.recommended,'RCP');near(result.deltaFuelLb,-100);assert.equal(result.deltaTimeSeconds,600);assert.equal(m.arrivalFuelLb,r.arrivalFuelLb-100);});
test('reserve threshold is mandatory; no recommendation if both violate or minimum missing',()=>{const raw=ofp(),r={...project(raw),arrivalFuelLb:500};assert.equal(compareCruise(raw,synthetic(550),r).reason,'NEITHER_MEETS_LIMITS');assert.equal(compareCruise(raw,synthetic(800),r).recommended,'MNOP');delete raw.fuel.min_takeoff;const noMin=project(raw);assert.equal(noMin.minimumArrivalFuelLb,null);assert.equal(compareCruise(raw,synthetic(1000,7200,null),noMin).reason,'OFP_MINIMUM_UNAVAILABLE');});
test('factor only MNOP; unstable winner abstains; unavailable RCP not recommended',()=>{const raw=ofp(),r=project(raw);assert.equal(compareCruise(raw,synthetic(r.arrivalFuelLb-100),r,synthetic(r.arrivalFuelLb+100)).reason,'MNOP_FACTOR_CHANGES_DECISION');assert.equal(compareCruise(raw,synthetic(1000),project(raw,{antiIce:'on'})).reason,'PROJECTION_UNAVAILABLE');});
test('weight limits matter even when reserve adequate',()=>{const raw=ofp(),r=project(raw);raw.weights.max_ldw=10600+r.arrivalFuelLb-1;assert.equal(compareCruise(raw,synthetic(r.arrivalFuelLb-100),r).recommended,'MNOP');raw.weights.max_tow=12000;assert.equal(compareCruise(raw,synthetic(1000),r).reason,'OFP_DEPARTURE_LIMIT_EXCEEDED');});
test('tie at display resolution uses time, otherwise no clear advantage',()=>{const raw=ofp(),r=project(raw);assert.equal(compareCruise(raw,synthetic(r.arrivalFuelLb,r.enrouteSeconds+120),r).recommended,'RCP');assert.equal(compareCruise(raw,synthetic(r.arrivalFuelLb,r.enrouteSeconds),r).reason,'NO_CLEAR_ADVANTAGE');});

import {createRcpSidecar} from './rcp-sidecar.mjs';
test('sidecar never mutates raw OFP or sends navlog and independently blocks anti-ice',()=>{const raw=ofp(),before=JSON.stringify(raw),side=createRcpSidecar(data)(raw);assert.equal(JSON.stringify(raw),before);assert.equal(side.off.status,'PROTOTYPE_ONLY');assert.equal(side.on.status,'UNAVAILABLE');assert.ok(!JSON.stringify(side).includes('navlog'));assert.deepEqual(compareCruiseBasis(side.basis,synthetic(1200),side.off),compareCruise(raw,synthetic(1200),side.off));});
test('actual deployed MNOP v17 synthetic fixture snapshot; independent RCP comparison',()=>{const raw=ofp(),r=project(raw),m=synthetic(1295.0085823856007,7273);const c=compareCruise(raw,m,r);assert.equal(c.recommended,'RCP');near(c.deltaFuelLb,-28.8805883197001,1e-6);assert.equal(c.deltaTimeSeconds,173);});
