import { createTakeoffSegment, readTrace, takeoffSegmentLimits } from './takeoff-segment.js';
import { extendedClimbData } from './two-engine-climb-extended.js';

// AFM 5-64. Trace stations are pressure altitude in ft and [OAT °C, scan ordinate].
const pressureLines = [
  [0, [
    [-15, 508], [-10, 510], [-2, 513.5], [6, 516.5], [14, 520.5], [22, 523], [30, 527], [38, 531.5],
    [40, 535], [42, 543], [44, 556], [46, 575.5], [48, 593], [50, 616], [52, 637],
  ]],
  [2000, [
    [-19, 514.5], [-14, 517], [-6, 521], [2, 524.5], [10, 529], [18, 531.5], [26, 535], [30, 537.5],
    [34, 540.5], [36, 545], [38, 561.5], [42, 594.5], [46, 629], [48, 648],
  ]],
  [4000, [
    [-23, 525], [-18, 526.5], [-10, 530], [-2, 532], [6, 536], [14, 541.5], [22, 544], [26, 546.5],
    [28, 550], [30, 562.5], [34, 585], [38, 616], [42, 645.5], [44, 661],
  ]],
  [6000, [
    [-27, 534.5], [-22, 536], [-14, 538], [-6, 544.5], [2, 547.5], [10, 551], [18, 556.5], [20, 561],
    [22, 567.5], [26, 588.5], [30, 610], [34, 636], [38, 666], [40, 682],
  ]],
  [8000, [
    [-31, 542], [-26, 544], [-18, 548], [-10, 551], [-2, 557], [4, 560], [8, 563], [12, 567],
    [14, 575.5], [18, 597.5], [22, 618], [26, 636], [30, 659.5], [34, 689], [36, 704.5],
  ]],
  [10000, [
    [-35, 550], [-30, 553], [-22, 558], [-14, 563.5], [-6, 568.5], [-2, 571], [2, 574], [6, 584.5],
    [10, 603], [14, 622], [18, 645.5], [22, 665], [26, 687.5], [30, 714.5], [32, 731],
  ]],
  [12000, [
    [-39, 558.5], [-34, 564], [-30, 565.5], [-22, 570.5], [-18, 573], [-14, 575.5], [-10, 583.5],
    [-6, 586.5], [-2, 600.5], [-1, 604.5], [2, 618.5], [6, 635], [10, 650.5], [14, 670.5], [18, 693],
    [22, 716.5], [26, 743.5], [28, 757.5],
  ]],
  [14000, [
    [-43, 567], [-38, 573], [-34, 576.5], [-30, 579], [-26, 581.5], [-22, 584], [-18, 587],
    [-14, 605.5], [-10, 622.5], [-6, 637], [-2, 652], [-1, 656], [2, 664], [6, 678], [10, 697.5],
    [14, 721.5], [18, 746], [22, 770.5], [24, 784],
  ]],
  [16000, [
    [-47, 581.5], [-42, 584.5], [-38, 586.5], [-34, 590], [-30, 598.5], [-26, 609.5], [-22, 624.5],
    [-18, 641], [-14, 655], [-10, 672.5], [-6, 686], [-2, 698], [2, 711.5], [6, 729.5], [10, 752],
    [14, 778], [18, 801], [20, 812.5],
  ]],
  [18000, [
    [-51, 595], [-46, 596], [-42, 601.5], [-38, 615.5], [-34, 630.5], [-30, 647], [-26, 661],
    [-22, 675.5], [-18, 691], [-14, 707], [-10, 721.5], [-6, 734.5], [-2, 747.5], [2, 764.5],
    [6, 786], [10, 808.5], [14, 832.5], [16, 842.5],
  ]],
  [20000, [
    [-55, 607], [-50, 621.5], [-46, 634.5], [-42, 653.5], [-38, 666.5], [-34, 682], [-30, 696.5],
    [-26, 711], [-22, 726], [-18, 741.5], [-14, 756], [-10, 769.5], [-6, 782.5], [-2, 801.5],
    [2, 818], [6, 840], [10, 860.5], [12, 874.5],
  ]],
  [22000, [
    [-59, 648], [-54, 658.5], [-50, 673.5], [-46, 689.5], [-42, 704], [-38, 718], [-34, 731.5],
    [-30, 746.5], [-26, 759.5], [-22, 774.5], [-18, 789], [-14, 802], [-10, 817], [-6, 835],
    [-2, 852], [2, 872], [6, 893], [8, 905],
  ]],
  [24000, [
    [-62, 687.5], [-58, 699.5], [-54, 713], [-50, 727], [-46, 741], [-42, 753.5], [-38, 766.5],
    [-34, 780], [-30, 793.5], [-26, 807], [-22, 822], [-18, 836.5], [-14, 852.5], [-10, 867.5],
    [-6, 885], [-2, 903], [2, 924], [4.3, 936.5],
  ]],
  [26000, [
    [-66, 729.5], [-62, 743], [-58, 752.5], [-54, 765.5], [-50, 779], [-46, 791], [-42, 803.5],
    [-38, 816.5], [-34, 829.5], [-30, 841], [-26, 857], [-22, 871.5], [-18, 885.5], [-14, 901.5],
    [-10, 918.5], [-6, 937], [-2, 957.5], [0, 971],
  ]],
  [28000, [
    [-70, 770], [-66, 781.5], [-62, 792.5], [-58, 804.5], [-54, 817.5], [-50, 830], [-46, 839],
    [-42, 854], [-38, 866], [-34, 879.5], [-30, 893], [-26, 906], [-22, 918.5], [-18, 934.5],
    [-14, 952.5], [-10, 972.5], [-6, 992], [-4, 1005],
  ]],
  [29000, [
    [-72, 791], [-70, 797], [-66, 804.5], [-62, 817.5], [-58, 829.5], [-54, 841.5], [-50, 854.5],
    [-46, 865.5], [-42, 876.5], [-38, 890.5], [-34, 903], [-30, 916], [-26, 930], [-22, 944],
    [-18, 960], [-14, 979], [-10, 998.5], [-6, 1021],
  ]],
  [31000, [
    [-77, 835], [-74, 838], [-70, 847.5], [-66, 856.5], [-62, 867.5], [-58, 878], [-54, 890],
    [-50, 900.5], [-46, 911], [-42, 924.5], [-38, 936.5], [-34, 948.5], [-30, 962], [-26, 977],
    [-22, 991.5], [-18, 1009], [-14, 1028], [-10, 1049],
  ]],
  [33000, [
    [-80, 879], [-78, 881], [-74, 887.5], [-70, 895], [-66, 903.5], [-62, 912], [-58, 925],
    [-54, 934], [-50, 945], [-46, 956.5], [-42, 969], [-38, 982], [-34, 994.5], [-30, 1010],
    [-26, 1023.5], [-22, 1039.5], [-18, 1058], [-14, 1079], [-13.5, 1082],
  ]],
  [35000, [
    [-84, 925], [-82, 926], [-78, 929], [-74, 937], [-70, 944], [-66, 952], [-62, 960.5],
    [-58, 970.5], [-54, 981], [-50, 993.5], [-46, 1005], [-42, 1018], [-38, 1030.5], [-34, 1044],
    [-30, 1058], [-26, 1073], [-22, 1090.5], [-19, 1107],
  ]],
  [37000, [
    [-86, 971], [-82, 973], [-78, 978], [-74, 983], [-70, 990], [-66, 998.5], [-62, 1009],
    [-58, 1018.5], [-54, 1031.5], [-50, 1042.5], [-46, 1055], [-42, 1068], [-38, 1080.5], [-34, 1094],
    [-30, 1107],
  ]],
  [39000, [
    [-86, 1018], [-82, 1018], [-78, 1019.5], [-74, 1025], [-70, 1033.5], [-66, 1040.5], [-62, 1051],
    [-58, 1062], [-54, 1074.5], [-50, 1087.5], [-46, 1103.5], [-45, 1107],
  ]],
  [41000, [
    [-85.5, 1066], [-82, 1066], [-78, 1067], [-74, 1070.5], [-70, 1076], [-66, 1083.5], [-62, 1093],
    [-58, 1107],
  ]],
];

