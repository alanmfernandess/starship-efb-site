import { projectBetweenGuides } from './chart-reading.js';

export const takeoffTOFLLimits = {
  gradient: { min: -1, max: 2 },
  wind: { min: -10, max: 30 },
};

const toflGuides = [2500, 3000, 3500, 4000, 4500, 5000, 5500, 6000, 6500];
const toflMinimum = 2000;
const toflMaximum = 7500;

// AFM 5-56 scan readings in feet, in order of length at the reference line.
const toflGradient = [
  [-1, [2436, 2904, 3375, 3851, 4309, 4787, 5258, 5730, 6203]],
  [-0.5, [2462, 2948, 3431, 3919, 4407, 4897, 5374, 5861, 6351]],
  [0, toflGuides],
  [0.5, [2574, 3087, 3604, 4116, 4629, 5147, 5671, 6185, null]],
  [1, [2651, 3185, 3717, 4251, 4778, 5314, 5849, 6373, null]],
  [1.5, [2746, 3280, 3827, 4372, 4917, 5469, 6022, null, null]],
  [2, [2821, 3383, 3941, 4497, 5045, 5617, null, null, null]],
];

const toflHeadwind = [
  [0, toflGuides],
  [10, [2327, 2807, 3289, 3772, 4252, 4733, 5218, 5703, 6192]],
  [20, [2157, 2622, 3083, 3549, 4012, 4477, 4941, 5409, 5874]],
  [30, [2000, 2435, 2884, 3334, 3783, 4225, 4675, 5125, 5574]],
];

// Tailwind guides end at the 10 kt line or the 7,500 ft plot edge.
const toflTailwind = [
  [10, 3064], [10, 3974], [10, 4750], [10, 5447], [10, 6114],
  [10, 6676], [10, 7178], [8.9, 7500], [6.6, 7500],
];

const toflAntiSkidGuides = [2000, ...toflGuides, 7000];
const toflAntiSkidOff = [2198, 2710, 3226, 3741, 4258, 4774, 5290, 5813, 6331, 6850, 7365];

// AFM 5-34 scan readings. Keep each panel's guides in its own reference order.
const extendedTOFLGradientGuides = [3000, 3500, 4000, 4500, 5000, 5500];
const extendedTOFLGradient = [
  [-1, [3000, 3500, 4000, 4500, 5000, 5370]],
  [0, extendedTOFLGradientGuides],
  [0.5, [3090, 3670, 4245, 4825, 5425, null]],
  [1, [3180, 3840, 4515, 5180, 5860, null]],
  [1.5, [3270, 4030, 4805, 5555, null, null]],
  [2, [3355, 4220, 5100, 6000, null, null]],
];

const extendedTOFLHeadwindGuides = [2500, 3000, 3500, 4000, 4500, 5000, 5500, 6000];
const extendedTOFLHeadwind = [
  [0, extendedTOFLHeadwindGuides],
  [10, [2310, 2790, 3270, 3750, 4220, 4705, 5180, 5665]],
  [20, [2130, 2595, 3050, 3505, 3960, 4420, 4875, 5340]],
  [30, [null, 2385, 2830, 3270, 3700, 4135, 4570, 5000]],
];
const extendedTOFLTailwindGuides = [2500, 3000, 3500, 4000, 4500, 5000, 5500];
const extendedTOFLTailwind = [
  [10, 2780], [10, 4030], [10, 4845], [10, 5605], [10, 6375], [10, 7120], [9.5, 7500],
];
const extendedTOFLAntiSkidGuides = [...extendedTOFLHeadwindGuides, 6500];
const extendedTOFLAntiSkidOff = [2780, 3405, 3890, 4455, 5005, 5510, 6040, 6595, 7115];

function toflAtSetting(rows, setting, index) {
  const upper = rows.findIndex(([value]) => value >= setting);
  const [highSetting, highValues] = rows[upper];
  if (highSetting === setting) return highValues[index];
  const [lowSetting, lowValues] = rows[upper - 1];
  const low = lowValues[index];
  const high = highValues[index];
  if (low === null || high === null) return null;
  return low + (high - low) * (setting - lowSetting) / (highSetting - lowSetting);
}

