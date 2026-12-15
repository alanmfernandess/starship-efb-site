// F6 diagnostic adapter, preserving the existing AFM F3 digitization.
// Fuel consumption cannot be derived from the balked landing rate/gradient alone.
import {landingClimb,landingVref} from './src/landing.js';
export function balkedLandingReference({oatC,gearExtensionAltitudeFt,weightLb,antiIce='off',normalIce=false}={}){
  const unavailable={status:'UNAVAILABLE',reason:'BALKED_LANDING_DOMAIN',burnLb:null};
  if(![oatC,gearExtensionAltitudeFt,weightLb].every(Number.isFinite)||gearExtensionAltitudeFt<0||gearExtensionAltitudeFt>10000||oatC< -40||oatC>60||weightLb<11000||weightLb>14900||!['off','on'].includes(antiIce)||typeof normalIce!=='boolean'||(normalIce&&antiIce!=='on'))return unavailable;
  const base=landingClimb({gearExtensionOatC:oatC,gearExtensionAltitudeFt,weightLb,antiIce:normalIce?'off':antiIce});
  if(!Number.isFinite(base.balkedRate))return unavailable;
  const rateFpm=base.balkedRate-(normalIce?500:0);
  if(rateFpm<=0)return unavailable;
  return {status:'PERFORMANCE_ONLY',basis:'AFM_BALKED_LANDING_F3',rateFpm,
    gradientPct:normalIce?null:base.balkedGradient,vrefKt:landingVref(weightLb),burnLb:null,reason:'BALKED_FUEL_MODEL_UNAVAILABLE'};
}
