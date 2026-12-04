// Digitized chart traces: [OAT °C, [[pressure altitude ft, weight lb], ...]].
const extendedIsotherms = [
  [0, [
    [9243, 14900], [9386, 14805], [9512, 14722], [9690, 14621], [9881, 14518], [10000, 14455]
  ]],
  [5, [
    [8533, 14900], [8673, 14805], [8776, 14722], [8905, 14621], [9018, 14518], [9314, 14328],
    [9485, 14227], [9662, 14124], [9850, 14023], [10000, 13946]
  ]],
  [10, [
    [7585, 14900], [7722, 14805], [7848, 14722], [7998, 14621], [8148, 14518], [8469, 14328],
    [8799, 14124], [9222, 13874], [9485, 13733], [9847, 13520], [10000, 13434]
  ]],
  [15, [
    [6651, 14900], [6794, 14805], [6927, 14722], [7091, 14621], [7261, 14518], [7572, 14328],
    [7902, 14124], [8315, 13874], [8554, 13733], [8915, 13520], [9277, 13319], [9594, 13144],
    [9816, 13026], [10000, 12925]
  ]],
  [20, [
    [5689, 14900], [5849, 14805], [5989, 14722], [6166, 14621], [6320, 14518], [6634, 14328],
    [6982, 14124], [7394, 13874], [7626, 13733], [8005, 13520], [8377, 13319], [8687, 13144],
    [9314, 12819], [9887, 12532], [10000, 12474]
  ]],
  [25, [
    [4737, 14900], [4881, 14805], [5014, 14722], [5191, 14621], [5372, 14518], [5692, 14328],
    [6040, 14124], [6480, 13874], [6709, 13733], [7077, 13520], [7418, 13319], [7725, 13144],
    [8339, 12819], [9065, 12440], [9591, 12144], [9836, 12000]
  ]],
  [30, [
    [3721, 14900], [3878, 14805], [4008, 14722], [4185, 14621], [4366, 14518], [4679, 14328],
    [4843, 14227], [5181, 14023], [5420, 13874], [5668, 13733], [6010, 13520], [6347, 13319],
    [6654, 13144], [7241, 12819], [7937, 12440], [8472, 12144], [8697, 12000]
  ]],
  [35, [
    [2606, 14900], [2763, 14805], [2896, 14722], [3223, 14518], [3513, 14328], [3851, 14124],
    [4263, 13874], [4488, 13733], [4819, 13520], [5153, 13319], [5460, 13144], [6016, 12819],
    [6681, 12440], [7176, 12144], [7415, 12000]
  ]],
  [40, [
    [1381, 14900], [1514, 14805], [1825, 14621], [1988, 14518], [2278, 14328], [2435, 14227],
    [2746, 14023], [2977, 13874], [3189, 13733], [3510, 13520], [3820, 13319], [4113, 13144],
    [4656, 12819], [5286, 12440], [5771, 12144], [5996, 12000]
  ]],
  [45, [
    [0, 14900], [167, 14805], [443, 14621], [604, 14518], [890, 14328], [1190, 14124], [1562,
    13874], [1767, 13733], [2074, 13520], [2370, 13319], [2636, 13144], [3141, 12819], [3448,
    12624], [3499, 12575]
  ]],
  [50, [
    [0, 13860], [177, 13733], [477, 13520], [747, 13319], [894, 13219], [996, 13147]
  ]],
];

// [Pressure altitude ft, effective OAT °C, weight lb].
const extendedWarmBoundary = [
  [0, 52, 13368],
  [996, 50, 13147],
  [3499, 45, 12575],
  [5866, 40.25, 12000],
  [5996, 40, 12000],
  [7415, 35, 12000],
  [8697, 30, 12000],
  [9836, 25, 12000],
  [10000, 24.2, 12000],
];

