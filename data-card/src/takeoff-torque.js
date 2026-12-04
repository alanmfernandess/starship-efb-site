// Pixel-calibrated readings: [OAT in °C, torque in percent].
// Each curve starts at the common torque plateau and ends on the warm boundary.
const antiIceOffCurves = [
  [[40.36, 94.5], [42.28, 92.1], [44.29, 89.58], [46.31, 86.51],
    [48.33, 83.34], [50.34, 79.93], [52, 77.1]],
  [[34.12, 94.5], [36.32, 92.15], [38.34, 89.8], [40.36, 87.35],
    [42.28, 84.83], [44.29, 82.03], [46.31, 78.99], [48, 76.51]],
  [[26.72, 94.5], [28.36, 93.09], [30.28, 91.31], [32.29, 89.41],
    [34.31, 87.2], [36.32, 84.88], [38.34, 82.38], [40.36, 79.78],
    [42.28, 77.05], [44, 74.53]],
  [[18.9, 94.5], [20.29, 93.27], [22.31, 91.46], [24.32, 89.75],
    [26.34, 87.92], [28.36, 86.01], [30.28, 84.23], [32.29, 82.13],
    [34.31, 79.83], [36.32, 77.35], [38.34, 74.65], [40, 72.35]],
  [[10.36, 94.5], [12.32, 92.72], [14.34, 90.97], [16.36, 89.18],
    [18.28, 87.6], [20.29, 85.87], [22.31, 84.18], [24.32, 82.5],
    [26.34, 80.72], [28.36, 78.84], [30.28, 76.81], [32.29, 74.53],
    [34.31, 72.1], [36.1, 69.78]],
  [[1.43, 94.5], [2.34, 93.84], [4.26, 92.45], [6.27, 90.82],
    [8.29, 89.03], [10.31, 87.2], [12.32, 85.4], [14.34, 83.64],
    [16.36, 81.91], [18.28, 80.22], [20.29, 78.59], [22.31, 76.91],
    [24.32, 75.1], [26.34, 73.19], [28.36, 70.99], [30.28, 68.89],
    [32.2, 66.66]],
];

// Anti-ice ON is read along a constant OAT between the labeled traces.
const antiIceOnCurves = [
  [0, [[10, 94.5]]],
  [8000, [[8.32, 94.5], [8.81, 94.09], [9.21, 93.77], [9.65, 93.39], [10, 93.1]]],
  [10000, [[-1.96, 94.5], [-1.52, 94.18], [-0.48, 93.45], [0.36, 92.9],
    [1.45, 92.11], [2.59, 91.28], [3.18, 90.84], [4.61, 89.77], [5.95, 88.7],
    [6.59, 88.15], [7.63, 87.3], [8.22, 86.76], [8.81, 86.22], [9.65, 85.46], [10, 85.18]]],
];

const chartDetails = {
  off: { reference: '2000-960-127', minimumOat: -34.7 },
  on: { reference: '2000-960-128', minimumOat: -35 },
};
const altitudeStep = 2000;
const maximumAltitude = altitudeStep * (antiIceOffCurves.length - 1);
const antiIceOnMaximumOat = 10;
const plateauTorque = antiIceOffCurves[0][0][1];

function getChartDetails(antiIce) {
  if (!Object.hasOwn(chartDetails, antiIce)) throw new TypeError('Unknown engine anti-ice mode.');
  return chartDetails[antiIce];
}

function mix(lower, upper, fraction) {
  return lower + (upper - lower) * fraction;
}

function resolveAltitude(pressureAltitudeFt) {
  if (!Number.isFinite(pressureAltitudeFt) || pressureAltitudeFt > maximumAltitude) {
    throw new RangeError('Pressure altitude is outside the digitized range.');
  }
  return Math.max(0, pressureAltitudeFt);
}

function offAltitudeSection(altitude) {
  const index = Math.min(Math.floor(altitude / altitudeStep), antiIceOffCurves.length - 2);
  return { lower: antiIceOffCurves[index], upper: antiIceOffCurves[index + 1],
    position: (altitude - index * altitudeStep) / altitudeStep };
}

function readCurve(curve, oat) {
  if (oat <= curve[0][0]) return curve[0][1];
  const index = curve.findIndex(([temperature]) => temperature >= oat);
  const [upperOat, upperTorque] = curve[index];
  if (upperOat === oat) return upperTorque;
  const [lowerOat, lowerTorque] = curve[index - 1];
  return mix(lowerTorque, upperTorque, (oat - lowerOat) / (upperOat - lowerOat));
}

