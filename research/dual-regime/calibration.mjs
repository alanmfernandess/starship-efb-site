// Candidate for Black Square Starship simulation only. MNOP remains unchanged.
import {calculateSample, suggestFactor, parseClock, PERF_BASIS, PERF_PROFILE, FACTOR_LIMIT, TOLERANCE} from '../../data-card/perf-model.js';
export const RCP_BASIS = 'BEECHCRAFT RCP · 1600 RPM · EFB V1';
export const RCP_REFERENCE = 'RCP_OFFLINE_V1_NOTE2';
const regimes = ['MNOP','RCP'];
export function regimeOf(sample) {
  if (sample?.basis === PERF_BASIS && (sample.regime === undefined || sample.regime === 'MNOP')) return 'MNOP';
  if (sample?.basis === RCP_BASIS && sample.regime === 'RCP' && sample.referenceVersion === RCP_REFERENCE) return 'RCP';
  return null;
}
export function factorKey(tail, regime) {
  if (!/^[A-Z0-9][A-Z0-9-]{0,15}$/.test(tail??'') || !regimes.includes(regime)) throw Error('INVALID AIRCRAFT OR REGIME');
  return tail + '/' + regime;
}
export function calculateRegimeSample(input, evaluate) {
  factorKey(input.tail,input.regime);
  if (typeof input.flight !== 'string' || !/^[0-9]{1,16}\/[A-Z]{4}\/[A-Z]{4}\/[A-Z0-9][A-Z0-9-]{0,15}$/.test(input.flight) ||
      input.flight.split('/')[3] !== input.tail) throw Error('INVALID FLIGHT ID');
  if (input.regimeConfirmed !== true || input.stable !== true) throw Error('CONFIRM ACTUAL REGIME AND STABLE CONDITIONS');
  if (!['off','on'].includes(input.antiIce)) throw Error('INVALID ANTI-ICE CONFIGURATION');
  if (input.regime === 'MNOP') return {...calculateSample(input),regime:'MNOP',regimeConfirmed:true};
  if (typeof evaluate !== 'function') throw Error('RCP REFERENCE UNAVAILABLE');
  if (input.iceAccumulation !== false) throw Error('CONFIRM NO ICE ACCUMULATION');
  const start=parseClock(input.start), end=parseClock(input.end), minutes=(end-start+1440)%1440;
  const actual=input.startFuel-input.endFuel;
  if (![start,end,input.startFuel,input.endFuel,input.zfw,input.level,input.isa,input.rpm,input.torque,input.factor].every(Number.isFinite)
      || !Number.isInteger(input.level) || minutes<=0 || minutes>720 || input.endFuel<0 || actual<=0 || input.zfw<=0
      || input.torque<=0 || input.torque>100 || Math.abs(input.factor)>FACTOR_LIMIT) throw Error('CHECK UTC, FUEL AND CRUISE INPUTS');
  if (input.rpm!==1600) throw Error('USE TWO STABILIZED RCP POINTS AT 1600 RPM');
  const read=fraction=>{
    const p=evaluate({pressure_alt_ft:input.level*100,weight_lb:input.zfw+input.startFuel-fraction*actual,isa_delta_c:input.isa,
      rpm:1600,anti_ice:false,ice_accumulation:false});
    if (p?.status!=='PROTOTYPE_ONLY') throw Error('RCP REFERENCE UNAVAILABLE · '+(p?.reason??'DATA UNAVAILABLE'));
    const flow=p.fuel_flow_lb_hr_total*(input.antiIce==='on'?0.9:1);
    const torque=p.torque_pct_per_engine*(input.antiIce==='on'?0.8:1);
    if (!Number.isFinite(flow)||flow<=0||!Number.isFinite(torque)||torque<=0) throw Error('RCP REFERENCE INVALID');
    return {flow,torque};
  };
  const a=read(0),m=read(0.5),b=read(1);
  const baseBurn=(a.flow+4*m.flow+b.flow)/6*minutes/60;
  // Anti-ice correction is preliminary. Record observation without applying an OFF-only factor.
  const factor=input.antiIce==='on'?0:input.factor;
  const predicted=baseBurn*(1+factor/100);
  return {...input,factor,basis:RCP_BASIS,profile:PERF_PROFILE,referenceVersion:RCP_REFERENCE,minutes,actual,baseBurn,predicted,
    deviation:100*(actual/baseBurn-1),residual:100*(actual/predicted-1),torqueDifference:input.torque-m.torque,
    calibrationEligible:input.antiIce==='off'};
}
export function suggestRegimeFactor(rows,tail,regime) {
  factorKey(tail,regime);
  const selected=rows.filter(({sample:s})=>s?.tail===tail&&regimeOf(s)===regime);
  if(regime==='MNOP') return suggestFactor(selected);
  // Independent candidate, using the same conservative qualification gates as MNOP, not its fitted value.
  const flights=new Map();
  for(const {sample:s,captured_at:at} of selected) {
    if(s.profile!==PERF_PROFILE||s.regimeConfirmed!==true||s.calibrationEligible!==true||s.antiIce!=='off'||s.iceAccumulation!==false
      || ![s.actual,s.baseBurn,s.deviation,s.torqueDifference].every(Number.isFinite)||s.actual<=0||s.baseBurn<=0
      || Math.abs(s.torqueDifference)>5||Math.abs(s.deviation)>FACTOR_LIMIT||typeof at!=='string')continue;
    const f=flights.get(s.flight)??{actual:0,base:0,at};
    f.actual+=s.actual;f.base+=s.baseBurn;flights.set(s.flight,f);
  }
  const chronological=[...flights.values()].sort((a,b)=>a.at.localeCompare(b.at));
  const count=chronological.length;
  if(count<8)return {count,factor:null};
  const deviation=f=>100*(f.actual/f.base-1);
  const train=chronological.slice(0,-3).map(deviation).sort((a,b)=>a-b);
  const hold=chronological.slice(-3).map(deviation);
  if(train[0]<=TOLERANCE&&train.at(-1)>=-TOLERANCE)return {count,factor:null};
  const candidate=Math.round((train[Math.floor((train.length-1)/2)]+train[Math.floor(train.length/2)])*5)/10;
  const error=f=>hold.reduce((sum,x)=>sum+Math.abs((x-f)/(1+f/100)),0);
  return {count,factor:error(candidate)<error(0)?candidate:null};
}