// AFM 5-42. The scan was registered to the pressure-altitude and pound axes.
const retractedIsotherms = [
  [0, [
    [9566, 14900], [9614, 14863], [9742, 14778], [9884, 14702], [10000, 14637]
  ]],
  [5, [
    [8803, 14900], [8951, 14778], [9176, 14602], [9380, 14469], [9550, 14366], [9827, 14219], [10000, 14134]
  ]],
  [10, [
    [7865, 14900], [8042, 14778], [8312, 14602], [8523, 14469], [8835, 14293], [9375, 13984],
    [9621, 13837], [10000, 13610]
  ]],
  [15, [
    [6935, 14900], [7126, 14778], [7414, 14602], [7808, 14367], [8058, 14220], [8442, 13984],
    [8692, 13837], [9024, 13634], [9304, 13469], [9495, 13366], [9765, 13219], [10000, 13090]
  ]],
  [20, [
    [5977, 14900], [6189, 14779], [6484, 14602], [6865, 14367], [7114, 14220], [7499, 13984],
    [7755, 13837], [8101, 13634], [8396, 13470], [8583, 13367], [8849, 13220], [9296, 12987],
    [9746, 12749], [10000, 12613]
  ]],
  [25, [
    [4990, 14900], [5055, 14864], [5204, 14779], [5339, 14702], [5738, 14470], [6164, 14220],
    [6566, 13985], [6812, 13838], [7154, 13635], [7438, 13470], [7885, 13220], [8304, 12987],
    [8737, 12749], [8917, 12649], [9294, 12440], [9685, 12219], [9941, 12075], [10000, 12043]
  ]],
  [30, [
    [3969, 14900], [4177, 14779], [4478, 14603], [4707, 14470], [4877, 14367], [5002, 14294],
    [5127, 14220], [5515, 13985], [5750, 13838], [6346, 13470], [6776, 13220], [7188, 12988],
    [7614, 12749], [8164, 12440], [8538, 12220], [8898, 12000]
  ]],
  [35, [
    [2841, 14900], [3157, 14703], [3538, 14470], [3944, 14220], [4314, 13985], [4554, 13838],
    [4865, 13635], [5132, 13470], [5541, 13220], [5932, 12988], [6344, 12750], [6874, 12441],
    [7238, 12220], [7592, 12000]
  ]],
  [40, [
    [1603, 14900], [1911, 14703], [2261, 14471], [2646, 14221], [2993, 13985], [3222, 13838],
    [3787, 13471], [4178, 13221], [4559, 12988], [5106, 12650], [5446, 12441], [5792, 12220],
    [6021, 12070]
  ]],
  [45, [
    [209, 14900], [513, 14703], [863, 14471], [1234, 14221], [1574, 13986], [1793, 13838],
    [2316, 13471], [2687, 13221], [3030, 12988], [3418, 12750], [3567, 12674]
  ]],
  [50, [
    [0, 13977], [194, 13839], [481, 13636], [707, 13471], [856, 13368], [995, 13271]
  ]],
];

const retractedWarmBoundary = [
  [0, 52, 13492],
  [995, 50, 13271],
  [3567, 45, 12674],
  [6021, 40, 12070],
  [6284, 39.45, 12000],
  [7592, 35, 12000],
  [8898, 30, 12000],
  [10000, 25.38, 12000],
];

const maximumWeight = 14900;
const maximumAltitude = 10000;

function climbChart(isotherms, warmBoundary, seaLevelCapOat) {
  const capEdge = isotherms
    .filter(([, trace]) => trace[0][1] === maximumWeight)
    .map(([temperature, trace]) => [trace[0][0], temperature])
    .reverse();
  if (seaLevelCapOat !== undefined) capEdge.unshift([0, seaLevelCapOat]);

  return {
    isotherms,
    capEdge,
    warmTemperatures: warmBoundary.map(([altitude, temperature]) => [altitude, temperature]),
    warmWeights: warmBoundary.map(([altitude, , weight]) => [altitude, weight]),
  };
}

const climbCharts = new Map([
  ['extended', climbChart(extendedIsotherms, extendedWarmBoundary)],
  ['retracted', climbChart(retractedIsotherms, retractedWarmBoundary, 45.65)],
]);

function chartForFlaps(flaps) {
  const chart = climbCharts.get(flaps);
  if (!chart) throw new TypeError('Unknown flap setting.');
  return chart;
}

