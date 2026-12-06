import { projectBetweenGuides } from './chart-reading.js';

export const v1CorrectionLimits = {
  gradient: { min: -1, max: 2 },
  wind: { min: -10, max: 30 },
};
const extendedReferences = [93, 95, 97, 99, 101, 103];

// AFM 5-35 scan readings, in KIAS, ordered by the speeds at the zero-gradient
// reference line. Missing entries mark guidelines without a visible trace.
const extendedGradient = [
  [-1, [91.6, 93.3, 95.1, 96.9, 98.6, 100.4]],
  [-0.5, [92.25, 94.15, 96.05, 97.96, 99.82, 101.67]],
  [0, extendedReferences],
  [0.5, [93.85, 95.85, 97.87, 99.94, 101.99, null]],
  [1, [94.59, 96.72, 98.75, 100.79, 102.9, null]],
  [1.5, [95.06, 97.53, 99.58, 101.65, null, null]],
  [2, [95.28, 98.37, 100.48, 102.46, null, null]],
];

// Reported wind components enter the chart directly. Positive is headwind.
const extendedWind = [
  [-10, [94.27, 96.29, 98.29, 100.3, 102.33, 104.34]],
  [0, extendedReferences],
  [10, [92.14, 94.2, 96.23, 98.31, 100.4, 102.46]],
  [20, [91.28, 93.43, 95.54, 97.66, 99.81, 101.94]],
  [30, [90.39, 92.59, 94.78, 96.98, 99.16, 101.38]],
];

// AFM 5-57 scan readings. Values beyond a plotted floor or ceiling retain
// the guide slope only to locate the intersection with that limit.
const retractedReferences = [97, 99, 101, 103, 105, 107, 109];
const retractedGradient = [
  [-1, [95, 96.9, 98.77, 100.59, 102.46, 104.28, 106.1]],
  [-0.5, [96, 97.96, 99.9, 101.81, 103.77, 105.66, 107.53]],
  [0, retractedReferences],
  [0.5, [98.05, 100.06, 102.07, 104.08, 106.08, 108.15, null]],
  [1, [99.18, 101.18, 103.16, 105.14, 107.16, 109.28, null]],
  [1.5, [100.46, 102.38, 104.36, 106.28, 108.25, null, null]],
  [2, [101.75, 103.67, 105.55, 107.37, 109.27, null, null]],
];

const retractedWind = [
  [-10, [99.21, 101.1, 102.9, 104.32, 106.5, 108.42, 110.26]],
  [0, retractedReferences],
  [10, [96.93, 98.89, 100.89, 102.84, 104.83, 106.82, 108.83]],
  [20, [96.86, 98.78, 100.8, 102.72, 104.69, 106.65, 108.67]],
  [30, [96.78, 98.66, 100.65, 102.56, 104.57, 106.47, 108.48]],
];

const retractedAntiSkid = [
  [0, retractedReferences],
  [1, [95.49, 97.58, 99.67, 101.76, 103.75, 105.92, 107.98]],
];

const v1Charts = new Map([
  ['extended', {
    minimumV1: 91, maximumV1: 105, references: extendedReferences, gradient: extendedGradient, wind: extendedWind,
  }],
  ['retracted', {
    minimumV1: 96, maximumV1: 110, references: retractedReferences, gradient: retractedGradient, wind: retractedWind,
  }],
]);

function atSetting(rows, setting, guide) {
  const upper = rows.findIndex(([value]) => value >= setting);
  const [highSetting, highValues] = rows[upper];
  if (highSetting === setting) return highValues[guide];
  const [lowSetting, lowValues] = rows[upper - 1];
  const low = lowValues[guide];
  const high = highValues[guide];
  if (low === null || high === null) return null;
  return low + (high - low) * (setting - lowSetting) / (highSetting - lowSetting);
}

function projectV1(value, setting, rows, reducesSpeed, { references, minimumV1 }) {
  if (setting === 0 || (value === minimumV1 && reducesSpeed)) return value;
  if (value < references[0]) {
    if (!reducesSpeed || value < minimumV1) return null;
    // For reductions, the printed minimum bounds the panel below the first guide.
    const firstTarget = atSetting(rows, setting, 0);
    if (firstTarget === null) return null;
    return projectBetweenGuides(value,
      { lower: minimumV1, upper: references[0] },
      { lower: minimumV1, upper: Math.max(minimumV1, firstTarget) });
  }
  if (value > references.at(-1)) return null;

  const upper = references.findIndex(speed => speed >= value);
  const upperTarget = atSetting(rows, setting, upper);
  if (references[upper] === value) return upperTarget;
  const lowerTarget = atSetting(rows, setting, upper - 1);
  if (lowerTarget === null || upperTarget === null) return null;

  return projectBetweenGuides(value,
    { lower: references[upper - 1], upper: references[upper] },
    { lower: lowerTarget, upper: upperTarget });
}

export function correctedTakeoffV1(baseline, rotation, { runwayGradient, windComponent, antiSkid }, flaps = 'extended', reportIssue = () => {}) {
  const chart = v1Charts.get(flaps);
  if (!chart) throw new TypeError('Unknown flap setting.');
  const { minimumV1, maximumV1, gradient, wind } = chart;
  // Table interpolation can leave an exact integer a few ulps off a grid line.
  const whole = Math.round(baseline);
  if (Math.abs(baseline - whole) < 1e-9) baseline = whole;
  if (Math.abs(rotation - minimumV1) < 1e-9) rotation = minimumV1;
  const within = (value, min, max) => Number.isFinite(value) && value >= min && value <= max;
  if (!within(baseline, minimumV1, maximumV1) || !within(rotation, minimumV1, Infinity) ||
      !within(runwayGradient, v1CorrectionLimits.gradient.min, v1CorrectionLimits.gradient.max) ||
      !within(windComponent, v1CorrectionLimits.wind.min, v1CorrectionLimits.wind.max) ||
      !['on', 'off'].includes(antiSkid)) throw new RangeError('Input is outside the V1 chart.');

  const afterGradient = projectV1(baseline, runwayGradient, gradient, runwayGradient < 0, chart);
  if (afterGradient === null) { reportIssue('gradient'); return null; }
  const afterWind = projectV1(Math.max(minimumV1, afterGradient), windComponent, wind, windComponent > 0, chart);
  if (afterWind === null || afterWind > maximumV1) {
    reportIssue(windComponent < 0 && afterGradient < chart.references[0] ? 'tailwind-guide' : 'wind');
    return null;
  }

  let afterAntiSkid = afterWind;
  if (antiSkid === 'off') {
    if (flaps === 'extended') {
      afterAntiSkid -= 1.5;
    } else if (afterWind <= retractedReferences[0]) {
      // The first OFF guide already falls below the minimum V1 line.
      afterAntiSkid = minimumV1;
    } else {
      afterAntiSkid = projectV1(afterWind, 1, retractedAntiSkid, true, chart);
      if (afterAntiSkid === null) { reportIssue('anti-skid'); return null; }
    }
  }
  return Math.min(rotation, Math.max(minimumV1, afterAntiSkid));
}
