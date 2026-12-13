// Reintegrate RCP exactly at variable mass with an independent OFF-only factor.
import {createRcpMission} from './rcp-calibration-mission.js';
import {createRcpPrototype} from './rcp-calibration-model.js';
import data from './rcp-calibration-data.js';
const evaluate=createRcpPrototype(data);
const fail=reason=>({status:'UNAVAILABLE',reason});
export function calibratedRcp(side,factor,antiIce){
  const nominal=side?.[antiIce];
  if(antiIce!=='off'||factor===0||factor===undefined)return nominal;
  if(!Number.isFinite(factor)||Math.abs(factor)>5)return fail('INVALID_RCP_FACTOR');
  if(nominal?.status!=='PROTOTYPE_ONLY')return nominal;
  const i=side.calibrationInput;
  if(i?.schema!=='RCP_CALIBRATION_INPUT_V1'||!Array.isArray(i.legs))return fail('REIMPORT OFP FOR RCP CALIBRATION');
  const raw={aircraft:{icaocode:'STAR'},params:{units:i.unit},weights:i.weights,fuel:i.fuel,times:i.times,navlog:{fix:i.legs}};
  // Reject any source/version mismatch rather than alter a published nominal projection.
  const baseline=createRcpMission(evaluate)(raw);
  if(baseline.status!=='PROTOTYPE_ONLY'||['arrivalFuelLb','cruiseBurnLb','enrouteSeconds','primaryLevelFt'].some(k=>!Number.isFinite(nominal[k])||Math.abs(baseline[k]-nominal[k])>1e-6))
    return fail('RCP CALIBRATION BASIS MISMATCH');
  const multiplier=1+factor/100;
  const project=createRcpMission(p=>{
    const point=evaluate(p);
    return point?.status==='PROTOTYPE_ONLY'?{...point,
      fuel_flow_lb_hr_total:point.fuel_flow_lb_hr_total*multiplier,
      fuel_flow_lb_hr_per_engine:point.fuel_flow_lb_hr_per_engine*multiplier}:point;
  });
  const result=project(raw);
  return result.status==='PROTOTYPE_ONLY'?{...result,basis:'RCP_CALIBRATED_1600_RPM',appliedFactor:factor,
    assumptions:[...result.assumptions,'RCP_INDEPENDENT_FUEL_FACTOR']}:result;
}