function projectTOFL(value, references, guideAtIndex) {
  const upper = references.findIndex(guide => guide >= value);
  if (upper < 0 || value < references[0]) return null;
  const upperTarget = guideAtIndex(upper);
  if (references[upper] === value) return upperTarget;
  const lowerTarget = guideAtIndex(upper - 1);
  if (lowerTarget === null || upperTarget === null) return null;
  return projectBetweenGuides(value,
    { lower: references[upper - 1], upper: references[upper] },
    { lower: lowerTarget, upper: upperTarget });
}

function projectTOFLTailwind(length, tailwind, guides, traces) {
  // Where a higher trace crosses the top of the plot, the allowable portion
  // still ends at 7,500 ft. Find that reference coordinate before projecting.
  const tailwindReferences = [];
  const tailwindTargets = [];
  for (const [index, [endWind, endLength]] of traces.entries()) {
    const reference = guides[index];
    const rate = (endLength - reference) / endWind;
    const target = reference + rate * tailwind;
    if (target > toflMaximum) {
      const lowerTarget = tailwindTargets.at(-1);
      const lowerReference = tailwindReferences.at(-1);
      if (lowerTarget < toflMaximum) {
        const fraction = (toflMaximum - lowerTarget) / (target - lowerTarget);
        tailwindReferences.push(lowerReference + fraction * (reference - lowerReference));
        tailwindTargets.push(toflMaximum);
      }
      break;
    }
    tailwindReferences.push(reference);
    tailwindTargets.push(target);
  }
  return projectTOFL(length, tailwindReferences, index => tailwindTargets[index]);
}

function createTOFLCorrection({
  flaps, gradientGuides, gradient, headwindGuides, headwind, tailwindGuides, tailwind,
  antiSkidGuides, antiSkidOff, antiIceFactor,
}) {
  return (baseline, { runwayGradient, windComponent, antiSkid, antiIce }) => {
    const within = (value, { min, max }) => Number.isFinite(value) && value >= min && value <= max;
    if (!within(baseline, { min: toflMinimum, max: toflMaximum }) ||
        !within(runwayGradient, takeoffTOFLLimits.gradient) ||
        !within(windComponent, takeoffTOFLLimits.wind) ||
        !['on', 'off'].includes(antiSkid) || !['on', 'off'].includes(antiIce)) {
      throw new RangeError(`Input is outside the ${flaps} TOFL chart.`);
    }

    // AFM 5-34: the downhill panel is horizontal between the 2,500
    // and 3,000 ft reference lines. Apply zero downhill credit here.
    const flatDownhill = flaps === 'extended' && runwayGradient < 0
      && baseline >= 2500 && baseline < gradientGuides[0];
    const afterGradient = runwayGradient === 0 || flatDownhill ? baseline
      : projectTOFL(baseline, gradientGuides, index => toflAtSetting(gradient, runwayGradient, index));
    if (afterGradient === null) return null;

    let afterWind = afterGradient;
    if (windComponent > 0) {
      afterWind = projectTOFL(afterGradient, headwindGuides, index => toflAtSetting(headwind, windComponent, index));
    }
    if (windComponent < 0) {
      afterWind = projectTOFLTailwind(afterGradient, -windComponent, tailwindGuides, tailwind);
    }
    if (afterWind === null) return null;

    const afterAntiSkid = antiSkid === 'on' ? afterWind
      : projectTOFL(afterWind, antiSkidGuides, index => antiSkidOff[index]);
    if (afterAntiSkid === null) return null;

    return antiIce === 'on' ? afterAntiSkid * antiIceFactor : afterAntiSkid;
  };
}

export const correctedRetractedTOFL = createTOFLCorrection({
  flaps: 'retracted',
  gradientGuides: toflGuides,
  gradient: toflGradient,
  headwindGuides: toflGuides,
  headwind: toflHeadwind,
  tailwindGuides: toflGuides,
  tailwind: toflTailwind,
  antiSkidGuides: toflAntiSkidGuides,
  antiSkidOff: toflAntiSkidOff,
  antiIceFactor: 1.03,
});

export const correctedExtendedTOFL = createTOFLCorrection({
  flaps: 'extended',
  gradientGuides: extendedTOFLGradientGuides,
  gradient: extendedTOFLGradient,
  headwindGuides: extendedTOFLHeadwindGuides,
  headwind: extendedTOFLHeadwind,
  tailwindGuides: extendedTOFLTailwindGuides,
  tailwind: extendedTOFLTailwind,
  antiSkidGuides: extendedTOFLAntiSkidGuides,
  antiSkidOff: extendedTOFLAntiSkidOff,
  antiIceFactor: 1.04,
});
