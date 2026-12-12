import { mnopPerformance } from './cruise.js';

export const PERF_BASIS = 'BEECHCRAFT MNOP · 1600 RPM · EFB V1';
export const PERF_PROFILE = 'BLACK SQUARE STARSHIP';
export const TOLERANCE = 2;
export const FACTOR_LIMIT = 5;

// Manual regime evidence is not telemetry or the F2 selection.
export const MANUAL_REGIME_EVIDENCE = 'MANUAL_STABLE_INTERVAL';
export function classifyCruiseSample(s) {
  if (!s || s.basis!==PERF_BASIS || s.profile!==PERF_PROFILE) return 'UNCLASSIFIED';
  if (!Object.hasOwn(s,'regime')) return 'LEGACY MNOP';
  return s.regime==='MNOP' && s.regimeEvidence===MANUAL_REGIME_EVIDENCE
    && s.stable===true && s.rpm===1600 ? 'CONFIRMED MNOP' : 'UNCLASSIFIED';
}
export const RCP_OBSERVATION_BASIS='BEECHCRAFT RCP · 1600 RPM · MEASURED ONLY';
export function classifyRcpObservation(s) {
  return s?.regime==='RCP'&&s.basis===RCP_OBSERVATION_BASIS&&s.profile===PERF_PROFILE&&
    s.regimeEvidence===MANUAL_REGIME_EVIDENCE&&s.stable===true&&s.rpm===1600&&
    typeof s.releaseVersion==='string'&&s.releaseVersion.length>0;
}
export function calculateRcpObservation(input,releaseVersion) {
  const start=parseClock(input.start),end=parseClock(input.end);
  const minutes=(end-start+1440)%1440,actual=input.startFuel-input.endFuel;
  if(typeof releaseVersion!=='string'||!releaseVersion||input.regime!=='RCP'||
    input.regimeEvidence!==MANUAL_REGIME_EVIDENCE||input.stable!==true||input.rpm!==1600||
    ![start,end,input.startFuel,input.endFuel,input.zfw,input.level,input.isa,input.torque].every(Number.isFinite)||
    !Number.isInteger(input.level)||input.level<0||input.level>410||input.isa<-30||input.isa>37||
    minutes<=0||minutes>720||input.endFuel<0||actual<=0||input.zfw<=0||
    input.torque<=0||input.torque>100||!['on','off'].includes(input.antiIce))
    throw new Error('CHECK RCP UTC, FUEL AND CRUISE INPUTS');
  const {factor,factorRevision,...observation}=input;
  return {...observation,basis:RCP_OBSERVATION_BASIS,profile:PERF_PROFILE,releaseVersion,minutes,actual};
}
export function actualModeError(mode,stable,rcpReady=false) {
  if (mode==='RCP') return !rcpReady?'RCP NOT QUALIFIED':stable!==true?'CONFIRM SAME REGIME, POWER AND CONDITIONS':null;
  if (mode!=='MNOP') return 'SELECT ACTUAL CRUISE MODE';
  if (stable!==true) return 'CONFIRM SAME REGIME, POWER AND CONDITIONS';
  return null;
}
export function performanceScope(context,tail,regime='MNOP') {
  return JSON.stringify([context?.book??null,context?.generation??0,tail??null,regime]);
}
export function parseClock(value) {
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)) return NaN;
  const [hours, minutes] = value.split(':').map(Number);
  return hours * 60 + minutes;
}

