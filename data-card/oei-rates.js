// Airspeed conversion for the simulator estimates. IAS is treated as CAS.
const METRES_PER_FOOT = 0.3048;
const METRES_PER_NAUTICAL_MILE = 1852;
const SEA_LEVEL_TEMPERATURE_K = 288.15;
const GAS_CONSTANT = 287.05287;
const GAMMA = 1.4;
const TAKEOFF_TRANSITION_FT = 400;

export function estimatedTasKt(kias, pressureAltitudeFt, oatC) {
  if (![kias, pressureAltitudeFt, oatC].every(Number.isFinite) || kias <= 0 || oatC <= -273.15) return null;
  const standardTemperature = SEA_LEVEL_TEMPERATURE_K - 0.0065 * pressureAltitudeFt * METRES_PER_FOOT;
  if (standardTemperature <= 0) return null;
  const pressureRatio = (standardTemperature / SEA_LEVEL_TEMPERATURE_K) ** 5.25588;
  const seaLevelSoundSpeed = Math.sqrt(GAMMA * GAS_CONSTANT * SEA_LEVEL_TEMPERATURE_K);
  const calibratedMach = kias * METRES_PER_NAUTICAL_MILE / 3600 / seaLevelSoundSpeed;
  const impactRatio = (1 + 0.2 * calibratedMach ** 2) ** 3.5 - 1;
  const mach = Math.sqrt(5 * ((1 + impactRatio / pressureRatio) ** (2 / 7) - 1));
  return mach * Math.sqrt(GAMMA * GAS_CONSTANT * (oatC + 273.15)) * 3600 / METRES_PER_NAUTICAL_MILE;
}

export function gradientGainFtPerNm(gradient) {
  return Number.isFinite(gradient) ? gradient / 100 * METRES_PER_NAUTICAL_MILE / METRES_PER_FOOT : null;
}

export function estimatedApproachRate({ gradient, vref, altitudeFt, oatC }) {
  const tas = estimatedTasKt(vref, altitudeFt, oatC);
  const gain = gradientGainFtPerNm(gradient);
  return Number.isFinite(gain) && Number.isFinite(tas)
    ? gain * tas / Math.hypot(1, gradient / 100) / 60
    : null;
}

export function finalBlueLineReference(pressureAltitudeFt) {
  // AFM 3-3 gives the 14,900 lb reference. Use pressure altitude as a
  // proxy for altitude MSL at the nominal 400 ft entry in this estimate.
  return Number.isFinite(pressureAltitudeFt)
    ? 130 - 0.55 * Math.max(0, pressureAltitudeFt + TAKEOFF_TRANSITION_FT) / 1000
    : null;
}

export function estimatedTakeoffNetRate({ gradient, speed, altitudeFt, oatC, windSpeed, windDirection, runwayHeading, final }) {
  if (!Number.isFinite(altitudeFt)) return null;
  const tas = estimatedTasKt(speed, altitudeFt + (final ? TAKEOFF_TRANSITION_FT : 0), oatC);
  const gain = gradientGainFtPerNm(gradient);
  if (![tas, gain, windSpeed].every(Number.isFinite) || windSpeed < 0) return null;
  if (windSpeed === 0) return gain * tas / 60;
  if (![windDirection, runwayHeading].every(angle => Number.isFinite(angle) && angle >= 0 && angle <= 360)) return null;
  const angle = (windDirection - runwayHeading) * Math.PI / 180;
  const crosswind = windSpeed * Math.sin(angle);
  if (Math.abs(crosswind) >= tas) return null;
  // TAS approximates its horizontal component at these small climb angles.
  const groundspeed = Math.sqrt(tas ** 2 - crosswind ** 2) - windSpeed * Math.cos(angle);
  return groundspeed > 0 ? gain * groundspeed / 60 : null;
}

export function estimateGearUpConditions(fieldAltitudeFt, fieldOatC, heightAglFt) {
  if (![fieldAltitudeFt, fieldOatC, heightAglFt].every(Number.isFinite) || heightAglFt < 0) return null;
  return { altitudeFt: fieldAltitudeFt + heightAglFt, oatC: fieldOatC - 2 * heightAglFt / 1000 };
}
