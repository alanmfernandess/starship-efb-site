import { metarBody, reportedMetarWind, steadyMetarWind } from './src/metar-wind.js';
import { readDecimal } from './units.js';

export function importWindDirection(field, weather, metar, airportIcao) {
  // Older uplink responses preserve the speed and raw METAR but give VRB no numeric direction.
  const reported = steadyMetarWind(metarBody(metar, airportIcao));
  const variable = reported?.from === 'VRB' && weather?.windSpeedKt > 0
    && weather.windSpeedKt === reported.speedKt && weather.windDirectionDeg == null;
  field.value = variable ? 'VRB' : String(weather?.windDirectionDeg ?? '');
}

export function importTakeoffWind(field, weather, metar, airportIcao) {
  const reported = reportedMetarWind(metarBody(metar, airportIcao));
  const direction = weather?.windDirectionDeg;
  const speed = weather?.windSpeedKt;
  // Legacy uplinks omit both wind values for gusty reports. F1 uses the sustained speed.
  if (reported && reported.gustKt > reported.speedKt && Number.isInteger(reported.from)
    && reported.from > 0 && reported.from <= 360 && reported.speedKt > 0 && reported.speedKt <= 60
    && (direction == null || direction === reported.from) && (speed == null || speed === reported.speedKt)) {
    field.value = String(reported.from);
    return reported.speedKt;
  }
  importWindDirection(field, weather, metar, airportIcao);
  return speed;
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
