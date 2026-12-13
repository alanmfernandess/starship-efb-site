import { closeInClimbRequirement } from './close-in.js';
import { firstSegmentGradient } from './first-segment.js';
import { secondSegmentGradient } from './second-segment.js';
import { thirdSegmentDistance } from './third-segment.js';
import { finalSegmentGradient } from './final-segment.js';
import { readTrace } from './takeoff-segment.js';

const FEET_PER_NM = 1852 / 0.3048;
const TRANSITION_HEIGHT_FT = 400;
export const OBSTACLE_CLEARANCE_FT = 35;

function tryChart(read) {
  try {
    return read() ?? null;
  } catch (error) {
    if (error instanceof RangeError) return null;
    throw error;
  }
}

export function takeoffOeiSegments(input) {
  return {
    first: tryChart(() => firstSegmentGradient(input)),
    second: tryChart(() => secondSegmentGradient(input)),
    third: tryChart(() => thirdSegmentDistance(input)),
    final: tryChart(() => finalSegmentGradient(input)),
  };
}

// AFM 5-40, straight guide fits: [ft intercept, ft/NM slope], 1% through 10%.
const extendedGuides = [
  [35.313, 60.351], [35.384, 121.146], [36.31, 181.845], [35.859, 242.306],
  [32.345, 303.857], [29.117, 363.802], [27.184, 423.541], [23.239, 486.842],
  [25.386, 547.491], [27.537, 607.746],
];

// AFM 5-62: heights at 2 NM for 1%/2%, then distances at 400 ft for 3%–11%.
// Each guide has a rise/run fixed by its printed gradient.
const retractedGuides = [
  [155, 2], [277, 2], [400, 2], [400, 1.515], [400, 1.222], [400, 1.034],
  [400, 0.902], [400, 0.792], [400, 0.699], [400, 0.627], [400, 0.563],
].map(([height, distance], index) => {
  const slope = (index + 1) * FEET_PER_NM / 100;
  return [height - slope * distance, slope];
});

function secondSegmentRequirement(guides, height, distanceNm) {
  if (distanceNm > 2) return null;
  const heights = guides.map(([intercept, slope], index) => [
    intercept + slope * distanceNm, index + 1,
  ]);
  return readTrace(heights, height);
}

function distanceTo400(guides, gradient) {
  if (!Number.isFinite(gradient) || gradient < 1 || gradient > guides.length) return null;
  const [lowIntercept, lowSlope] = guides[Math.floor(gradient) - 1];
  const [highIntercept, highSlope] = guides[Math.ceil(gradient) - 1];
  const fraction = gradient % 1;
  const intercept = lowIntercept + fraction * (highIntercept - lowIntercept);
  const slope = lowSlope + fraction * (highSlope - lowSlope);
  const distance = (TRANSITION_HEIGHT_FT - intercept) / slope;
  return distance <= 2 + 1e-9 ? distance * FEET_PER_NM : null;
}

function compareGradients(segment, required, available) {
  if (!Number.isFinite(required) || !Number.isFinite(available)) return { state: 'outside' };
  const margin = available - required;
  return { state: margin >= 0 ? 'meets' : 'fails', segment, required, available, margin, unit: 'pp' };
}

export function evaluateOeiObstacle({ height, distance, tofl, runwayGradient, flaps, segments }) {
  if (![height, distance].every(Number.isFinite)) return { state: 'waiting' };
  if (height < 0 || distance <= 0) return { state: 'outside' };
  if (!Number.isFinite(tofl) || !Number.isFinite(runwayGradient)) return { state: 'waiting' };
  if (tofl <= 0 || !['extended', 'retracted'].includes(flaps) || !segments) return { state: 'outside' };
  const requiredHeight = height + OBSTACLE_CLEARANCE_FT + Math.max(0, -runwayGradient) * tofl / 100;
  const fromReferenceZero = distance - tofl;
  if (requiredHeight > 1500 || fromReferenceZero <= 0) return { state: 'outside' };
  const guides = flaps === 'extended' ? extendedGuides : retractedGuides;

  if (requiredHeight < TRANSITION_HEIGHT_FT) {
    if (fromReferenceZero <= 1000) {
      if (requiredHeight > 100) return { state: 'outside' };
      const requirement = closeInClimbRequirement({ distance: fromReferenceZero, height: requiredHeight, flaps });
      if (!requirement) return { state: 'outside' };
      const { segment, gradient } = requirement;
      return compareGradients(segment, gradient, segments[segment]);
    }
    const required = secondSegmentRequirement(guides, requiredHeight, fromReferenceZero / FEET_PER_NM);
    return compareGradients('second', required, segments.second);
  }

  const startOfAcceleration = distanceTo400(guides, segments.second);
  if (startOfAcceleration === null) return { state: 'outside' };
  if (requiredHeight === TRANSITION_HEIGHT_FT) {
    const margin = fromReferenceZero - startOfAcceleration;
    return { state: margin > 0 ? 'meets' : 'fails', segment: 'second', margin, unit: 'ft' };
  }

  if (!Number.isFinite(segments.third)) return { state: 'outside' };
  const finalDistance = fromReferenceZero - startOfAcceleration - segments.third * FEET_PER_NM;
  if (finalDistance <= 0) return { state: 'fails', segment: 'third' };
  const required = (requiredHeight - TRANSITION_HEIGHT_FT) / (finalDistance / FEET_PER_NM) * 0.0165;
  return compareGradients('final', required, segments.final);
}

// AFM 5-67. Each row contains weight in lb and [OAT °C, ordinate in scan pixels].
// The 180 dpi scan has 31,000 ft at y=383 and 5,000 ft at y=1319.
const ceilingTraces = [
  [12000, [[-74, 419], [-70, 434], [-60, 476], [-50, 523], [-40, 570], [-30, 621],
    [-20, 678], [-10, 740], [0, 808], [10, 880], [20, 959], [22, 975]]],
  [13000, [[-70, 486], [-60, 536], [-50, 585], [-40, 634], [-30, 682],
    [-20, 738], [-10, 800], [0, 859], [10, 929], [20, 1011], [25, 1054], [27, 1074]]],
  [14000, [[-66, 568], [-60, 600], [-50, 646], [-40, 695], [-30, 746],
    [-20, 800], [-10, 853], [0, 910], [10, 975], [20, 1051], [30, 1135], [33, 1164]]],
  [14900, [[-61, 649], [-60, 657], [-50, 702], [-40, 749], [-30, 804], [-20, 859],
    [-10, 904], [0, 958], [10, 1024], [20, 1101], [30, 1181], [40, 1289], [42, 1319]]],
];

export function oeiServiceCeiling({ oat, weight, antiIce }) {
  if (![oat, weight].every(Number.isFinite) || weight < 12000 || weight > 14900) return null;
  if (!['on', 'off'].includes(antiIce)) return null;
  const upper = ceilingTraces.findIndex(([chartWeight]) => chartWeight >= weight);
  const highY = readTrace(ceilingTraces[upper][1], oat);
  if (highY === null) return null;
  let y = highY;
  if (ceilingTraces[upper][0] !== weight) {
    const [lowWeight, trace] = ceilingTraces[upper - 1];
    const lowY = readTrace(trace, oat);
    if (lowY === null) return null;
    y = lowY + (highY - lowY) * (weight - lowWeight) / (ceilingTraces[upper][0] - lowWeight);
  }
  const altitude = 31000 - (y - 383) * (26000 / 936);
  return altitude - (antiIce === 'on' ? 1400 : 0);
}