export function calculateSample(input) {
  const start = parseClock(input.start);
  const end = parseClock(input.end);
  const minutes = (end - start + 1440) % 1440;
  const actual = input.startFuel - input.endFuel;
  if (![start,end,input.startFuel,input.endFuel,input.zfw,input.level,input.isa,input.rpm,input.torque,input.factor].every(Number.isFinite)
    || !Number.isInteger(input.level) || minutes <= 0 || minutes > 720 || input.endFuel < 0 || actual <= 0 || input.zfw <= 0
    || input.torque <= 0 || input.torque > 100 || Math.abs(input.factor) > FACTOR_LIMIT) throw new Error('CHECK UTC, FUEL AND CRUISE INPUTS');
  if (input.rpm !== 1600 || !input.stable) throw new Error('USE TWO STABILIZED MNOP POINTS AT 1600 RPM');
  const reference = fraction => mnopPerformance({ altitudeFt:input.level * 100, isaDeviationC:input.isa,
    weightLb:input.zfw + input.startFuel - fraction * actual, antiIce:input.antiIce });
  const a = reference(0), mid = reference(.5), b = reference(1);
  if (!a || !mid || !b) throw new Error('OUT OF MNOP CHARTS');
  const referenceFlow = (a.totalFuelFlowLbH + 4 * mid.totalFuelFlowLbH + b.totalFuelFlowLbH) / 6;
  const baseBurn = referenceFlow * minutes / 60;
  const predicted = baseBurn * (1 + input.factor / 100);
  const deviation = 100 * (actual / baseBurn - 1);
  const residual = 100 * (actual / predicted - 1);
  return { ...input, basis:PERF_BASIS, profile:PERF_PROFILE, minutes, actual, baseBurn, predicted, deviation, residual,
    torqueDifference: input.torque - mid.torquePercent };
}

export function suggestFactor(samples) {
  const flights = new Map();
  for (const { sample:s, captured_at:at } of samples) {
    if (classifyCruiseSample(s) === 'UNCLASSIFIED' || !Number.isFinite(s.torqueDifference)
      || Math.abs(s.torqueDifference) > 5 || Math.abs(s.deviation) > FACTOR_LIMIT) continue;
    const flight = flights.get(s.flight) ?? { actual:0, base:0, at };
    flight.actual += s.actual;
    flight.base += s.baseBurn;
    flights.set(s.flight,flight);
  }
  const chronological = [...flights.values()].sort((a,b) => a.at.localeCompare(b.at));
  if (chronological.length < 8) return { count:chronological.length, factor:null };
  const deviation = flight => 100 * (flight.actual / flight.base - 1);
  const training = chronological.slice(0,-3).map(deviation).sort((a,b)=>a-b);
  const holdout = chronological.slice(-3).map(deviation);
  if (training[0] <= TOLERANCE && training.at(-1) >= -TOLERANCE) return { count:chronological.length, factor:null };
  const candidate = Math.round((training[Math.floor((training.length-1)/2)] + training[Math.floor(training.length/2)]) * 5) / 10;
  const error = f => holdout.reduce((sum,x)=>sum+Math.abs((x-f)/(1+f/100)),0);
  return { count:chronological.length, factor:error(candidate)<error(0) ? candidate : null };
}

export function applyCruiseFactor(plan, factor) {
  if (!plan || !factor || Math.abs(factor) > FACTOR_LIMIT || !Number.isFinite(plan.cruiseBurnLb)) return plan;
  const multiplier = 1 + factor / 100;
  const extra = plan.cruiseBurnLb * (multiplier - 1);
  const arrivalFuelLb = plan.arrivalFuelLb - extra;
  const vsPlanLb = plan.vsPlanLb - extra;
  const limits = plan.blockInputs;
  let suggestedBlockFuelLb = null;
  if (limits) {
    const addition = Math.max(0, Math.ceil(-vsPlanLb));
    const block = limits.block + addition;
    if (block <= limits.tankCapacity && limits.zfw + limits.takeoff + addition <= limits.maxTakeoff
      && limits.zfw + arrivalFuelLb + addition <= limits.maxLanding) suggestedBlockFuelLb = block;
  }
  const levels = plan.levels.map(level => ({ ...level, average:{ ...level.average, fuelFlow:level.average.fuelFlow * multiplier } }));
  return { ...plan, levels, average:{ ...plan.average, fuelFlow:plan.average.fuelFlow * multiplier },
    arrivalFuelLb, vsPlanLb, suggestedBlockFuelLb };
}