const weightLimits = { ...takeoffSegmentLimits.weight, dimension: 'weight' };
const weights = [12000, 12500, 13000, 13500, 14000, 14500, 14900];

function createClimbChart({
  page, pressureLines, pixelsPer500Fpm, ambientZero, weightZero, gradientZero,
  weightLines, gradientTicks, referenceSample,
}) {
  const pressureAltitudes = pressureLines.map(([altitude]) => altitude);
  const feetPerMinutePerPixel = 500 / pixelsPer500Fpm;
  const weightGuides = weightLines.map(([reference, ordinates]) => [
    reference,
    weights.map((weight, index) => [
      weight, index < ordinates.length ? (weightZero - ordinates[index]) * feetPerMinutePerPixel : reference,
    ]),
  ]);
  const chart = createTakeoffSegment({
    page,
    pressureAltitudes,
    pressureTraces: pressureLines.map(([, trace]) => trace),
    scaleY: y => (ambientZero - y) * feetPerMinutePerPixel,
    referenceWeight: weights.at(-1),
    weightGuides,
    correctForAntiIce: rate => rate - 300,
    referenceSample,
  });
  return {
    ...chart,
    altitudeLimits: { min: 0, max: pressureAltitudes.at(-1), dimension: 'length' },
    temperatureLimits: {
      min: Math.min(...pressureLines.map(([, trace]) => trace[0][0])),
      max: Math.max(...pressureLines.map(([, trace]) => trace.at(-1)[0])),
    },
    // Each chart has its own nonlinear gradient ruler and zero tick.
    gradientScale: gradientTicks.map(([y, gradient]) => [(gradientZero - y) * feetPerMinutePerPixel, gradient]),
  };
}

