// AFM Model 2000 §II p. 2-9 and §IV p. 4-33: MNOP is 80% torque,
// 1,600 propeller RPM. The AFM states FAR Part 36 noise compliance at MNOP.
// The AAL windows below are generic NADP examples from Transport Canada AIM
// §7.7.3, not aircraft-specific climb-performance data.
export const NADP_START_AAL_FT = 800;
export const NADP_TOP_AAL_FT = 3000;

export const MNOP = Object.freeze({ torquePercent: 80, propellerRpm: 1600 });

export function nadpProfile(mode) {
  if (mode === 'standard') return null;
  if (mode !== 'nadp1' && mode !== 'nadp2') throw new RangeError('Unknown NADP profile.');
  return Object.freeze({
    mode,
    mnop: MNOP,
    earliestNoiseProcedureAalFt: NADP_START_AAL_FT,
    accelerationAalFt: mode === 'nadp1'
      ? Object.freeze({ min: NADP_TOP_AAL_FT, max: NADP_TOP_AAL_FT })
      : Object.freeze({ min: NADP_START_AAL_FT, max: NADP_TOP_AAL_FT }),
    // No AFM chart in the supplied set maps MNOP to climb gradient.
    climbPerformanceAtMnop: null,
  });
}
