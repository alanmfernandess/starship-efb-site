// Pure fuel bookkeeping for simulation. Projector supplies nominal or explicitly experimental model burns.
function checkFuel(v){return typeof v==='number'&&Number.isFinite(v)&&v>=0;}
function projectNext(projectLeg,from,to,startFuelLb,regime,context) {
  if(startFuelLb===null)return {fuelLb:null,burnLb:null,reason:'PREVIOUS_FUEL_UNAVAILABLE'};
  const r=projectLeg({from,to,startFuelLb,regime,...context});
  if(!checkFuel(r?.burnLb))return {fuelLb:null,burnLb:null,reason:r?.reason??'PERFORMANCE_UNAVAILABLE'};
  if(r.burnLb>startFuelLb)return {fuelLb:null,burnLb:r.burnLb,reason:'FUEL_EXHAUSTED'};
  return {fuelLb:startFuelLb-r.burnLb,burnLb:r.burnLb,reason:null,basis:r.basis??null,experimental:r.experimental===true};
}
export function createFuelBaseline(points,{routeId,regime,modelVersion,initialFuelLb=null,initialExperimental=false,projectLeg}) {
  if(!Array.isArray(points)||!points.length||points.some((p,i)=>!p||p.sequence!==i||typeof p.ident!=='string'||!p.ident.trim()))throw Error('INVALID ROUTE POINTS');
  if(typeof routeId!=='string'||!routeId||typeof modelVersion!=='string'||!modelVersion||!['MNOP','RCP'].includes(regime)||typeof projectLeg!=='function')throw Error('INVALID PROJECTION BASIS');
  if(initialFuelLb!==null&&!checkFuel(initialFuelLb))throw Error('INVALID INITIAL FUEL');
  const route=Object.freeze(points.map(p=>Object.freeze({...p})));
  let fuelLb=initialFuelLb,experimental=initialExperimental;
  const fuels=new Map();
  const context={points:route,anchorSequence:0,fuelAtSequence:sequence=>fuels.get(sequence)??null};
  const rows=route.map((p,i)=>{
    const result=i===0?{fuelLb,burnLb:null,reason:fuelLb===null?'INITIAL FUEL UNAVAILABLE':null}:projectNext(projectLeg,route[i-1],p,fuelLb,regime,context);
    fuelLb=result.fuelLb;
    fuels.set(i,fuelLb);
    experimental=experimental||result.experimental===true;
    return Object.freeze({sequence:p.sequence,ident:p.ident,efobLb:fuelLb,plannedBurnLb:result.burnLb,reason:result.reason,
      plannedBasis:result.basis??null,experimentalPlanLeg:result.experimental===true,experimentalEfob:fuelLb!==null&&experimental});
  });
  return Object.freeze({routeId,regime,modelVersion,points:route,rows:Object.freeze(rows)});
}
function validateActuals(points,actuals) {
  if(!(actuals instanceof Map))throw Error('INVALID ACTUALS');
  for(const [key,value] of actuals){
    if(!Number.isInteger(key)||key<0||key>=points.length||(value!==null&&!checkFuel(value)))throw Error('INVALID AFOB');
  }
  let previous=null;
  for(const p of points){
    const value=actuals.get(p.sequence)??null;
    if(value===null)continue;
    if(previous!==null&&value>previous)throw Error('CHECK FOB POINT ORDER');
    previous=value;
  }
}
export function forecastFuel(baseline,actuals,projectLeg) {
  const {points,rows,regime}=baseline;
  if(typeof projectLeg!=='function')throw Error('INVALID PROJECTOR');
  validateActuals(points,actuals);
  let anchor=-1;
  for(const p of points)if(actuals.get(p.sequence)!=null)anchor=p.sequence;
  let remaining=anchor<0?null:actuals.get(anchor);
  const fuels=new Map(anchor<0?[]:[[anchor,remaining]]);
  const context={points,anchorSequence:anchor,fuelAtSequence:sequence=>fuels.get(sequence)??null};
  let priorActual=null,forecastExperimental=false;
  return points.map((p,i)=>{
    const base=rows[i],afobLb=actuals.get(i)??null;
    const deltaLb=afobLb!==null&&base.efobLb!==null?afobLb-base.efobLb:null;
    const actualSegmentBurnLb=afobLb!==null&&i>0&&actuals.get(i-1)!=null?actuals.get(i-1)-afobLb:null;
    const measuredSpan=afobLb!==null&&priorActual!==null?{fromSequence:priorActual.sequence,toSequence:i,burnLb:priorActual.fuelLb-afobLb}:null;
    if(afobLb!==null)priorActual={sequence:i,fuelLb:afobLb};
    let pfobLb=null,forecastBurnLb=null,reason=null,forecastBasis=null;
    if(anchor<0){pfobLb=base.efobLb;forecastBurnLb=base.plannedBurnLb;reason=base.reason;forecastBasis=base.plannedBasis;forecastExperimental=base.experimentalEfob;}
    else if(i===anchor)pfobLb=remaining;
    else if(i>anchor){
      const next=projectNext(projectLeg,points[i-1],p,remaining,regime,context);
      remaining=next.fuelLb;fuels.set(i,remaining);pfobLb=remaining;forecastBurnLb=next.burnLb;reason=next.reason;forecastBasis=next.basis??null;forecastExperimental=forecastExperimental||next.experimental===true;
    }
    return {...base,afobLb,deltaLb,actualSegmentBurnLb,measuredSpan,pfobLb,forecastBurnLb,forecastReason:reason,forecastBasis,experimentalPfob:pfobLb!==null&&forecastExperimental};
  });
}
