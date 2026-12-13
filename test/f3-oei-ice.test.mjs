import test from 'node:test';
import assert from 'node:assert/strict';
import { landingClimb, analyzeLanding, landingVref } from '../data-card/src/landing.js';
import { estimatedApproachRate } from '../data-card/oei-rates.js';

const fixture = { gearRetractionAltitudeFt: 5500, gearRetractionOatC: 32,
  gearExtensionAltitudeFt: 5500, gearExtensionOatC: 32, weightLb: 12155,
  altitudeFt: 5100, oatC: 32.8, runway: '05', runwayHeading: 50, ldaFt: 9000,
  slopePct: 0, windKt: 0, windFrom: 0, antiSkid: 'on', surface: 'dry' };
const near = (a,b) => assert.ok(Math.abs(a-b)<1e-10, `${a} != ${b}`);
test('AFM 5-70 example and three icing configurations: 4.0 pp total', () => {
  const off=landingClimb({...fixture,antiIce:'off'});
  const on=landingClimb({...fixture,antiIce:'on'});
  const ice=landingClimb({...fixture,antiIce:'on',oeiNormalIce:true});
  near(off.oeiGradient,4.894106863936132);
  assert.ok(Math.abs(off.oeiGradient-4.86)<.05);
  near(off.oeiGradient-on.oeiGradient,.8);
  near(off.oeiGradient-ice.oeiGradient,4);
  near(on.oeiGradient-ice.oeiGradient,3.2);
  near(landingVref(fixture.weightLb),111.62);
});
test('normal ice correction changes only OEI gradient, not landing or balked climb', () => {
  const on=analyzeLanding({...fixture,antiIce:'on'});
  const ice=analyzeLanding({...fixture,antiIce:'on',oeiNormalIce:true});
  near(on.climb.oeiGradient-ice.climb.oeiGradient,3.2);
  assert.deepEqual({...ice,climb:{...ice.climb,oeiGradient:on.climb.oeiGradient}},on);
});
test('unsupported ice OFF and invalid configuration never invent OEI gradients', () => {
  const off=landingClimb({...fixture,antiIce:'off'});
  for(const flag of [true,'yes',null]){
    const invalid=landingClimb({...fixture,antiIce:'off',oeiNormalIce:flag});
    assert.deepEqual(invalid,{...off,oeiGradient:null});
  }
  assert.equal(landingClimb({...fixture,antiIce:'on',oeiNormalIce:true,gearRetractionOatC:100}).oeiGradient,null);
});
test('VREF-based estimated climb rate follows corrected gradient', () => {
  const vref=landingVref(fixture.weightLb);
  const rate=flag=>estimatedApproachRate({vref,altitudeFt:5500,oatC:32,
    gradient:landingClimb({...fixture,antiIce:'on',oeiNormalIce:flag}).oeiGradient});
  assert.ok(rate(true)>0 && rate(true)<rate(false));
});
