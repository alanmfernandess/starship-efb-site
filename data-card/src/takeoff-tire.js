// Reference panel. Each trace is [OAT °C, reference weight lb], from 6,000 to 10,000 ft.
const extendedTraces = [
  [
    [32.1, 18000], [32.62, 17966], [34.9, 17801], [37.14, 17639], [40, 17440]
  ],
  [
    [21.34, 18000], [22.97, 17890], [25, 17743], [28.4, 17507], [29.86, 17400], [32.62,
    17213], [35.46, 17011], [38, 16837]
  ],
  [
    [10.92, 18000], [13.72, 17792], [17.55, 17516], [20.82, 17284], [25, 16996], [28.4,
    16779], [30.21, 16653], [33.65, 16423], [36, 16261]
  ],
  [
    [0.37, 18000], [2.96, 17810], [8.3, 17415], [10.62, 17259], [15.66, 16901], [19.19,
    16665], [22.97, 16411], [26.63, 16179], [29.39, 15992], [30.21, 15934], [31.93,
    15817], [34.2, 15680]
  ],
  [
    [-10, 18000], [-5.82, 17688], [-1.95, 17409], [2.96, 17063], [8.3, 16690], [13.72,
    16319], [19.19, 15958], [22.97, 15704], [26.63, 15459], [29.39, 15282], [31.07,
    15174], [32.2, 15104]
  ],
];

// Dashed guides in the wind panel: [reference lb, corrected lb at 10 kt tailwind].
const extendedTailwind = [
  [15000, 12695], [16000, 13393], [17000, 14282], [18000, 15233],
];
// AFM 5-43. Reference traces from 1,000 to 10,000 ft at 1,000 ft intervals.
const retractedTraces = [
  [
    [35.73, 18000], [36.2, 17966], [39.51, 17774], [41.71, 17665], [45.65, 17507], [48.8, 17393],
    [50, 17346]
  ],
  [
    [23.76, 18000], [27.15, 17817], [29.9, 17644], [34.23, 17390], [39.51, 17145], [43.68, 16972],
    [47.22, 16826], [48, 16792]
  ],
  [
    [13.53, 18000], [14.71, 17926], [18.09, 17709], [21.24, 17507], [24.23, 17315], [29.9, 16978],
    [34.23, 16752], [39.51, 16510], [43.68, 16337], [46, 16237]
  ],
  [
    [3.21, 18000], [5.5, 17842], [9.43, 17585], [12.42, 17393], [18.09, 17030], [21.24, 16826],
    [27.15, 16464], [29.9, 16318], [34.23, 16107], [39.51, 15875], [44, 15695]
  ],
  [
    [-6.78, 18000], [-5.13, 17882], [-1.82, 17647], [1.95, 17393], [5.5, 17157], [9.43, 16907],
    [12.42, 16705], [18.09, 16337], [24.23, 15968], [29.9, 15686], [34.23, 15488], [39.51, 15268],
    [42, 15175]
  ],
  [
    [-16.62, 18000], [-15.76, 17941], [-11.98, 17665], [-8.67, 17430], [-5.13, 17198], [1.95, 16705],
    [7.86, 16312], [9.43, 16203], [11.01, 16104], [14.71, 15869], [18.09, 15658], [24.23, 15339],
    [29.9, 15067], [34.23, 14887], [40, 14655]
  ],
  [
    [-26.15, 18000], [-23.47, 17808], [-19.54, 17514], [-15.76, 17241], [-11.98, 16987], [-8.67, 16749],
    [-5.13, 16495], [1.95, 16005], [7.86, 15630], [9.43, 15534], [11.01, 15429], [14.71, 15203],
    [18.09, 15036], [24.23, 14729], [29.9, 14466], [34.23, 14286], [38, 14137]
  ],
  [
    [-30.87, 17656], [-28.91, 17517], [-25.21, 17238], [-21.43, 16969], [-15.76, 16544], [-11.98, 16272],
    [-5.13, 15801], [1.95, 15333], [5.5, 15113], [7.86, 14971], [11.01, 14785], [14.71, 14593],
    [21.24, 14271], [27.15, 13989], [32.26, 13766], [36, 13614]
  ],
  [
    [-32.84, 17111], [-30.32, 16928], [-25.21, 16535], [-21.43, 16247], [-15.76, 15841], [-11.98, 15584],
    [-5.13, 15132], [1.95, 14673], [7.86, 14332], [9.43, 14243], [11.01, 14168], [14.71, 13986],
    [21.24, 13654], [27.15, 13400], [32.26, 13224], [34, 13168]
  ],
  [
    [-34.81, 16553], [-30.32, 16203], [-25.21, 15826], [-21.43, 15559], [-15.76, 15172], [-11.98, 14918],
    [-5.13, 14469], [1.95, 14026], [7.86, 13704], [9.43, 13623], [11.01, 13549], [14.71, 13378],
    [21.24, 13124], [27.15, 12911], [29.9, 12815], [32, 12737]
  ],
];

