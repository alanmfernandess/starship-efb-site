import { projectBetweenGuides } from './chart-reading.js';

export const takeoffSegmentLimits = {
  altitude: { min: 0, max: 10000 },
  weight: { min: 12000, max: 14900 },
  wind: { min: -10, max: 30 },
};

const mix = (a, b, fraction) => a + (b - a) * fraction;

export function readTrace(points, coordinate) {
  if (!Number.isFinite(coordinate) || coordinate < points[0][0] || coordinate > points.at(-1)[0]) return null;
  const upper = points.findIndex(([x]) => x >= coordinate);
  const [x, value] = points[upper];
  if (x === coordinate) return value;
  const [lowX, lowValue] = points[upper - 1];
  return mix(lowValue, value, (coordinate - lowX) / (x - lowX));
}

function project(result, guides, setting) {
  const index = guides.findIndex(([reference]) => reference >= result);
  if (index < 0) return null;
  const [upper, upperTrace] = guides[index];
  const upperValue = readTrace(upperTrace, setting);
  if (result === upper) return upperValue;
  if (!index || upperValue === null) return null;
  const [lower, lowerTrace] = guides[index - 1];
  const lowerValue = readTrace(lowerTrace, setting);
  if (lowerValue === null) return null;
  return projectBetweenGuides(result, { lower, upper }, { lower: lowerValue, upper: upperValue });
}

function sampleInfluence(value, center, [lower, upper]) {
  if (value <= lower || value >= upper) return 0;
  return value <= center ? (value - lower) / (center - lower) : (upper - value) / (upper - center);
}

export function createTakeoffSegment({
  page, pressureTraces, scaleY, weightGuides, windGuides, referenceWeight, correctForAntiIce, referenceSample,
  pressureAltitudes = pressureTraces.map((_, index) => index * 2000),
}) {
  function pressurePair(altitude) {
    if (!Number.isFinite(altitude) || altitude < pressureAltitudes[0] || altitude > pressureAltitudes.at(-1)) {
      throw new RangeError(`Pressure altitude is outside AFM ${page}.`);
    }
    const upper = pressureAltitudes.findIndex(value => value >= altitude);
    if (pressureAltitudes[upper] === altitude) return [pressureTraces[upper], pressureTraces[upper], 0];
    const lower = upper - 1;
    const fraction = (altitude - pressureAltitudes[lower]) / (pressureAltitudes[upper] - pressureAltitudes[lower]);
    return [pressureTraces[lower], pressureTraces[upper], fraction];
  }

  function temperatureRange(altitude) {
    const [low, high, fraction] = pressurePair(altitude);
    return { min: mix(low[0][0], high[0][0], fraction), max: mix(low.at(-1)[0], high.at(-1)[0], fraction) };
  }

  function ambientReference(oat, altitude, { min, max }) {
    const [low, high, fraction] = pressurePair(altitude);
    const overlapMin = Math.max(low[0][0], high[0][0]);
    const overlapMax = Math.min(low.at(-1)[0], high.at(-1)[0]);
    // Blend within the shared temperature range. Near a boundary, map both
    // traces from the shared edge to their own endpoint without extrapolation.
    function temperatureOn(trace) {
      if (oat < overlapMin) return mix(trace[0][0], overlapMin, (oat - min) / (overlapMin - min));
      if (oat > overlapMax) return mix(overlapMax, trace.at(-1)[0], (oat - overlapMax) / (max - overlapMax));
      return oat;
    }
    return scaleY(mix(readTrace(low, temperatureOn(low)), readTrace(high, temperatureOn(high)), fraction));
  }

  const referenceOffset = referenceSample
    ? scaleY(referenceSample.ordinate) - ambientReference(
      referenceSample.oat, referenceSample.altitude, temperatureRange(referenceSample.altitude),
    )
    : 0;

  function referenceAdjustment(oat, altitude) {
    if (!referenceSample) return 0;
    // Add the plotted point locally while preserving the surrounding digitized grid lines.
    return referenceOffset
      * sampleInfluence(oat, referenceSample.oat, referenceSample.oatBounds)
      * sampleInfluence(altitude, referenceSample.altitude, referenceSample.altitudeBounds);
  }

  function calculate({ oat, altitude, weight, wind, antiIce = 'off' }) {
    // AFM 5-5: use the lowest published altitude or temperature when below it.
    const chartAltitude = Math.max(pressureAltitudes[0], altitude);
    const temperature = temperatureRange(chartAltitude);
    const chartOat = Math.max(temperature.min, oat);
    const within = (value, { min, max }) => Number.isFinite(value) && value >= min && value <= max;
    if (!Number.isFinite(oat) || !Number.isFinite(altitude) || !within(chartOat, temperature)
        || !within(weight, takeoffSegmentLimits.weight) ||
        !within(wind, takeoffSegmentLimits.wind) || !['off', 'on'].includes(antiIce)) {
      throw new RangeError(`Input is outside AFM ${page}.`);
    }
    const ambient = ambientReference(chartOat, chartAltitude, temperature) + referenceAdjustment(chartOat, chartAltitude);
    const atWeight = weight === referenceWeight ? ambient : project(ambient, weightGuides, weight);
    if (atWeight === null) return null;
    const withoutAntiIce = wind === 0 ? atWeight : project(atWeight, windGuides, wind);
    if (withoutAntiIce === null) return null;
    return antiIce === 'on' ? correctForAntiIce(withoutAntiIce) : withoutAntiIce;
  }

  return { temperatureRange, calculate };
}

