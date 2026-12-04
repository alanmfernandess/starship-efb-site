import { takeoffFieldPerformance } from './src/takeoff-field.js';
import { correctedTakeoffV1 } from './src/takeoff-v1.js';
import { correctedExtendedTOFL, correctedRetractedTOFL } from './src/takeoff-tofl.js';
import { takeoffClimbLimit } from './src/takeoff-climb.js';
import { takeoffTireLimit } from './src/takeoff-tire.js';
import { staticTakeoffTorque } from './src/takeoff-torque.js';
import { takeoffOeiSegments, evaluateOeiObstacle, oeiServiceCeiling } from './src/oei.js';
import { twoEngineClimb } from './src/two-engine-climb.js';
import { windComponents } from './src/wind.js';
import { nadpProfile } from './src/nadp.js';

const tryChart = fn => { try { const value = fn(); return value === null || value === undefined || (typeof value === 'number' && !Number.isFinite(value)) ? null : value; } catch { return null; } };
const finite = value => Number.isFinite(value);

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
    nadp = 'standard', obstacleHeight, obstacleDistance, ceilingOat } = input;
  const wind = windSpeed === 0 ? { along: 0, across: 0 }
    : tryChart(() => windComponents(windSpeed, windDirection, runwayHeading));
  const headwind = wind?.along;
  const segmentInputsReady = [oat, altitude, weight, windSpeed].every(finite)
    && (windSpeed === 0 || [windDirection, runwayHeading].every(finite));
  const segments = wind && segmentInputsReady ? takeoffOeiSegments({ oat, altitude, weight, wind: headwind, antiIce, flaps }) : null;
  const oei = {
    segments,
    state: !segmentInputsReady ? 'waiting'
      : segments && Object.values(segments).every(finite) ? 'available' : 'outside',
    obstacle: { state: 'waiting' },
    ceiling: oeiServiceCeiling({ oat: ceilingOat, weight, antiIce }),
  };
  if (![oat, altitude, weight, runwayGradient, windSpeed].every(finite)
      || (windSpeed !== 0 && ![windDirection, runwayHeading].every(finite))
      || !['extended', 'retracted'].includes(flaps) || !['on', 'off'].includes(antiIce) || !['on', 'off'].includes(antiSkid)
      || !['standard', 'nadp1', 'nadp2'].includes(nadp)
      || altitude < 0 || altitude > 10000 || weight < 12000 || weight > 14900 || runwayGradient < -1 || runwayGradient > 2
      || windSpeed < 0 || windSpeed > 60 || windDirection < 0 || windDirection > 360 || runwayHeading < 0 || runwayHeading > 360) {
    return { valid: false, reason: 'WAITING', oei };
  }
  if (!wind) return { valid: false, reason: 'WIND OUT OF RANGE', oei };
  const table = tryChart(() => takeoffFieldPerformance(oat, altitude, weight, flaps));
  if (!table) return { valid: false, reason: 'OUT OF TABLE', oei };
  const correction = { runwayGradient, windComponent: headwind, antiSkid, antiIce };
  const baseline = runwayGradient === 0 && Math.abs(headwind) < 0.000001 && antiSkid === 'on';
  const v1 = baseline ? table.v1 : tryChart(() => correctedTakeoffV1(table.v1, table.vr, correction, flaps));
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
    || oei.state !== 'available' || oei.obstacle.state === 'outside';
  const dispatch = fails ? 'DOES NOT MEET' : incomplete ? 'INCOMPLETE' : 'PARTIAL';
  return { valid: true, dispatch, profile: nadpProfile(nadp), wind: { headwind, crosswind: wind.across },
    speeds: { v1, vr: table.vr, v2: table.v2, v35: table.v35 },
    runway: { tofl, tora, margin: runwayMargin },
    limits: { climb: climbLimit, tire: tireLimit, limitingWeight },
    power: { torque }, oei, segments: { first, second, third, final, twoRate: two?.rate ?? null, twoGradient: two?.gradient ?? null },
  };
}
