import { takeoffFieldPerformance } from './src/takeoff-field.js';
import { correctedTakeoffV1 } from './src/takeoff-v1.js';
import { correctedExtendedTOFL, correctedRetractedTOFL } from './src/takeoff-tofl.js';
import { takeoffClimbLimit } from './src/takeoff-climb.js';
import { takeoffTireLimit } from './src/takeoff-tire.js';
import { staticTakeoffTorque } from './src/takeoff-torque.js';
import { takeoffOeiSegments, evaluateOeiObstacle, oeiServiceCeiling } from './src/oei.js';
import { twoEngineClimb } from './src/two-engine-climb.js';
import { hasRunwayWindInputs, runwayWind } from './src/wind.js';
import { nadpProfile } from './src/nadp.js';

const tryChart = fn => { try { const value = fn(); return value === null || value === undefined || (typeof value === 'number' && !Number.isFinite(value)) ? null : value; } catch { return null; } };
const finite = value => Number.isFinite(value);
const outsideRange = ([, value, min = -Infinity, max = Infinity]) => finite(value) && (value < min || value > max);

export function calculateTakeoffTorque({ oat, altitude, antiIce }) {
  if (!finite(oat) || !finite(altitude) || altitude < -2000 || altitude > 10000 || !['on', 'off'].includes(antiIce)) return null;
  const reading = tryChart(() => staticTakeoffTorque(oat, altitude, antiIce));
  if (!reading) return null;
  return {
    torquePercent: reading.torque,
    propellerRpm: 1700,
    afmPage: antiIce === 'on' ? '5-18' : '5-17',
    chart: antiIce === 'on' ? '2000-960-128' : '2000-960-127',
  };
}

export function analyzeTakeoff(input) {
  const { oat, altitude, weight, flaps, antiIce, antiSkid, runwayGradient, windSpeed, windDirection, runwayHeading, tora,
    nadp = 'standard', obstacleHeight, obstacleDistance, ceilingOat,
    obstacleStarted = Number.isFinite(obstacleHeight) || Number.isFinite(obstacleDistance) } = input;
  const windReady = hasRunwayWindInputs(windSpeed, windDirection, runwayHeading);
  const wind = windReady ? tryChart(() => runwayWind(windSpeed, windDirection, runwayHeading)) : null;
  const headwind = wind?.along;
  const segmentInputsReady = windReady && [oat, altitude, weight].every(finite);
  const segments = wind && segmentInputsReady ? takeoffOeiSegments({ oat, altitude, weight, wind: headwind, antiIce, flaps }) : null;
  const availableSegments = segments ? Object.values(segments).filter(finite).length : 0;
  const oei = {
    segments,
    state: !segmentInputsReady ? 'waiting'
      : availableSegments === 4 ? 'available' : availableSegments > 0 ? 'partial' : 'outside',
    obstacle: { state: 'waiting' },
    ceiling: oeiServiceCeiling({ oat: ceilingOat, weight, antiIce }),
  };
  const tableInputs = [['oat', oat], ['altitude', altitude, -2000, 10000], ['weight', weight, 12000, 14900]];
  const correctionInputs = [['gradient', runwayGradient, -1, 2], ['wind-speed', windSpeed, 0, 60]];
  if (windSpeed > 0 && windDirection !== 'VRB') correctionInputs.push(['wind-direction', windDirection, 0, 360], ['runway-heading', runwayHeading, 0, 360]);
  const inputs = [...tableInputs, ...correctionInputs];
  if (!['extended', 'retracted'].includes(flaps) || !['on', 'off'].includes(antiIce) || !['on', 'off'].includes(antiSkid)
      || !['standard', 'nadp1', 'nadp2'].includes(nadp)) return { valid: false, reason: 'CHECK CONFIGURATION', oei };
  const table = tableInputs.every(field => finite(field[1]) && !outsideRange(field))
    ? tryChart(() => takeoffFieldPerformance(oat, altitude, weight, flaps)) : null;
  const speeds = table ? { vr: table.vr, v2: table.v2, v35: table.v35 } : null;
  const outside = inputs.filter(outsideRange).map(([id]) => id);
  if (outside.length) return { valid: false, reason: 'OUT OF RANGE', fields: outside, speeds, oei };
  const missing = inputs.filter(([, value]) => !finite(value)).map(([id]) => id);
  if (missing.length) return { valid: false, reason: 'ENTER', fields: missing, speeds, oei };
  if (!wind) return { valid: false, reason: 'WIND OUT OF RANGE', speeds, oei };
  if (!table) return { valid: false, reason: 'OUT OF TABLE', oei };
  const correction = { runwayGradient, windComponent: headwind, antiSkid, antiIce };
  const baseline = runwayGradient === 0 && Math.abs(headwind) < 0.000001 && antiSkid === 'on';
  let v1Issue;
  const v1 = baseline ? table.v1 : tryChart(() => correctedTakeoffV1(table.v1, table.vr, correction, flaps, issue => { v1Issue = issue; }));
  const tofl = baseline && antiIce === 'off' ? table.fieldLength : tryChart(() =>
    (flaps === 'extended' ? correctedExtendedTOFL : correctedRetractedTOFL)(table.fieldLength, correction));
  const climbLimit = tryChart(() => takeoffClimbLimit(oat, altitude, antiIce, flaps)?.weight);
  const tireLimit = tryChart(() => takeoffTireLimit(oat, altitude, headwind, flaps)?.weight);
  const torque = calculateTakeoffTorque({ oat, altitude, antiIce })?.torquePercent ?? null;
  const { first, second, third, final } = segments;
  const two = tryChart(() => twoEngineClimb({ oat, altitude, weight, antiIce, flaps }));
  const limitingWeight = climbLimit === null || tireLimit === null ? null : Math.min(14900, climbLimit, tireLimit);
  const runwayMargin = tofl === null || !finite(tora) || tora <= 0 ? null : tora - tofl;
  oei.obstacle = evaluateOeiObstacle({ height: obstacleHeight, distance: obstacleDistance, tofl, runwayGradient, flaps, segments });
  const fails = (runwayMargin !== null && runwayMargin < 0)
    || (limitingWeight !== null && weight > limitingWeight) || oei.obstacle.state === 'fails';
  const incomplete = runwayMargin === null || v1 === null || limitingWeight === null || torque === null
    || oei.state !== 'available' || oei.obstacle.state === 'outside'
    || (obstacleStarted && oei.obstacle.state === 'waiting');
  const dispatch = fails ? 'DOES NOT MEET' : incomplete ? 'INCOMPLETE' : 'PARTIAL';
  const crosswindBound = wind.crosswindLimitKt === undefined ? {} : { crosswindLimitKt: wind.crosswindLimitKt };
  return { valid: true, dispatch, profile: nadpProfile(nadp), wind: { headwind, crosswind: wind.across, ...crosswindBound },
    speeds: { v1, ...speeds }, v1Issue: v1 === null ? v1Issue ?? 'bounds' : null,
    runway: { tofl, tora, margin: runwayMargin },
    limits: { climb: climbLimit, tire: tireLimit, limitingWeight },
    power: { torque }, oei, segments: { first, second, third, final, twoRate: two?.rate ?? null, twoGradient: two?.gradient ?? null },
  };
}