export function mountTakeoffSegment(document, limits, { formId, prefix, outputId, temperatureRange, calculate }) {
  const form = document.querySelector('#' + formId);
  const output = document.querySelector('#' + outputId);
  const status = document.querySelector('#' + prefix + '-status');
  const read = (name, bounds) => limits.read(
    document.querySelector('#' + prefix + '-' + name),
    document.querySelector('#' + prefix + '-' + name + '-help'),
    bounds,
  );

  function update() {
    const altitude = read('altitude', { ...takeoffSegmentLimits.altitude, dimension: 'length' });
    const temperature = Number.isFinite(altitude) ? temperatureRange(altitude) : { min: temperatureRange(10000).min, max: temperatureRange(0).max };
    const oat = read('oat', {
      min: Math.ceil((temperature.min - 1e-9) * 10) / 10,
      max: Math.floor((temperature.max + 1e-9) * 10) / 10,
      dimension: 'temperature',
    });
    const weight = read('weight', { ...takeoffSegmentLimits.weight, dimension: 'weight' });
    const wind = read('wind', { ...takeoffSegmentLimits.wind, suffix: ' kt' });
    status.textContent = '';
    output.value = '—';
    if (![altitude, oat, weight, wind].every(Number.isFinite)) return;
    const result = calculate({ oat, altitude, weight, wind, antiIce: form.elements.antiIce.value });
    if (result === null) {
      status.textContent = 'Outside digitized guides.';
      return;
    }
    output.value = `≈${(Math.abs(result) < 0.005 ? 0 : result).toFixed(2)}`;
  }

  form.addEventListener('input', update);
  form.addEventListener('submit', event => {
    event.preventDefault();
    update();
  });
  update();
}

export function mountFlapTakeoffSegment(document, limits, { formId, prefix, outputId, chartForFlaps }) {
  const form = document.getElementById(formId);
  const selectedFlaps = () => form.elements.flaps.value;
  const sources = form.closest('section').querySelectorAll('[data-segment-flaps]');
  function showChartReference() {
    for (const source of sources) source.hidden = source.dataset.segmentFlaps !== selectedFlaps();
  }
  form.addEventListener('input', showChartReference);
  showChartReference();

  mountTakeoffSegment(document, limits, {
    formId,
    prefix,
    outputId,
    temperatureRange: altitude => chartForFlaps(selectedFlaps()).temperatureRange(altitude),
    calculate: inputs => chartForFlaps(selectedFlaps()).calculate(inputs),
  });
}
