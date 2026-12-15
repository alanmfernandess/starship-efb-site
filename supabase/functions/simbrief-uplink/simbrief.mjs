import { parseDepartureMetar } from './metar.mjs';
import { importF6Navlog, importF6Routes } from './f6-navlog.mjs';
import { plannedEnrouteSeconds, projectSimBriefCruise } from './cruise.mjs';

const code = value => typeof value === 'string' && /^[A-Z]{4}$/.test(value.toUpperCase()) ? value.toUpperCase() : null;
const text = value => typeof value === 'string' && value.trim() ? value.trim() : null;
const number = value => value === '' || value == null ? NaN : Number(value);
const runwayCode = value => /^(0[1-9]|[12]\d|3[0-6])[LRC]?$/.test(text(value)?.trim().toUpperCase() ?? '')
  ? text(value).trim().toUpperCase() : null;
const bounded = (x, min, max) => Number.isFinite(x) && x >= min && x <= max ? x : null;

function selectRunway(airport, icao, analysis) {
  const conditions = code(analysis?.conditions?.airport_icao) === icao ? analysis.conditions : null;
  const runway = runwayCode(airport.plan_rwy || airport.runway)
    ?? runwayCode(conditions?.planned_runway);
  const candidates = Array.isArray(analysis?.runway) ? analysis.runway : [analysis?.runway];
  const matches = conditions && runway !== null ? candidates.filter(r => runwayCode(r?.identifier) === runway) : [];
  return { runway, selected: matches.length === 1 ? matches[0] : null, conditions, candidates };
}

function magneticCourses(runway, selected, candidates) {
  if (!selected) return {};
  const suffix = runway.slice(2);
  const opposite = String((Number(runway.slice(0, 2)) + 17) % 36 + 1).padStart(2, '0')
    + ({ L: 'R', R: 'L', C: 'C' }[suffix] ?? '');
  const oppositeRows = candidates.filter(row => runwayCode(row?.identifier) === opposite);
  const courseOf = row => {
    const value = row?.magnetic_course;
    return typeof value === 'number' || text(value) !== null ? bounded(number(value), 0, 360) : null;
  };
  const course = courseOf(selected);
  const direct = oppositeRows.length === 1 ? courseOf(oppositeRows[0]) : null;
  if (course === null && direct === null) return {};
  const inferred = direct === null;
  return { magneticCourses: { runway, opposite, course, oppositeCourse: inferred ? (course + 180) % 360 : direct, inferred } };
}

function runwayDistanceUnit(report) {
  if (typeof report !== 'string') return null;
  // The TLR's landing runway headers label the length unit shared by its takeoff and landing data.
  const units = new Set();
  for (const [, lengths] of report.matchAll(/^[ \t]*OAT((?:[ \t]+\d+[ \t]+(?:FT|M))+)[ \t]*\r?$/gm)) {
    for (const [, unit] of lengths.matchAll(/\b(FT|M)\b/g)) units.add(unit);
  }
  if (units.size !== 1) return null;
  return units.has('M') ? 'M' : 'FT';
}

function declaredDistance(runway, key, distanceUnit) {
  if (distanceUnit === null) return null;
  const toFt = value => number(value) / (distanceUnit === 'M' ? 0.3048 : 1);
  const runwayLengthFt = toFt(runway?.length);
  const distanceFt = bounded(toFt(runway?.[key]), 1, 20000);
  return distanceFt !== null && (!Number.isFinite(runwayLengthFt) || distanceFt <= runwayLengthFt) ? distanceFt : null;
}

function landingInputs(raw, destination, units, distanceUnit, takeoffWeight, cruiseOff, cruiseOn) {
  const metric = ['KG', 'KGS'].includes(units);
  const toLb = value => number(value) / (metric ? 0.45359237 : 1);
  const { runway, selected, conditions, candidates } = selectRunway(raw.destination, destination, raw.tlr?.landing);
  const reportedSurface = text(conditions?.surface_condition)?.toLowerCase();
  const plannedSurface = selected && runwayCode(conditions?.planned_runway) === runway
    && ['dry', 'wet', 'contaminated'].includes(reportedSurface) ? reportedSurface : null;
  const plannedWeightLb = bounded(toLb(raw.weights?.est_ldw), 9000, takeoffWeight);
  const zfwLb = toLb(raw.weights?.est_zfw);
  const forecast = prediction => prediction?.arrivalFuelLb >= 0 && zfwLb > 0
    ? bounded(zfwLb + prediction.arrivalFuelLb, 9000, takeoffWeight) : null;
  return {
    runway,
    plannedSurface,
    ...magneticCourses(runway, selected, candidates),
    ldaFt: declaredDistance(selected, 'length_lda', distanceUnit),
    slopePct: bounded(number(selected?.gradient), -10, 10),
    headingTrue: bounded(number(selected?.true_course), 0, 360),
    weather: parseDepartureMetar(raw.weather?.dest_metar, destination, number(raw.destination.elevation)),
    plannedWeightLb,
    forecastWeightLb: { off: forecast(cruiseOff), on: forecast(cruiseOn) },
  };
}

