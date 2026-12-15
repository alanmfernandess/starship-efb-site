import test from 'node:test';
import assert from 'node:assert/strict';
import {importF6Navlog} from '../supabase/functions/simbrief-uplink/f6-navlog.mjs';
import {createFuelBaseline,forecastFuel} from '../data-card/f6-fuel-tracking.js';
function cases({equal,throws,test}) {
  const raw={navlog:{fix:[
    {ident:'DUP',type:'wpt',stage:'CLB',altitude_feet:'10000',distance:'12',fuel_plan_onboard:'1234'},
    {ident:'DUP',type:'wpt',stage:'CRZ',altitude_feet:'10000',distance:'0',wind_spd:'',track_true:'361',fuel_plan_onboard:'999'},
    {ident:'TOD',type:'ltlg',stage:'CRZ',altitude_feet:'10000',distance:10}
  ]}};
  const points=importF6Navlog(raw).points;
  const basis={routeId:'test-flight',regime:'MNOP',modelVersion:'fixture',initialFuelLb:100,projectLeg:()=>({burnLb:10})};
  test('imports original order and duplicate identifiers, with no OFP fuel',()=>{
    equal(points.map(x=>[x.sequence,x.ident]),[[0,'DUP'],[1,'DUP'],[2,'TOD']]);
    equal(points[1].distanceNm,0);equal(points[1].windKt,null);equal(points[1].trackTrue,null);
    equal(points.some(x=>Object.keys(x).some(k=>/fuel|burn/i.test(k))),false);
  });
  test('rejects missing or malformed navlog rather than inventing fixes',()=>{
    equal(importF6Navlog({}).status,'UNAVAILABLE');
    equal(importF6Navlog({navlog:[{stage:'CRZ'}]}).points,[]);
  });
  test('baseline is immutable and AFOB starts null',()=>{
    const b=createFuelBaseline(points,basis),r=forecastFuel(b,new Map(),basis.projectLeg);
    equal(b.rows.map(x=>x.efobLb),[100,90,80]);
    equal(r.map(x=>x.afobLb),[null,null,null]);equal(r.map(x=>x.pfobLb),[100,90,80]);
    equal(Object.isFrozen(b.rows[1]),true);
  });
  test('uses latest actual, reintegrates mass, preserves baseline and recomputes corrections',()=>{
    const b=createFuelBaseline(points,basis);
    const project=({startFuelLb,regime})=>({burnLb:regime==='MNOP'?startFuelLb/10:0});
    const r=forecastFuel(b,new Map([[0,99],[1,80]]),project);
    equal(r.map(x=>x.pfobLb),[null,80,72]);equal(r[1].deltaLb,-10);equal(r[1].actualSegmentBurnLb,19);
    const c=forecastFuel(b,new Map([[1,70]]),project);
    equal(c[2].pfobLb,63);equal(b.rows[1].efobLb,90);
  });
  test('does not allocate a measured span across missing actuals',()=>{
    const b=createFuelBaseline(points,basis),r=forecastFuel(b,new Map([[0,100],[2,75]]),basis.projectLeg);
    equal(r[2].actualSegmentBurnLb,null);equal(r[2].measuredSpan,{fromSequence:0,toSequence:2,burnLb:25});
  });
  test('unknown phase blocks downstream baseline; a real anchor restores supported projections',()=>{
    const projectLeg=({to})=>to.sequence===1?{reason:'PHASE_MODEL_UNAVAILABLE'}:{burnLb:10};
    const b=createFuelBaseline(points,{...basis,projectLeg});
    equal(b.rows.map(x=>x.efobLb),[100,null,null]);
    const r=forecastFuel(b,new Map([[1,80]]),projectLeg);
    equal(r[2].pfobLb,70);equal(r[1].deltaLb,null);
  });
  test('rejects invalid and non-monotonic actual fuel; zero is a measurement',()=>{
    const b=createFuelBaseline(points,basis);
    throws(()=>forecastFuel(b,new Map([[0,70],[2,80]]),basis.projectLeg));
    throws(()=>forecastFuel(b,new Map([[1,-1]]),basis.projectLeg));
    throws(()=>forecastFuel(b,new Map([[1,'80']]),basis.projectLeg));
    equal(forecastFuel(b,new Map([[2,0]]),basis.projectLeg)[2].afobLb,0);
  });
  test('exhaustion is not clamped and never creates a false arrival forecast',()=>{
    const b=createFuelBaseline(points,{...basis,initialFuelLb:5});
    equal(b.rows[1].efobLb,null);equal(b.rows[1].reason,'FUEL_EXHAUSTED');equal(b.rows[2].efobLb,null);
  });
  test('passes selected regime unchanged to the projector',()=>{
    const b=createFuelBaseline(points,{...basis,regime:'RCP',projectLeg:({regime})=>({burnLb:regime==='RCP'?15:10})});
    equal(b.rows[2].efobLb,70);
  });
}
cases({test,equal:assert.deepEqual,throws:assert.throws});
