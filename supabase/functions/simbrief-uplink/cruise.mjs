import { mnopTables } from './data/mnop.mjs';

const MNOP_RPM = 1600;
const MAX_CHART_STEP_NM = 10;
const LB_PER_KG = 1 / 0.45359237;
const PLAN_ROUNDING_LB = 5;
const DELTAS = Object.keys(mnopTables).map(Number).sort((a, b) => a - b);
const WEIGHTS = [11000, 12000, 13000, 14500];
const finite = Number.isFinite;
const RANGE_KEYS = ['Torque', 'FuelFlow', 'Tas', 'Gs', 'Isa'];

function extendRanges(target, sample) {
  for (const key of RANGE_KEYS) {
    const low = 'min' + key;
    const high = 'max' + key;
    target[low] = Math.min(target[low] ?? Infinity, sample[low]);
    target[high] = Math.max(target[high] ?? -Infinity, sample[high]);
  }
}

const integratedKeys = ['timeHours', 'distanceNm', 'burnLb', 'tasHours', 'torqueHours', 'isaHours'];

function addIntegral(target, source) {
  for (const key of integratedKeys) target[key] = (target[key] ?? 0) + source[key];
}

function averagePerformance({ timeHours, distanceNm, burnLb, tasHours, torqueHours, isaHours }) {
  return { gs: distanceNm / timeHours, fuelFlow: burnLb / timeHours,
    tas: tasHours / timeHours, torque: torqueHours / timeHours, isa: isaHours / timeHours };
}

function number(value) {
  if (typeof value === 'number') return finite(value) ? value : NaN;
  if (typeof value !== 'string' || !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(value.trim())) return NaN;
  return Number(value);
}

function bracket(grid, value) {
  if (!finite(value)) return null;
  const upper = grid.findIndex(point => point >= value);
  if (upper < 0) return null;
  if (grid[upper] === value) return [upper, upper, 0];
  if (upper === 0) return null;
  return [upper - 1, upper, (value - grid[upper - 1]) / (grid[upper] - grid[upper - 1])];
}

function interpolate(grid, value, read) {
  const bounds = bracket(grid, value);
  if (!bounds) return null;
  const [i, j, fraction] = bounds;
  const low = read(i);
  if (i === j || low === null) return low;
  const high = read(j);
  return high === null ? null : low.map((x, k) => x + (high[k] - x) * fraction);
}

export function mnopPerformance({ altitudeFt, isaDeviationC, weightLb, antiIce = 'off' }) {
  if (antiIce !== 'on' && antiIce !== 'off') return null;
  const values = interpolate(DELTAS, isaDeviationC, isaIndex => {
    const table = mnopTables[DELTAS[isaIndex]];
    return interpolate(WEIGHTS, weightLb, weightIndex => {
      const rows = table[WEIGHTS[weightIndex]];
      return interpolate(rows.map(row => row[0]), altitudeFt, rowIndex => rows[rowIndex].slice(1));
    });
  });
  if (!values) return null;
  const [torquePercent, totalFuelFlowLbH, tasKt] = values;
  // POM §IV p. 4-89: approximate engine anti-ice correction at MNOP.
  // The torque reduction is interpreted as relative to the tabulated torque.
  if (antiIce === 'on') return {
    torquePercent: torquePercent * 0.8,
    totalFuelFlowLbH: totalFuelFlowLbH * 0.9,
    tasKt: tasKt - 30,
  };
  return { torquePercent, totalFuelFlowLbH, tasKt };
}

export function plannedGroundSpeed(tasKt, trackTrue, windFrom, windKt) {
  if (!finite(tasKt) || tasKt <= 0 || !finite(trackTrue) || trackTrue < 0 || trackTrue > 360
      || !finite(windFrom) || windFrom < 0 || windFrom > 360 || !finite(windKt) || windKt < 0) return null;
  const theta = (windFrom - trackTrue) * Math.PI / 180;
  const crosswind = windKt * Math.sin(theta);
  if (Math.abs(crosswind) >= tasKt) return null;
  const gs = Math.sqrt(tasKt ** 2 - crosswind ** 2) - windKt * Math.cos(theta);
  return gs > 0 ? gs : null;
}

