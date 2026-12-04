import { takeoffSegmentLimits, createTakeoffSegment, mountFlapTakeoffSegment } from './takeoff-segment.js';

export { takeoffSegmentLimits as firstSegmentLimits };

// AFM 5-36 scan. Each trace is [OAT °C, vertical coordinate in the source scan],
// starting at sea level and increasing by 2,000 ft.
const pressureTraces = [
  [[-15, 651], [-10, 661], [-5, 669.5], [0, 678.5], [5, 686], [10, 694.5], [15, 703],
    [20, 710], [25, 721], [30, 729], [35, 745.5], [38, 765], [40, 784],
    [44, 823], [48, 874], [52, 927]],
  [[-19, 679], [-15, 686], [-10, 694.5], [-5, 703], [0, 711.5], [5, 721], [10, 729],
    [15, 736], [20, 743.5], [25, 753.5], [28, 763], [30, 778], [35, 819],
    [40, 866], [44, 906], [48, 955.5]],
  [[-23, 705], [-20, 709.5], [-15, 721], [-10, 726.5], [-5, 736], [0, 745], [5, 753],
    [10, 761], [15, 768.5], [20, 783], [25, 812], [28, 834], [30, 850], [35, 890],
    [40, 939], [44, 983.5]],
  [[-27, 728], [-25, 734], [-20, 743.5], [-15, 753], [-10, 762.5], [-5, 771], [0, 780],
    [5, 787.5], [10, 797], [15, 815], [20, 849], [25, 883], [28, 904.5], [30, 917], [35, 963.5], [40, 1010]],
  [[-31, 756], [-30, 758.5], [-25, 769.5], [-20, 778.5], [-15, 787.5], [-10, 796.5], [-5, 804],
    [0, 808.5], [5, 823.5], [10, 853], [15, 886], [20, 918], [25, 951.5],
    [30, 989], [35, 1035.5], [36, 1046]],
  [[-34, 787], [-30, 793], [-25, 803], [-20, 813.5], [-15, 819.5], [-10, 826], [-5, 836],
    [0, 858.5], [5, 892], [10, 919.5], [15, 953.5], [20, 982], [25, 1017.5],
    [30, 1056.5], [32, 1077]],
];

const scaleY = y => (787 - y) / 62.65;
const massStations = [12000, 12500, 13000, 13500, 14000, 14450, 14900];
// Weight panel: [reference coordinate, sampled ordinates by ascending weight].
const weightGuides = [
  [-5, [960.5, 991, 1020.2, 1040, 1065.5, 1084.5]],
  [-4, [889, 920, 949, 975.5, 1001, 1020]],
  [-3, [817, 849, 881, 910, 934, 956]],
  [-2, [743, 777, 810.6, 842, 868, 890.5]],
  [-1, [668, 703, 739, 773, 802, 827]],
  [0, [593, 628.5, 666.5, 704, 734, 761]],
  [1, [514, 553.5, 594.3, 632, 664, 695]],
  [2, [433, 475, 520.3, 564, 597, 629]],
].map(([reference, ys]) => [reference, massStations.map((weight, index) =>
  [weight, weight === 14900 ? reference : scaleY(ys[index])])]);

// Wind panel: [reference gradient %, gradient at 10 kt tailwind %, headwind end point].
// The two outer guides end at the chart borders.
const windGuides = [
  [-5, -4.55, [0, -5]],
  [-4, -3.68, [30, -4.39]],
  [-3, -2.75, [30, -3.28]],
  [-2, -1.79, [30, -2.15]],
  [-1, -0.94, [30, -1.01]],
  [0, -0.04, [30, 0.135]],
  [1, 0.86, [30, 1.30]],
  [2, 1.73, [30, 2.47]],
  [3, 2.60, [30, 3.63]],
  [4, 3.45, [30, 4.83]],
  [5, 4.35, [30, 6.04]],
  [6, 5.16, [24, 7]],
].map(([reference, tailwind, headwind]) => [reference,
  [[-10, tailwind], [0, reference], ...(headwind[0] ? [headwind] : [])]]);

const firstSegmentExtended = createTakeoffSegment({ page: '5-36', pressureTraces, scaleY, weightGuides, windGuides, referenceWeight: 14900, correctForAntiIce: value => value - 0.8 });

