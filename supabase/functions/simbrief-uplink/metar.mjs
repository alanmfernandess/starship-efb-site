const FT_PER_M = 1 / 0.3048;
const ISA_T0_K = 288.15;
const ISA_L_K_PER_M = 0.0065;
const ISA_P0_HPA = 1013.25;
const ISA_EXPONENT = 5.2558797;

// ISA barometric reduction. QNH and field elevation imply station pressure;
// inversion against 1013.25 hPa gives pressure altitude. This is a derived
// atmosphere quantity, not a Starship-specific performance correction.
export function pressureAltitudeFromQnh(elevationFt, qnhHpa) {
  if (!Number.isFinite(elevationFt) || elevationFt < -1500 || elevationFt > 15000 ||
      !Number.isFinite(qnhHpa) || qnhHpa < 870 || qnhHpa > 1085) return null;
  const elevationM = elevationFt / FT_PER_M;
  const stationFactor = 1 - ISA_L_K_PER_M * elevationM / ISA_T0_K;
  const stationPressure = qnhHpa * stationFactor ** ISA_EXPONENT;
  const pressureAltitudeM = ISA_T0_K / ISA_L_K_PER_M *
    (1 - (stationPressure / ISA_P0_HPA) ** (1 / ISA_EXPONENT));
  return Number.isFinite(pressureAltitudeM) ? Math.round(pressureAltitudeM * FT_PER_M / 10) * 10 : null;
}

export function parseDepartureMetar(report, originIcao, elevationFt = NaN) {
  if (typeof report !== 'string' || typeof originIcao !== 'string') return null;
  const tokens = report.toUpperCase().trim().split(/\s+/);
  if (tokens[0] === 'METAR' || tokens[0] === 'SPECI') tokens.shift();
  if (tokens[0] !== originIcao.toUpperCase()) return null;
  const end = tokens.indexOf('RMK');
  const body = end < 0 ? tokens : tokens.slice(0, end);
  const temperatureToken = body.find(token => /^(M?\d{2})\/(M?\d{2}|\/\/)$/.test(token));
  const windToken = body.find(token => /^(\d{3}|VRB)\d{2,3}(?:G\d{2,3})?KT$/.test(token));
  const pressureToken = body.find(token => /^(?:Q\d{4}|A\d{4})$/.test(token));
  const oatC = temperatureToken
    ? Number(temperatureToken.split('/')[0].replace('M', '-')) : null;
  const windMatch = windToken?.match(/^(\d{3}|VRB)(\d{2,3})(?:G\d{2,3})?KT$/);
  // A single steady-wind input cannot represent both sustained wind and gust;
  // leave gusty conditions for explicit pilot entry instead of hiding the gust.
  const hasGust = windToken?.includes('G') ?? false;
  const windDirectionDeg = !hasGust && windMatch?.[1] !== 'VRB' && windMatch ? Number(windMatch[1]) : null;
  const windSpeedKt = !hasGust && windMatch ? Number(windMatch[2]) : null;
  const qnhHpa = pressureToken?.startsWith('Q') ? Number(pressureToken.slice(1))
    : pressureToken?.startsWith('A') ? Number(pressureToken.slice(1)) / 100 * 33.8638866667 : null;
  return {
    oatC: Number.isFinite(oatC) && oatC >= -80 && oatC <= 60 ? oatC : null,
    windDirectionDeg: Number.isFinite(windDirectionDeg) && windDirectionDeg >= 0 && windDirectionDeg <= 360 ? windDirectionDeg : null,
    windSpeedKt: Number.isFinite(windSpeedKt) && windSpeedKt >= 0 && windSpeedKt <= 60 ? windSpeedKt : null,
    pressureAltitudeFt: pressureAltitudeFromQnh(elevationFt, qnhHpa),
  };
}