export function plannedEnrouteSeconds(raw) {
  const seconds = number(raw?.times?.est_time_enroute);
  return Number.isSafeInteger(seconds) && seconds > 0 ? seconds : null;
}

function projectLeg(fix, distanceNm, initialWeightLb, antiIce) {
  const altitudeFt = number(fix.altitude_feet);
  const isaDeviationC = number(fix.oat_isa_dev);
  const trackTrue = number(fix.track_true);
  const windFrom = number(fix.wind_dir);
  const windKt = number(fix.wind_spd);
  function read(weightLb) {
    const performance = mnopPerformance({ altitudeFt, isaDeviationC, weightLb, antiIce });
    if (!performance) return null;
    const gsKt = plannedGroundSpeed(performance.tasKt, trackTrue, windFrom, windKt);
    return gsKt === null ? null : { ...performance, gsKt };
  }
  const steps = Math.ceil(distanceNm / MAX_CHART_STEP_NM);
  const stepDistance = distanceNm / steps;
  let weightLb = initialWeightLb;
  const integral = {};
  const ranges = { minIsa: isaDeviationC, maxIsa: isaDeviationC };

  for (let i = 0; i < steps; i++) {
    const start = read(weightLb);
    if (!start) return null;
    const midpoint = read(weightLb - start.totalFuelFlowLbH * stepDistance / start.gsKt / 2);
    if (!midpoint) return null;
    const stepTime = stepDistance / midpoint.gsKt;
    const stepBurn = midpoint.totalFuelFlowLbH * stepTime;
    addIntegral(integral, { timeHours: stepTime, distanceNm: stepDistance, burnLb: stepBurn,
      tasHours: midpoint.tasKt * stepTime, torqueHours: midpoint.torquePercent * stepTime,
      isaHours: isaDeviationC * stepTime });
    weightLb -= stepBurn;
    const end = read(weightLb);
    if (!end) return null;
    for (const sample of [start, midpoint, end]) {
      extendRanges(ranges, {
        minTorque: sample.torquePercent, maxTorque: sample.torquePercent,
        minFuelFlow: sample.totalFuelFlowLbH, maxFuelFlow: sample.totalFuelFlowLbH,
        minTas: sample.tasKt, maxTas: sample.tasKt,
        minGs: sample.gsKt, maxGs: sample.gsKt,
        minIsa: isaDeviationC, maxIsa: isaDeviationC,
      });
    }
  }
  return { weightLb, ranges, integral };
}

