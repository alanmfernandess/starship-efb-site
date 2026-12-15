import test from 'node:test';
import assert from 'node:assert/strict';
import {importF6Navlog} from '../supabase/functions/simbrief-uplink/f6-navlog.mjs';
import {classifyF6Leg,createF6LegProjector} from '../data-card/f6-leg-performance.js';
import {createF6FuelPlan} from '../data-card/f6-initial-anchor.js';
// Minimal technical transcription of the owner-supplied SBGL-SBGR / SBKP
// flight plan text (15 Dec 2026 UTC). Not the original XML structure.
// No account, registration, actual FOB, SimBrief predicted fuel or burn fields.
// Explicit separate arrays: never concatenate or infer a branch point.
const main=[
 ['VURUK','wpt','CLB',6600,11,97,17,211,7,236],
 ['NUXIS','wpt','CLB',9800,5,100,18,200,6,112],
 ['EVRAD','wpt','CLB',14900,8,3,19,244,4,178],
 ['UGROK','wpt','CLB',19000,14,312,17,294,1,216],
 ['ILNIB','wpt','CLB',19000,12,279,17,296,1,126],
 ['LOBEM','wpt','CLB',19000,7,279,17,310,6,74],
 ['LIXEP','wpt','CLB',21300,5,279,18,286,9,81],
 ['TOC','ltlg','CLB',26000,12,279,17,250,12,166],
 ['SIDUR','wpt','CRZ',26000,19,278,17,250,12,188],
 ['ESORU','wpt','CRZ',26000,30,260,17,262,12,297],
 ['TOD','ltlg','CRZ',26000,23,279,17,262,12,228],
 ['EDMUS','wpt','DSC',21900,17,278,17,294,13,170],
 ['NIBVO','wpt','DSC',19600,10,279,17,298,16,100],
 ['POLYP','wpt','DSC',15000,20,276,18,312,11,200],
 ['GR284','wpt','DSC',13500,23,275,18,304,10,252],
 ['GR286','wpt','DSC',11000,11,325,17,290,9,110],
 ['GR283','wpt','DSC',10000,8,325,17,293,11,86],
 ['GR287','wpt','DSC',9000,6,311,17,290,13,67],
 ['GR288','wpt','DSC',8000,6,281,17,291,13,68],
 ['GR289','wpt','DSC',7000,6,250,17,295,13,67],
 ['LOMEN','wpt','DSC',7000,12,145,17,295,13,144],
 ['SBGR','apt','DSC',5000,15,114,18,343,3,304]
];
const alt=[
 ['REORI','wpt','CLB',5100,6,95,18,342,2,111],
 ['GR222','wpt','CLB',7900,4,77,18,283,5,81],
 ['GR217','wpt','CLB',20100,18,79,17,296,17,353],
 ['GR321','wpt','CLB',22700,6,41,16,292,19,76],
 ['TOC','ltlg','CLB',24000,3,28,17,291,19,39],
 ['VUMEV','wpt','CRZ',24000,11,28,17,291,19,136],
 ['TOD','ltlg','CRZ',24000,31,328,17,290,19,402],
 ['ENTIT','wpt','DSC',20200,16,328,17,317,13,170],
 ['KP204','wpt','DSC',15000,23,254,18,304,12,244],
 ['KP226','wpt','DSC',13700,4,227,18,300,10,42],
 ['KP227','wpt','DSC',10600,13,227,17,294,9,138],
 ['KP228','wpt','DSC',8500,7,150,17,288,14,74],
 ['KP209','wpt','DSC',6900,5,150,18,295,13,53],
 ['SBKP','apt','DSC',4700,15,295,17,318,8,323]
];
const normalize=rows=>importF6Navlog({navlog:{fix:rows.map(([ident,type,stage,altitude_feet,distance,track_true,oat_isa_dev,wind_dir,wind_spd,time_leg])=>({ident,type,stage,altitude_feet,distance,track_true,oat_isa_dev,wind_dir,wind_spd,time_leg}))}}).points;
const route=normalize(main),alternate=normalize(alt);
const zfw=5388/0.45359237;
const options={routeId:'ofp-main-test',modelVersion:'f6-leg-v1',zeroFuelWeightLb:zfw,antiIce:'off'};
test('transcribed main and alternate navlogs retain independent markers and endpoints',()=>{
  assert.equal(route.length,22);assert.equal(alternate.length,14);
  assert.equal(route[7].ident,'TOC');assert.equal(route[10].ident,'TOD');
  assert.equal(alternate[4].ident,'TOC');assert.equal(alternate[6].ident,'TOD');
  assert.equal(route[21].ident,'SBGR');assert.equal(alternate[13].ident,'SBKP');
  assert.equal(route.slice(8,11).reduce((a,b)=>a+b.distanceNm,0),72);
  assert.equal(alternate.slice(5,7).reduce((a,b)=>a+b.distanceNm,0),42);
});
test('actual OFP level-offs cannot become cruise or zero fuel merely because altitudes match',()=>{
  const p=createF6LegProjector({zeroFuelWeightLb:zfw,antiIce:'off'});
  for(const [i,phase] of [[4,'CLIMB_LEVEL_OFF'],[5,'CLIMB_LEVEL_OFF'],[20,'DESCENT_LEVEL_OFF']]){
    assert.equal(classifyF6Leg(route[i-1],route[i]),phase);
    for(const regime of ['MNOP','RCP']){
      const x=p({from:route[i-1],to:route[i],regime,startFuelLb:1500});
      assert.equal(x.phase,phase);assert.equal(x.reason,'LEVEL_OFF_PROFILE_UNAVAILABLE');assert.equal(x.burnLb,null);
    }
  }
  assert.equal(classifyF6Leg(route[20],route[21]),'TERMINAL_UNSUPPORTED');
  assert.equal(classifyF6Leg(alternate[12],alternate[13]),'TERMINAL_UNSUPPORTED');
});
test('declared takeoff quantity cannot anchor VURUK or alternate first fix',()=>{
  const declared={source:'OFP_DECLARED_TAKEOFF',routeId:options.routeId,sequence:0,fixIdent:'VURUK',origin:'SBGL',confirmedTakeoffPoint:true,fuel:797,unit:'KG',takeoffWeightLb:6185/0.45359237};
  for(const regime of ['MNOP','RCP']){
    const p=createF6FuelPlan(route,{...options,regime,declared});
    assert.equal(p.anchor.reason,'TAKEOFF_POINT_UNCONFIRMED');
    assert.ok(p.baseline.rows.every(x=>x.efobLb===null));
    const a=createF6FuelPlan(alternate,{...options,routeId:'ofp-alt-test',regime,declared});
    assert.equal(a.anchor.reason,'ANCHOR_POINT_MISMATCH');
  }
});
test('hypothetical TOC measurement (not OFP fuel) restores both cruise regimes at real FL260 weather',()=>{
  for(const regime of ['MNOP','RCP']){
    const p=createF6FuelPlan(route,{...options,regime});
    const f=p.forecast(new Map([[7,1500]]));
    assert.equal(f[7].pfobLb,1500);
    for(let i=8;i<=10;i++){assert.ok(Number.isFinite(f[i].pfobLb),f[i].forecastReason);assert.ok(f[i].pfobLb<f[i-1].pfobLb);}
    assert.equal(f[11].forecastReason,'DESCENT_PROFILE_UNCONFIRMED');
    assert.equal(f[21].pfobLb,null);
    assert.ok(f.every(x=>x.efobLb===null));
    const correction=p.forecast(new Map([[7,1400]]));
    assert.ok(correction[10].pfobLb<f[10].pfobLb);
  }
});