function interpolate(points, coordinate) {
  const upperIndex = points.findIndex(([x]) => x >= coordinate);
  const [upper, highValue] = points[upperIndex];
  if (upper === coordinate) return highValue;
  const [lower, lowValue] = points[upperIndex - 1];
  const fraction = (coordinate - lower) / (upper - lower);
  return lowValue + fraction * (highValue - lowValue);
}

function resolveAltitude(value) {
  if (!Number.isFinite(value) || value > maximumAltitude) {
    throw new RangeError('Pressure altitude is outside the chart.');
  }
  return Math.max(0, value);
}

function antiIceCorrection(mode) {
  if (mode === 'on') return 7;
  if (mode === 'off') return 0;
  throw new TypeError('Unknown engine anti-ice mode.');
}

export function maximumClimbOat(pressureAltitudeFt, antiIce = 'off', flaps = 'extended') {
  const { warmTemperatures } = chartForFlaps(flaps);
  return interpolate(warmTemperatures, resolveAltitude(pressureAltitudeFt)) - antiIceCorrection(antiIce);
}

export function takeoffClimbLimit(oat, pressureAltitudeFt, antiIce = 'off', flaps = 'extended') {
  const { isotherms, capEdge, warmTemperatures, warmWeights } = chartForFlaps(flaps);
  const altitude = resolveAltitude(pressureAltitudeFt);
  const chartMax = interpolate(warmTemperatures, altitude);
  const correction = antiIceCorrection(antiIce);
  if (!Number.isFinite(oat) || oat > chartMax - correction) {
    throw new RangeError('OAT is above the climb chart range for this altitude and configuration.');
  }

  const chartOat = Math.max(0, oat + correction);
  const profile = [];
  if (altitude <= capEdge.at(-1)[0]) {
    const capOat = interpolate(capEdge, altitude);
    if (chartOat <= capOat) return { weight: maximumWeight, chartOat, altitude };
    profile.push([capOat, maximumWeight]);
  }

  for (const [temperature, trace] of isotherms) {
    if (temperature >= chartMax || temperature <= (profile.at(-1)?.[0] ?? -Infinity)) continue;
    if (altitude < trace[0][0] || altitude > trace.at(-1)[0]) continue;
    profile.push([temperature, interpolate(trace, altitude)]);
  }
  profile.push([chartMax, interpolate(warmWeights, altitude)]);
  const weight = interpolate(profile, Math.min(chartOat, chartMax));
  return { weight, chartOat, altitude };
}

export function mountTakeoffClimb(document, units, limits) {
  const form = document.querySelector('#takeoff-climb');
  const oatInput = document.querySelector('#climb-oat');
  const altitudeInput = document.querySelector('#climb-altitude');
  const oatHelp = document.querySelector('#climb-oat-help');
  const altitudeHelp = document.querySelector('#climb-altitude-help');
  const chartOat = document.querySelector('#climb-chart-oat');
  const result = document.querySelector('#climb-result');
  const extendedSource = document.querySelector('#climb-source-extended');
  const retractedSource = document.querySelector('#climb-source-retracted');

  function update() {
    const antiIce = form.elements.antiIce.value;
    const flaps = form.elements.flaps.value;
    extendedSource.hidden = flaps !== 'extended';
    retractedSource.hidden = flaps !== 'retracted';
    const altitude = limits.read(altitudeInput, altitudeHelp, { min: 0, max: maximumAltitude, dimension: 'length' });
    const oatMax = maximumClimbOat(Number.isFinite(altitude) ? altitude : 0, antiIce, flaps);
    const oat = limits.read(oatInput, oatHelp, { min: -antiIceCorrection(antiIce), max: oatMax, dimension: 'temperature' });
    result.value = '—';
    chartOat.textContent = '';
    if (Number.isFinite(oat) && Number.isFinite(altitude)) {
      const limit = takeoffClimbLimit(oat, altitude, antiIce, flaps);
      result.value = `≈${units.result(Math.round(limit.weight / 10) * 10, 'weight', Math.floor)}`;
      if (limit.chartOat !== oat) {
        chartOat.textContent = `Chart OAT ${Number(limit.chartOat.toFixed(1))}°C`;
      }
    }
  }

  form.addEventListener('input', update);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    update();
  });
  update();
}