function projectCruise(raw, antiIce, additionalFuelLb = 0) {
  if (antiIce !== 'on' && antiIce !== 'off') return null;
  if (String(raw?.aircraft?.icaocode ?? '').trim().toUpperCase() !== 'STAR') return null;
  const units = String(raw?.params?.units ?? '').toUpperCase();
  const massFactor = ['KG', 'KGS'].includes(units) ? LB_PER_KG : ['LB', 'LBS'].includes(units) ? 1 : NaN;
  if (!finite(massFactor)) return null;
  const weight = field => number(field) * massFactor;
  const zeroFuelWeight = weight(raw.weights?.est_zfw);
  const takeoffWeight = weight(raw.weights?.est_tow);
  const takeoffFuel = weight(raw.fuel?.plan_takeoff);
  const arrivalPlan = weight(raw.fuel?.plan_landing);
  const tripFuel = weight(raw.fuel?.enroute_burn);
  if (![zeroFuelWeight, takeoffWeight, takeoffFuel, arrivalPlan, tripFuel].every(finite)
      || zeroFuelWeight <= 0 || takeoffFuel <= 0 || tripFuel <= 0 || arrivalPlan < 0
      || Math.abs(takeoffWeight - zeroFuelWeight - takeoffFuel) > PLAN_ROUNDING_LB
      || Math.abs(takeoffFuel - tripFuel - arrivalPlan) > PLAN_ROUNDING_LB) return null;
  const fixes = Array.isArray(raw.navlog) ? raw.navlog : raw.navlog?.fix;
  if (!Array.isArray(fixes) || fixes.length > 1000) return null;
  const marker = (fix, name) => fix?.ident === name && fix.type === 'ltlg';
  const toc = fixes.findIndex(fix => marker(fix, 'TOC'));
  const tod = fixes.findLastIndex(fix => marker(fix, 'TOD'));
  if (toc < 0 || tod <= toc) return null;
  const tocFuel = weight(fixes[toc].fuel_plan_onboard);
  const todFuel = weight(fixes[tod].fuel_plan_onboard);
  if (![tocFuel, todFuel].every(finite) || tocFuel > takeoffFuel + PLAN_ROUNDING_LB
      || tocFuel <= todFuel || todFuel < arrivalPlan) return null;

  let weightLb = zeroFuelWeight + tocFuel + additionalFuelLb;
  const byLevel = new Map();
  const cruiseIntegral = {};
  let replacedPlanSeconds = 0;
  for (let i = toc + 1; i <= tod; i++) {
    const leg = fixes[i];
    const altitudeFt = number(leg?.altitude_feet);
    const previousAltitudeFt = number(fixes[i - 1]?.altitude_feet);
    const distanceNm = number(leg?.distance);
    if (![altitudeFt, previousAltitudeFt, distanceNm].every(finite) || distanceNm < 0 || distanceNm > 2000) return null;
    if (altitudeFt !== previousAltitudeFt || leg.stage !== 'CRZ') {
      // Keep the imported fuel allowance for non-level segments, including planned step climbs.
      const transitionBurn = weight(fixes[i - 1].fuel_plan_onboard) - weight(leg.fuel_plan_onboard);
      if (!finite(transitionBurn) || transitionBurn < 0 || !['CLB', 'CRZ', 'DSC'].includes(leg.stage)) return null;
      weightLb -= transitionBurn;
      if (weightLb <= zeroFuelWeight) return null;
      continue;
    }
    if (distanceNm === 0) continue;
    const result = projectLeg(leg, distanceNm, weightLb, antiIce);
    if (!result || result.weightLb <= zeroFuelWeight) return null;
    weightLb = result.weightLb;
    const legSeconds = number(leg.time_leg);
    replacedPlanSeconds += Number.isSafeInteger(legSeconds) && legSeconds > 0 ? legSeconds : NaN;
    if (!byLevel.has(altitudeFt)) byLevel.set(altitudeFt, { ranges: {}, integral: {} });
    const level = byLevel.get(altitudeFt);
    extendRanges(level.ranges, result.ranges);
    addIntegral(level.integral, result.integral);
    addIntegral(cruiseIntegral, result.integral);
  }
  if (!byLevel.size) return null;
  const levels = [...byLevel].map(([altitudeFt, { ranges, integral }]) => ({
    altitudeFt, ...ranges, average: averagePerformance(integral),
  }));
  const primaryLevelFt = [...byLevel.keys()].reduce((longest, altitude) =>
    byLevel.get(altitude).integral.timeHours > byLevel.get(longest).integral.timeHours ? altitude : longest);
  const arrivalFuelLb = weightLb - zeroFuelWeight - (todFuel - arrivalPlan);
  // Optional uplift raises the planned arrival fuel, but not the OFP minimum.
  // Keep the published arrival as the fallback for older or inconsistent OFPs.
  const minimumTakeoff = weight(raw.fuel?.min_takeoff);
  const optional = weight(raw.fuel?.extra_optional);
  const hasMinimum = minimumTakeoff >= tripFuel && minimumTakeoff <= takeoffFuel
    && (!finite(optional) || (optional >= 0 && Math.abs(takeoffFuel - minimumTakeoff - optional) <= PLAN_ROUNDING_LB));
  const minimumArrivalFuelLb = hasMinimum ? minimumTakeoff - tripFuel : null;
  const arrivalTarget = minimumArrivalFuelLb ?? arrivalPlan;
  const plannedSeconds = plannedEnrouteSeconds(raw);
  // The same legs replace planned fuel and time. All other segments keep their OFP allowances.
  const adjustedSeconds = plannedSeconds !== null && replacedPlanSeconds <= plannedSeconds
    ? Math.round(plannedSeconds - replacedPlanSeconds + cruiseIntegral.timeHours * 3600) : null;
  const enrouteSeconds = Number.isSafeInteger(adjustedSeconds) && adjustedSeconds > 0 ? adjustedSeconds : null;
  const tocSeconds = number(fixes[toc].time_total);
  const todSeconds = number(fixes[tod].time_total);
  const validPhaseTimes = plannedSeconds !== null && [tocSeconds,todSeconds].every(Number.isSafeInteger)
    && tocSeconds > 0 && todSeconds > tocSeconds && todSeconds < plannedSeconds;
  const phaseBasis = {
    climb: { fuel:takeoffFuel-tocFuel, seconds:validPhaseTimes ? tocSeconds : null },
    cruise: { fuel:cruiseIntegral.burnLb, seconds:Math.round(cruiseIntegral.timeHours*3600) },
    descent: { fuel:todFuel-arrivalPlan, seconds:validPhaseTimes ? plannedSeconds-todSeconds : null },
  };
  return { propellerRpm: MNOP_RPM, arrivalFuelLb, vsPlanLb: arrivalFuelLb - arrivalTarget, minimumArrivalFuelLb, enrouteSeconds, levels,
    primaryLevelFt, phaseBasis, cruiseBurnLb: cruiseIntegral.burnLb, average: averagePerformance(cruiseIntegral) };
}


