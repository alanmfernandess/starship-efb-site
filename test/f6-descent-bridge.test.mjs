import test from 'node:test';
import assert from 'node:assert/strict';
import {experimentalDescentBurn,experimentalLowArrivalBurn,createDescentBridge,ARRIVAL_FIX_BASIS,LOW_ARRIVAL_FIX_BASIS} from '../data-card/f6-descent-bridge.js';
import {descentChart} from '../data-card/f6-phase-charts.js';
const p={sequence:0,ident:'A',type:'wpt',stage:'DSC',altitudeFt:7000,isaDeviationC:17};
const q={...p,sequence:1,ident:'B',altitudeFt:5000,distanceNm:15,timeLegSeconds:304,trackTrue:90,windKt:0,windFrom:90};
const opt={from:p,to:q,startFuelLb:1500,zeroFuelWeightLb:11800,antiIce:'off'};
const chart=descentChart({fromAltitudeFt:7000,toAltitudeFt:5000,profile:'VMO_MINUS_25_CLEAN'});
test('descent matches chart at chart time; excess time adds positive modeled fuel',()=>{
  const r=experimentalDescentBurn({...opt,to:{...q,timeLegSeconds:chart.timeMinutes*60}});
  assert.equal(r.status,'AVAILABLE');assert.equal(r.burnLb,chart.burnLb);
  const slow=experimentalDescentBurn(opt);
  assert.equal(slow.status,'AVAILABLE');assert.ok(slow.burnLb>r.burnLb);assert.equal(slow.experimental,true);
  assert.equal(slow.burnLb,slow.chartBurnLb+slow.extraBurnLb);
  assert.deepEqual(experimentalDescentBurn({...opt,to:{...q,fuel_leg:999999,fuel_plan_onboard:999999}}),slow);
});
test('descent rejects faster-than-chart, missing data, below 5000, and unmodeled anti-ice',()=>{
  for(const to of [{...q,timeLegSeconds:1},{...q,timeLegSeconds:601},{...q,altitudeFt:4000},{...q,isaDeviationC:null},{...q,distanceNm:null}])
    assert.equal(experimentalDescentBurn({...opt,to}).burnLb,null);
  assert.equal(experimentalDescentBurn({...opt,antiIce:'on'}).burnLb,null);
  assert.equal(experimentalDescentBurn({...opt,startFuelLb:20}).burnLb,null);
});
test('airport fix is eligible only as final high airborne DSC marker, never landing or missed approach',()=>{
  const last={...q,type:'apt',ident:'SBGR'};
  const nominal=()=>({status:'UNAVAILABLE',reason:'TERMINAL_FUEL_MODEL_UNAVAILABLE',burnLb:null});
  const run=(to,extra={})=>createDescentBridge({points:[p,to],anchor:{experimental:true},destination:'SBGR',destinationElevationFt:2461,projectLeg:nominal,zeroFuelWeightLb:11800,antiIce:'off',...extra})({...opt,to,regime:'MNOP'});
  assert.equal(run(last).basis,ARRIVAL_FIX_BASIS);
  for(const [to,extra] of [[last,{destinationElevationFt:null}],[last,{destinationElevationFt:4500}],[last,{destination:'OTHER'}],[{...last,stage:'APP'},{}],[{...last,stage:'LDG'},{}],[{...last,stage:'MISSED'},{}],[{...last,altitudeFt:2461},{}],[last,{anchor:{experimental:false}}]])
    assert.equal(run(to,extra).burnLb,null);
});

test('low airport arrival uses chart only to 5000 and separate time proxy below',()=>{
  const from={...p,altitudeFt:6900,isaDeviationC:18};
  const to={...q,ident:'SBKP',type:'apt',altitudeFt:4700,timeLegSeconds:323,isaDeviationC:17};
  const input={...opt,from,to,destination:'SBKP',destinationElevationFt:2170};
  const x=experimentalLowArrivalBurn(input),c=descentChart({fromAltitudeFt:6900,toAltitudeFt:5000,profile:'VMO_MINUS_25_CLEAN'});
  assert.equal(x.status,'AVAILABLE',x.reason);
  assert.equal(x.basis,LOW_ARRIVAL_FIX_BASIS);
  assert.equal(x.chartEndAltitudeFt,5000);
  assert.equal(x.chartBurnLb,c.burnLb);
  assert.equal(x.chartTimeSeconds,c.timeMinutes*60);
  assert.ok(Math.abs(x.extraSeconds+x.chartTimeSeconds-323)<1e-9);
  assert.ok(Math.abs(x.extraBurnLb-x.proxyFlowLbH*x.extraSeconds/3600)<1e-9);
  assert.equal(x.burnLb,x.chartBurnLb+x.extraBurnLb);
  assert.deepEqual(experimentalLowArrivalBurn({...input,to:{...to,fuel_leg:999999,fuel_plan_onboard:999999}}),x);
  const nominal=()=>({status:'UNAVAILABLE',reason:'TERMINAL_FUEL_MODEL_UNAVAILABLE',burnLb:null});
  const run=extra=>createDescentBridge({points:[from,to],anchor:{experimental:true},projectLeg:nominal,
    destination:'SBKP',destinationElevationFt:2170,zeroFuelWeightLb:11800,antiIce:'off',...extra})({...input,regime:'MNOP'});
  assert.equal(run().basis,LOW_ARRIVAL_FIX_BASIS);
  assert.equal(run({anchor:{experimental:false}}).burnLb,null);
  for(const patch of [{destination:'SBGR'},{destinationElevationFt:3500},{destinationElevationFt:null},{antiIce:'on'},
    {to:{...to,type:'wpt'}},{to:{...to,stage:'APP'}},{to:{...to,altitudeFt:3900}},
    {to:{...to,timeLegSeconds:20}},{to:{...to,timeLegSeconds:600}},{to:{...to,distanceNm:1}},
    {from:{...from,altitudeFt:4900}},{startFuelLb:1}]){
    assert.equal(experimentalLowArrivalBurn({...input,...patch}).burnLb,null,JSON.stringify(patch));
  }
  assert.equal(experimentalDescentBurn(input).burnLb,null);
});