const iataCode = value => typeof value === 'string' && /^[A-Z]{3}$/.test(value.trim().toUpperCase())
  ? value.trim().toUpperCase() : null;

function alternateAirports(raw) {
  const entries = [
    ['DEST ALTN', raw.alternate], ['DEST ALTN', raw.alternates],
    ['T/O ALTN', raw.takeoff_altn], ['ENR ALTN', raw.enroute_altn],
  ];
  const airports = new Map();
  for (const [role, value] of entries) {
    const list = Array.isArray(value) ? value : value?.airport ?? value?.alternate ?? value;
    for (const entry of (Array.isArray(list) ? list : [list])) {
      const airport = entry?.airport ?? entry;
      const icao = code(typeof airport === 'string' ? airport : airport?.icao_code);
      const iata = iataCode(airport?.iata_code);
      if (icao || iata) airports.set(role + ':' + (icao ?? iata), { role, icao, iata });
    }
  }
  return [...airports.values()];
}

export class UnsupportedAircraftError extends Error {}

export function parseSimBrief(raw) {
  if (text(raw?.aircraft?.icaocode)?.toUpperCase() !== 'STAR') {
    throw new UnsupportedAircraftError('SimBrief profile must use ICAO type STAR');
  }
  const origin = code(raw?.origin?.icao_code);
  const destination = code(raw?.destination?.icao_code);
  const generated = number(raw?.params?.time_generated);
  const units = String(raw?.params?.units || '').toUpperCase();
  const tow = number(raw?.weights?.est_tow);
  const weightLb = units === 'KGS' || units === 'KG' ? tow / 0.45359237 : units === 'LBS' || units === 'LB' ? tow : NaN;
  if (!origin || !destination || origin === destination || !Number.isFinite(generated) || generated <= 0 || generated * 1000 > Date.now() + 300000 || Date.now() - generated * 1000 > 72 * 3600 * 1000 || !Number.isFinite(weightLb) || weightLb <= 0) {
    throw new RangeError('Invalid flight data');
  }
  const { runway, selected, candidates } = selectRunway(raw.origin, origin, raw.tlr?.takeoff);
  const distanceUnit = runwayDistanceUnit(raw.text?.tlr_section);
  const originMetar = text(raw?.weather?.orig_metar) ?? text(raw.origin.metar);
  const elevationFt = number(raw?.origin?.elevation);
  const cruiseOff = projectSimBriefCruise(raw, 'off');
  const cruiseOn = projectSimBriefCruise(raw, 'on');
  return {
    origin, destination, weightLb: weightLb < 12000 || weightLb > 14900 ? weightLb : Math.round(weightLb),
    originIata: iataCode(raw.origin.iata_code),
    destinationIata: iataCode(raw.destination.iata_code),
    alternates: alternateAirports(raw),
    f6Navlog: importF6Navlog(raw),
    f6Routes: importF6Routes(raw),
    generatedAt: generated,
    zeroFuelWeightLb: bounded(number(raw.weights?.est_zfw) / (['KGS', 'KG'].includes(units) ? 0.45359237 : 1), 1, weightLb),
    registration: /^[A-Z0-9][A-Z0-9-]{0,15}$/.test(text(raw.aircraft?.reg)?.toUpperCase() ?? '')
      ? text(raw.aircraft.reg).toUpperCase() : null,
    runway,
    departureRunway: selected ? {
      ...magneticCourses(runway, selected, candidates),
      headingTrue: bounded(number(selected.true_course), 0, 360),
      slopePct: bounded(number(selected.gradient), -10, 10),
      toraFt: declaredDistance(selected, 'length_tora', distanceUnit),
    } : null,
    originMetar,
    destinationMetar: text(raw?.weather?.dest_metar),
    departureWeather: parseDepartureMetar(originMetar, origin, elevationFt),
    enrouteSeconds: plannedEnrouteSeconds(raw),
    cruise: cruiseOff || cruiseOn ? { off: cruiseOff, on: cruiseOn } : null,
    landing: landingInputs(raw, destination, units, distanceUnit, weightLb, cruiseOff, cruiseOn),
  };
}