export function projectSimBriefCruise(raw, antiIce = 'off') {
  const forecast = projectCruise(raw, antiIce);
  if (!forecast) return null;
  const metric = ['KG', 'KGS'].includes(String(raw.params?.units).toUpperCase());
  const weight = value => number(value) * (metric ? LB_PER_KG : 1);
  const fuel = raw.fuel;
  const block = weight(fuel.plan_ramp);
  const taxi = weight(fuel.taxi);
  const takeoff = weight(fuel.plan_takeoff);
  const zfw = weight(raw.weights.est_zfw);
  const tow = weight(raw.weights.est_tow);
  const maxTakeoff = weight(raw.weights.max_tow);
  const maxLanding = weight(raw.weights.max_ldw);
  const tankCapacity = weight(fuel.max_tanks);
  let suggestedBlockFuelLb = null;
  if ([block, taxi, tankCapacity, maxTakeoff, maxLanding].every(finite) && taxi >= 0
      && Math.abs(block - takeoff - taxi) <= PLAN_ROUNDING_LB) {
    let additionalFuelLb = 0;
    let projection = forecast;
    for (let iteration = 0; iteration < 12; iteration++) {
      const suggestedBlock = block + additionalFuelLb;
      if (suggestedBlock > tankCapacity || tow + additionalFuelLb > maxTakeoff
          || !projection || zfw + projection.arrivalFuelLb > maxLanding) break;
      if (projection.vsPlanLb >= 0) {
        suggestedBlockFuelLb = suggestedBlock;
        break;
      }
      additionalFuelLb += Math.ceil(-projection.vsPlanLb);
      projection = projectCruise(raw, antiIce, additionalFuelLb);
    }
  }
  const blockInputs = [block,taxi,tankCapacity,maxTakeoff,maxLanding].every(finite) && taxi >= 0
    && Math.abs(block - takeoff - taxi) <= PLAN_ROUNDING_LB
    ? { block, takeoff, zfw, maxTakeoff, maxLanding, tankCapacity } : null;
  return { ...forecast, suggestedBlockFuelLb, blockInputs };
}