// [Reference lb, corrected lb at 5 kt, corrected lb at 10 kt].
const retractedTailwind = [
  [15000, 13741, 12475], [16000, 14608, 13218], [17000, 15571, 14165], [18000, 16514, 15037],
];

// [Reference lb, corrected lb at 5, 10, 15 and 20 kt]. Values
// clipped at the top of the plot still suffice to establish the cap.
const retractedHeadwind = [
  [12000, 12960, 14119, 15240, 16306], [13000, 13933, 15277, 16491, 17613],
  [14000, 14899, 16423, 17662, 18000], [15000, 15847, 17545, 18000, 18000],
];

const altitudeStep = 1000;
const maximumAltitude = 10000;
const topWeight = 18000;
const structuralLimit = 14900;
const tailwindReferenceMinimum = 15000;
const maximumTailwind = 10;
const maximumTakeoffHeadwind = 30;
const tireCharts = new Map([
  ['extended', { traces: extendedTraces, minAltitude: 6000, minOat: -10, maxHeadwind: 10 }],
  ['retracted', { traces: retractedTraces, minAltitude: 1000, minOat: -40, maxHeadwind: 20 }],
]);

function chartForFlaps(flaps) {
  const chart = tireCharts.get(flaps);
  if (!chart) throw new TypeError('Unknown flap setting.');
  return chart;
}

function mix(lower, upper, fraction) {
  return lower + (upper - lower) * fraction;
}

function interpolate(points, coordinate) {
  const index = points.findIndex(([x]) => x >= coordinate);
  const [upper, upperValue] = points[index];
  if (coordinate === upper) return upperValue;
  const [lower, lowerValue] = points[index - 1];
  return mix(lowerValue, upperValue, (coordinate - lower) / (upper - lower));
}

function altitudeSection(input, { minAltitude, traces }) {
  if (!Number.isFinite(input) || input > maximumAltitude) {
    throw new RangeError('Pressure altitude is outside the chart.');
  }
  const altitude = Math.max(minAltitude, input);
  const index = Math.min(Math.floor((altitude - minAltitude) / altitudeStep), traces.length - 2);
  return { altitude, lower: traces[index], upper: traces[index + 1],
    position: (altitude - minAltitude - index * altitudeStep) / altitudeStep };
}

function oatBounds({ lower, upper, position }, minOat) {
  const coldWeight = mix(lower[0][1], upper[0][1], position);
  return {
    min: coldWeight === topWeight ? minOat : mix(lower[0][0], upper[0][0], position),
    max: mix(lower.at(-1)[0], upper.at(-1)[0], position),
  };
}

export function maximumTireOat(pressureAltitudeFt, flaps = 'extended') {
  const chart = chartForFlaps(flaps);
  return oatBounds(altitudeSection(pressureAltitudeFt, chart), chart.minOat).max;
}

function referenceWeight(oat, { lower, upper, position }) {
  const [lowerCold, lowerColdWeight] = lower[0];
  const [upperCold, upperColdWeight] = upper[0];
  const [lowerWarm, lowerWarmWeight] = lower.at(-1);
  const [upperWarm, upperWarmWeight] = upper.at(-1);

  // At the cold boundary use the visible endpoint. Where the traces exit at
  // 18,000 lb, that weight still gives the structural cap at maximum tailwind.
  if (oat <= mix(lowerCold, upperCold, position)) return mix(lowerColdWeight, upperColdWeight, position);
  if (oat === mix(lowerWarm, upperWarm, position)) return mix(lowerWarmWeight, upperWarmWeight, position);

  // Where only one trace crosses this OAT, use the corresponding panel edge as
  // the other anchor and preserve the altitude fraction between the anchors.
  const start = oat >= lowerCold ? 0 : (lowerCold - oat) / (lowerCold - upperCold);
  const end = oat <= upperWarm ? 1 : (lowerWarm - oat) / (lowerWarm - upperWarm);
  const startWeight = start === 0 ? interpolate(lower, oat) : mix(lowerColdWeight, upperColdWeight, start);
  const endWeight = end === 1 ? interpolate(upper, oat) : mix(lowerWarmWeight, upperWarmWeight, end);
  return mix(startWeight, endWeight, (position - start) / (end - start));
}