const climbCharts = new Map([
  ['retracted', createClimbChart({
    page: '5-64',
    pressureLines,
    pixelsPer500Fpm: 90.5,
    ambientZero: 1017.5,
    weightZero: 1018.5,
    gradientZero: 1017,
    weightLines: [
      [-500, [1032, 1045, 1058, 1072, 1086.5, 1098]],
      [0, [929, 945.5, 960.5, 978.5, 991.5, 1005]],
      [500, [828.5, 842, 864.5, 883.5, 897.5, 912.5]],
      [1000, [724, 745, 765.5, 788, 803, 820.5]],
      [1500, [618, 641.5, 667.5, 690.5, 709, 728.5]],
      [2000, [512.5, 540.5, 567, 592.5, 615, 637]],
      [2500, [405, 438, 468, 494.5, 521, 546.5]],
      [3000, [294, 336, 368.5, 397, 426, 455.5]],
    ],
    gradientTicks: [
      [1248, -5], [1017, 0], [839.5, 5], [689.5, 10], [544, 15],
      [428, 20], [350, 25], [310.5, 30],
    ],
    referenceSample: {
      oat: -1, altitude: 12500, ordinate: 619, oatBounds: [-2, 2], altitudeBounds: [12000, 14000],
    },
  })],
  ['extended', createClimbChart(extendedClimbData)],
]);

function climbChartForFlaps(flaps) {
  const chart = climbCharts.get(flaps);
  if (!chart) throw new RangeError('Invalid flap configuration for two-engine climb.');
  return chart;
}

export function twoEngineClimbTemperatureRange(altitude, flaps = 'retracted') {
  return climbChartForFlaps(flaps).temperatureRange(altitude);
}

export function twoEngineClimb({ oat, altitude, weight, antiIce, flaps = 'retracted' }) {
  const chart = climbChartForFlaps(flaps);
  const rate = chart.calculate({ oat, altitude, weight, antiIce, wind: 0 });
  if (rate === null) return null;
  const gradient = readTrace(chart.gradientScale, rate);
  return { rate, gradient };
}

export function mountTwoEngineClimb(document, units, limits) {
  const form = document.getElementById('two-engine-climb');
  const rate = document.getElementById('two-climb-rate');
  const gradient = document.getElementById('two-climb-gradient');
  const status = document.getElementById('two-climb-status');
  const sources = form.closest('section').querySelectorAll('[data-two-climb-flaps]');
  const read = (name, bounds) => limits.read(
    document.getElementById('two-climb-' + name),
    document.getElementById('two-climb-' + name + '-help'),
    bounds,
  );

  function update() {
    const flaps = form.elements.flaps.value;
    const chart = climbChartForFlaps(flaps);
    for (const source of sources) source.hidden = source.dataset.twoClimbFlaps !== flaps;
    const altitude = read('altitude', chart.altitudeLimits);
    const temperature = Number.isFinite(altitude) ? chart.temperatureRange(altitude) : chart.temperatureLimits;
    const oat = read('oat', {
      min: Math.ceil((temperature.min - 1e-9) * 10) / 10,
      max: Math.floor((temperature.max + 1e-9) * 10) / 10,
      dimension: 'temperature',
    });
    const weight = read('weight', weightLimits);
    rate.value = '—';
    gradient.value = '—';
    status.textContent = '';
    if (![oat, altitude, weight].every(Number.isFinite)) return;
    const result = twoEngineClimb({ oat, altitude, weight, flaps, antiIce: form.elements.antiIce.value });
    if (result === null) {
      status.textContent = 'Outside digitized guides.';
      return;
    }
    const displayRate = units.label('length') === 'ft' ? Math.round(result.rate) : result.rate;
    rate.value = `≈${units.result(displayRate, 'length', Math.round)}`;
    if (result.gradient === null) {
      status.textContent = 'Rate outside the climb gradient scale.';
      return;
    }
    gradient.value = `≈${result.gradient.toFixed(1)}`;
  }

  form.addEventListener('input', update);
  form.addEventListener('submit', event => {
    event.preventDefault();
    update();
  });
  update();
}
