import { metarBody, steadyMetarWind } from './src/metar-wind.js';
import { readDecimal } from './units.js';

export function importWindDirection(field, weather, metar, airportIcao) {
  // Older uplink responses preserve the speed and raw METAR but give VRB no numeric direction.
  const reported = steadyMetarWind(metarBody(metar, airportIcao));
  const variable = reported?.from === 'VRB' && weather?.windSpeedKt > 0
    && weather.windSpeedKt === reported.speedKt && weather.windDirectionDeg == null;
  field.value = variable ? 'VRB' : String(weather?.windDirectionDeg ?? '');
}

export function runwayWindDirection(field) {
  const variable = field.value.trim().toUpperCase() === 'VRB';
  field.parentElement.querySelector('.unit').hidden = variable;
  return variable ? 'VRB' : readDecimal(field.value);
}

export function formatRunwayCrosswind(across, crosswindLimitKt, format) {
  if (Number.isFinite(crosswindLimitKt)) return `≤${format(crosswindLimitKt, 0, 'ceil')}`;
  return format(Number.isFinite(across) ? Math.abs(across) : null);
}