function correctRetractedWind(reference, wind) {
  const guides = wind < 0 ? retractedTailwind : retractedHeadwind;
  const points = guides.map(([anchor, ...corrected]) => [
    anchor,
    interpolate([[0, anchor], ...corrected.map((weight, index) => [(index + 1) * 5, weight])], Math.abs(wind)),
  ]);
  return interpolate(points, reference);
}

export function takeoffTireLimit(oat, pressureAltitudeFt, windComponent = 0, flaps = 'extended') {
  const chart = chartForFlaps(flaps);
  const section = altitudeSection(pressureAltitudeFt, chart);
  const { altitude } = section;
  const { min: minOat, max: maxOat } = oatBounds(section, chart.minOat);
  if (!Number.isFinite(oat) || oat > maxOat) throw new RangeError('OAT is outside the chart for this altitude.');
  if (!Number.isFinite(windComponent) || windComponent < -maximumTailwind || windComponent > maximumTakeoffHeadwind) {
    throw new RangeError('Wind component is outside the chart.');
  }

  const chartOat = Math.max(minOat, oat);
  const reference = referenceWeight(chartOat, section);
  // At or above the cap in calm wind, no headwind credit is needed.
  if (windComponent >= 0 && reference >= structuralLimit) return { weight: structuralLimit, altitude, chartOat };
  if (windComponent > chart.maxHeadwind) throw new RangeError('Wind component is outside the chart.');
  if (flaps === 'retracted' && windComponent < 0 && reference < tailwindReferenceMinimum) {
    return { weight: null, altitude, chartOat };
  }

  let corrected = reference;
  if (flaps === 'retracted') {
    corrected = correctRetractedWind(reference, windComponent);
  } else if (windComponent < 0) {
    corrected = mix(reference, interpolate(extendedTailwind, reference), -windComponent / maximumTailwind);
  }
  return { weight: Math.min(corrected, structuralLimit), altitude, chartOat };
}

export function mountTakeoffTire(document, units, limits) {
  const form = document.querySelector('#takeoff-tire');
  const oatInput = document.querySelector('#tire-oat');
  const altitudeInput = document.querySelector('#tire-altitude');
  const windInput = document.querySelector('#tire-wind');
  const oatHelp = document.querySelector('#tire-oat-help');
  const altitudeHelp = document.querySelector('#tire-altitude-help');
  const windHelp = document.querySelector('#tire-wind-help');
  const result = document.querySelector('#tire-result');
  const status = document.querySelector('#tire-status');
  const extendedSource = document.querySelector('#tire-source-extended');
  const retractedSource = document.querySelector('#tire-source-retracted');

  function update() {
    const flaps = form.elements.flaps.value;
    const tailwind = form.elements.windSide.value === 'tailwind';
    const chart = chartForFlaps(flaps);
    extendedSource.hidden = flaps !== 'extended';
    retractedSource.hidden = flaps !== 'retracted';
    const altitude = limits.read(altitudeInput, altitudeHelp, {
      min: 0, max: maximumAltitude, dimension: 'length',
    });
    const section = altitudeSection(Number.isFinite(altitude) ? altitude : chart.minAltitude, chart);
    const oat = limits.read(oatInput, oatHelp, { ...oatBounds(section, chart.minOat), dimension: 'temperature' });
    const wind = limits.read(windInput, windHelp, { min: 0, max: tailwind ? maximumTailwind : chart.maxHeadwind, suffix: ' kt' });
    result.value = '—';
    status.textContent = '';
    if ([altitude, oat, wind].every(Number.isFinite)) {
      const { weight } = takeoffTireLimit(oat, altitude, tailwind ? -wind : wind, flaps);
      if (weight === null) {
        status.textContent = 'Tailwind takeoff prohibited';
        return;
      }
      result.value = `≈${units.result(Math.floor(weight / 100) * 100, 'weight', Math.floor)}`;
    }
  }

  form.addEventListener('input', update);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    update();
  });
  update();
}