export function maximumTakeoffOat(pressureAltitudeFt, antiIce = 'off') {
  getChartDetails(antiIce);
  const altitude = resolveAltitude(pressureAltitudeFt);
  if (antiIce === 'on') return antiIceOnMaximumOat;
  const { lower, upper, position } = offAltitudeSection(altitude);
  return mix(lower.at(-1)[0], upper.at(-1)[0], position);
}

function resolveOat(oatC, minimumOat, maximumOat) {
  if (!Number.isFinite(oatC) || oatC > maximumOat) {
    throw new RangeError('OAT is outside the digitized range for this altitude and configuration.');
  }
  return Math.max(minimumOat, oatC);
}

export function staticTakeoffTorque(oatC, pressureAltitudeFt, antiIce = 'off') {
  const { minimumOat } = getChartDetails(antiIce);
  const altitude = resolveAltitude(pressureAltitudeFt);
  if (antiIce === 'on') {
    const oat = resolveOat(oatC, minimumOat, antiIceOnMaximumOat);
    const index = Math.max(1, antiIceOnCurves.findIndex(([height]) => height >= altitude));
    const [lowerAltitude, lowerTrace] = antiIceOnCurves[index - 1];
    const [upperAltitude, upperTrace] = antiIceOnCurves[index];
    const fraction = (altitude - lowerAltitude) / (upperAltitude - lowerAltitude);
    return { torque: mix(readCurve(lowerTrace, oat), readCurve(upperTrace, oat), fraction), oat, altitude };
  }

  const { lower, upper, position } = offAltitudeSection(altitude);
  const [lowerWarm, lowerWarmTorque] = lower.at(-1);
  const [upperWarm, upperWarmTorque] = upper.at(-1);
  const maximumOat = mix(lowerWarm, upperWarm, position);
  const oat = resolveOat(oatC, minimumOat, maximumOat);
  const lowerKink = lower[0][0];
  const upperKink = upper[0][0];
  let torque = plateauTorque;
  if (oat === maximumOat) {
    torque = mix(lowerWarmTorque, upperWarmTorque, position);
  } else if (oat > mix(lowerKink, upperKink, position)) {
    // At this OAT the sloping region can start at the plateau seam and
    // end at ISA +37°C before reaching the next pressure-altitude trace.
    const start = oat >= lowerKink ? 0 : (lowerKink - oat) / (lowerKink - upperKink);
    const end = oat <= upperWarm ? 1 : (lowerWarm - oat) / (lowerWarm - upperWarm);
    const startTorque = start === 0 ? readCurve(lower, oat) : plateauTorque;
    const endTorque = end === 1 ? readCurve(upper, oat) : mix(lowerWarmTorque, upperWarmTorque, end);
    torque = mix(startTorque, endTorque, (position - start) / (end - start));
  }

  return { torque, oat, altitude };
}

export function mountTakeoffTorque(document, limits) {
  const form = document.querySelector('#takeoff-torque');
  const oatInput = document.querySelector('#takeoff-oat');
  const altitudeInput = document.querySelector('#takeoff-altitude');
  const oatHelp = document.querySelector('#takeoff-oat-help');
  const altitudeHelp = document.querySelector('#takeoff-altitude-help');
  const result = document.querySelector('#takeoff-result');
  const source = document.querySelector('#takeoff-chart-source');
  const offLimitNote = document.querySelector('#takeoff-off-limit');

  function update() {
    const antiIce = form.elements.antiIce.value;
    const { reference, minimumOat } = getChartDetails(antiIce);
    const alt = limits.read(altitudeInput, altitudeHelp, { min: 0, max: maximumAltitude, dimension: 'length' });
    const maxOat = maximumTakeoffOat(Number.isFinite(alt) ? alt : 0, antiIce);
    const oat = limits.read(oatInput, oatHelp, { min: minimumOat, max: maxOat, dimension: 'temperature' });
    source.textContent = `Beechcraft 2000 · Chart ${reference}`;
    offLimitNote.hidden = antiIce === 'on';
    result.value = Number.isFinite(oat) && Number.isFinite(alt)
      ? `≈${staticTakeoffTorque(oat, alt, antiIce).torque.toFixed(1)}`
      : '—';
  }

  form.addEventListener('input', update);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    update();
  });
  update();
}