// AFM 5-58. Ordinates are readings from the supplied scan, one trace per
// 2,000 ft of pressure altitude from sea level.
const retractedPressureTraces = [
  [[-15, 665.5], [-10, 676.5], [-5, 686.5], [0, 692.5], [5, 702.5], [10, 710],
    [15, 718.5], [20, 727], [25, 737], [30, 748.5], [34, 756], [35, 769],
    [40, 817.5], [44, 856.5], [48, 905], [50, 934], [52, 962]],
  [[-19, 692.5], [-15, 701.5], [-10, 710.5], [-5, 720], [0, 728.5], [5, 738],
    [10, 748], [15, 755], [20, 763], [25, 775], [28, 787], [30, 803],
    [35, 847.5], [40, 893.5], [44, 940.5], [46, 970], [48, 993]],
  [[-23, 722.5], [-20, 727.5], [-15, 736.5], [-10, 747.5], [-5, 756], [0, 765.5],
    [5, 775], [10, 783.5], [15, 790.5], [20, 802.5], [25, 836], [28, 860],
    [30, 877], [35, 922], [40, 975.5], [44, 1020]],
  [[-27, 750.5], [-25, 755], [-20, 764], [-15, 773.5], [-10, 783.5], [-5, 793],
    [0, 802], [5, 807.5], [10, 818.5], [15, 844], [20, 878], [25, 911.5],
    [28, 935], [30, 952], [35, 1001], [40, 1053.5]],
  [[-31, 780.5], [-30, 781.5], [-25, 791], [-20, 800.5], [-15, 809.5], [-10, 818.5],
    [-5, 824], [0, 833], [5, 849], [10, 882.5], [15, 916.5], [20, 950],
    [25, 985], [28, 1008.5], [30, 1026], [35, 1078], [36, 1086]],
  [[-35, 808.5], [-30, 817], [-25, 824], [-20, 834.5], [-15, 843], [-10, 852],
    [-5, 861], [0, 892.5], [5, 921.5], [10, 952], [15, 986], [20, 1017.5],
    [25, 1054], [28, 1080], [30, 1097], [32, 1116]],
];

const retractedScaleY = y => (820 - y) / 65.2;
const retractedWeightGuides = [
  [-5, [998, 1031, 1060.5, 1083, 1107, 1126]],
  [-4, [923, 958, 988, 1014.5, 1039.5, 1060]],
  [-3, [847, 883, 917.5, 946, 970.5, 993]],
  [-2, [774, 810.5, 844.5, 873.5, 902.5, 927]],
  [-1, [694, 734.5, 770, 801, 833, 860]],
  [0, [618, 657, 694, 729, 762, 793]],
  [1, [541, 581.5, 619, 655.5, 693, 724.5]],
  [2, [465, 503, 542.5, 582.5, 623, 657]],
  [3, [387, 426.5, 465, 507.5, 552, 590]],
].map(([reference, ys]) => [reference, massStations.map((weight, index) =>
  [weight, weight === 14900 ? reference : retractedScaleY(ys[index])])]);

// Left and right endpoints are read from the signed wind branches.
const retractedWindGuides = [
  [-5, -4.56, [0, -5]],
  [-4, -3.65, [30, -4.37]],
  [-3, -2.72, [30, -3.27]],
  [-2, -1.84, [30, -2.13]],
  [-1, -0.97, [30, -1]],
  [0, -0.05, [30, 0.145]],
  [1, 0.88, [30, 1.31]],
  [2, 1.76, [30, 2.48]],
  [3, 2.65, [30, 3.63]],
  [4, 3.50, [30, 4.80]],
  [5, 4.40, [30, 5.98]],
  [6, 5.21, [26, 7]],
].map(([reference, tailwind, headwind]) => [reference,
  [[-10, tailwind], [0, reference], ...(headwind[0] ? [headwind] : [])]]);

const firstSegmentRetracted = createTakeoffSegment({
  page: '5-58',
  pressureTraces: retractedPressureTraces,
  scaleY: retractedScaleY,
  weightGuides: retractedWeightGuides,
  windGuides: retractedWindGuides,
  referenceWeight: 14900,
  correctForAntiIce: value => value - 0.7,
});

const firstSegmentCharts = new Map([
  ['extended', firstSegmentExtended],
  ['retracted', firstSegmentRetracted],
]);

function firstSegmentChart(flaps) {
  const chart = firstSegmentCharts.get(flaps);
  if (!chart) throw new RangeError('Select a flap configuration.');
  return chart;
}

export function firstSegmentTemperatureRange(altitude, flaps = 'extended') {
  return firstSegmentChart(flaps).temperatureRange(altitude);
}

export function firstSegmentGradient({ flaps = 'extended', ...inputs }) {
  return firstSegmentChart(flaps).calculate(inputs);
}

export function mountFirstSegment(document, limits) {
  mountFlapTakeoffSegment(document, limits, {
    formId: 'first-segment',
    prefix: 'segment',
    outputId: 'segment-gradient',
    chartForFlaps: firstSegmentChart,
  });
}
