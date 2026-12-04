import { createTakeoffSegment, mountFlapTakeoffSegment } from './takeoff-segment.js';

// AFM 5-38 scan. [OAT °C, ordinate in the scan], every 2,000 ft from sea level.
const pressureTraces = [
  [[-15, 962], [-10, 958], [-5, 953.5], [0, 948], [5, 945], [10, 938.5], [15, 933],
    [20, 927], [25, 922.5], [30, 915.5], [35, 903.5], [39, 889.5], [42, 867.5],
    [44, 848], [48, 794], [50, 758], [52, 707]],
  [[-18.5, 955], [-15, 950.5], [-10, 945], [-5, 940.5], [0, 934.5], [5, 926.5], [10, 919.5],
    [15, 917], [20, 910], [25, 900], [30, 884], [32.5, 874.5], [35, 861.5], [39, 826],
    [42, 776.5], [44, 736], [48, 629]],
  [[-22.5, 945.5], [-20, 943.5], [-15, 936], [-10, 927.5], [-5, 924], [0, 919],
    [5, 909.5], [10, 903.5], [15, 897.5], [20, 883], [25, 859.5], [28, 845.5],
    [30, 830.5], [32.5, 808.5], [35, 780], [39, 699.5], [42, 594.5], [44, 530]],
  [[-26.5, 935], [-25, 932], [-20, 925], [-15, 920.5], [-10, 911.5], [-5, 902.5],
    [0, 896.5], [5, 890], [10, 880], [15, 861.5], [20, 826.5], [25, 786],
    [28, 756.5], [30, 728], [32.5, 678.5], [35, 611], [39, 458.5]],
  [[-30.5, 923], [-25, 914], [-20, 903.5], [-15, 897.5], [-10, 889.5], [-5, 881.5],
    [0, 874], [5, 858.5], [10, 824.5], [15, 780.5], [20, 727.5], [25, 653],
    [28, 590], [30, 532], [32.5, 433]],
  [[-34.5, 908], [-30, 900.5], [-25, 890.5], [-20, 880], [-15, 872.5], [-10, 862.5],
    [-5, 847.5], [0, 817.5], [5, 775.5], [10, 725.5], [15, 655.5], [20, 544], [24, 416]],
];

const scaleY = y => (1092 - y) / 240.7;
const scaleWindY = y => (1091.5 - y) / 240.7;
const weightGuides = [
  [[12000, 962.8], [12500, 953.5], [13000, 948.5], [13500, 944], [14000, 940], [14500, 931.5], [14900, 925.5]],
  [[12000, 907], [12500, 896.5], [13000, 886.5], [13500, 877.5], [14000, 864], [14500, 850], [14900, 838]],
  [[12000, 851], [12500, 832], [13000, 814.5], [13500, 795.5], [14000, 775.5], [14500, 745.5], [14900, 715]],
  [[12000, 786], [12500, 759], [13000, 730.5], [13500, 702], [14000, 649.5], [14500, 581], [14900, 515.5]],
  [[12000, 730], [12500, 693.5], [13000, 650], [13500, 591], [14000, 490.5], [14335, 370]],
  [[12000, 610.5], [12500, 545], [13000, 451], [13300, 370]],
  [[12000, 490.5], [12500, 411.5], [12620, 370]],
].map(trace => [scaleY(trace[0][1]), trace.map(([weight, y]) => [weight, scaleY(y)])]);

// [Zero wind, 10 kt tailwind, 10 kt headwind, 30 kt headwind] ordinates.
// The uppermost tailwind guide is cut off by the chart border.
const windGuides = [
  [971, 956, 973.5, 984],
  [911, 892, 916.8, 930],
  [851, 829, 859, 878],
  [790, 765, 801.5, 824],
  [730, 702, 742.5, 772],
  [670, 636, 684.5, 719],
  [610, 571, 627.5, 666],
  [550, 509, 571, 613],
  [490, 444, 511.5, 562],
  [430, 382, 455, 509],
  [370, null, 397.2, 457],
].map(([reference, tail, head10, head30]) => [
  scaleWindY(reference), [
    ...(tail === null ? [] : [[-10, scaleWindY(tail)]]),
    [0, scaleWindY(reference)],
    [10, scaleWindY(head10)],
    [30, scaleWindY(head30)],
  ],
]);

const thirdSegmentExtended = createTakeoffSegment({
  page: '5-38',
  pressureTraces,
  scaleY,
  weightGuides,
  windGuides,
  referenceWeight: 12000,
  correctForAntiIce: distance => distance * 1.26,
  // The arrow drawn in the ambient panel is a measured interior chart point.
  referenceSample: { oat: 28, altitude: 5003, ordinate: 786, oatBounds: [25, 30], altitudeBounds: [4000, 6000] },
});

// AFM 5-60 scan. Ordinates run from sea level to 10,000 ft in 2,000-ft steps.
const retractedPressureTraces = [
  [[-15, 1070], [-10, 1067.5], [-5, 1066], [0, 1063], [5, 1060], [10, 1057], [15, 1054],
    [20, 1051], [25, 1048], [30, 1044.5], [35, 1037.5], [39, 1028], [42, 1016],
    [44, 1004], [48, 974], [50, 947.5], [52, 922]],
  [[-19, 1067], [-15, 1063.5], [-10, 1061], [-5, 1059], [0, 1056], [5, 1052.5], [10, 1049],
    [15, 1045.5], [20, 1041.5], [25, 1036], [30, 1026.5], [35, 1012.5], [39, 992],
    [42, 966.5], [44, 943], [46, 915], [48, 882]],
  [[-23, 1062], [-20, 1059.5], [-15, 1056.5], [-10, 1053.5], [-5, 1051], [0, 1047.5],
    [5, 1042], [10, 1038.5], [15, 1035], [20, 1026.5], [25, 1012.5], [28, 1003],
    [30, 997], [32.5, 983.5], [35, 969], [39, 921.5], [42, 870.5], [44, 830]],
  [[-27, 1057.5], [-25, 1056], [-20, 1052], [-15, 1048], [-10, 1044.5], [-5, 1040],
    [0, 1035.5], [5, 1033.5], [10, 1029], [15, 1016.5], [20, 995.5], [25, 974.5],
    [28, 958], [30, 942.5], [32.5, 913], [35, 873.5], [39, 772], [40, 744]],
  [[-31, 1050], [-25, 1045.5], [-20, 1042.5], [-15, 1037.5], [-10, 1032], [-5, 1028.5],
    [0, 1025.5], [5, 1013.5], [10, 997], [15, 972.5], [20, 945], [25, 910.5],
    [28, 868.5], [30, 825], [32.5, 755], [33, 742]],
  [[-35, 1044], [-30, 1039.5], [-25, 1035], [-20, 1029.5], [-15, 1025.5], [-10, 1022],
    [-5, 1011.5], [0, 995], [5, 973], [10, 945], [15, 905], [20, 838.5], [23, 787],
    [24, 768], [25, 744]],
];

const retractedScaleY = y => (1124 - y) / 158.8;
const retractedWeightGuides = [
  [[12000, 1071], [12500, 1063], [13000, 1058], [13500, 1054], [14000, 1054.5], [14500, 1056], [14900, 1056.5]],
  [[12000, 1037.5], [12500, 1026], [13000, 1019.5], [13500, 1018], [14000, 1016.5], [14500, 1015.5], [14900, 1015.5]],
  [[12000, 998.5], [12500, 986], [13000, 970], [13500, 962], [14000, 948], [14500, 938], [14900, 930.5]],
  [[12000, 970.5], [12500, 948.5], [13000, 934], [13500, 917], [14000, 894], [14500, 858], [14900, 823]],
  [[12000, 925.5], [12500, 904.5], [13000, 875.5], [13500, 838], [14000, 780.5], [14500, 686], [14900, 584.5]],
  [[12000, 886], [12500, 857], [13000, 813], [13500, 749.5], [14000, 631], [14500, 413.5], [14650, 330]],
  [[12000, 847], [12500, 806.5], [13000, 749.5], [13500, 617], [14000, 406], [14140, 330]],
  [[12000, 799.5], [12500, 754], [13000, 662.5], [13500, 480.5], [13700, 330]],
  [[12000, 743], [12500, 685], [13000, 532.5], [13140, 404], [13200, 330]],
].map(trace => [retractedScaleY(trace[0][1]), trace.map(([weight, y]) => [weight, retractedScaleY(y)])]);

// [Zero wind, 10 kt tailwind, 10 kt headwind, 30 kt headwind].
const retractedWindGuides = [
  [1071, 1065, 1073, 1078],
  [981, 960, 986, 998],
  [902, 878, 910, 927],
  [822, 794, 834, 857],
  [744, 712, 757, 786],
  [664, 628, 679.5, 714],
  [584, 545, 602.5, 642],
  [504, 467, 526.5, 572],
  [423, 370, 449.5, 499.5],
  [346, null, 373, 428],
].map(([reference, tail, head10, head30]) => [
  retractedScaleY(reference), [
    ...(tail === null ? [] : [[-10, retractedScaleY(tail)]]),
    [0, retractedScaleY(reference)],
    [10, retractedScaleY(head10)],
    [30, retractedScaleY(head30)],
  ],
]);

const thirdSegmentRetracted = createTakeoffSegment({
  page: '5-60',
  pressureTraces: retractedPressureTraces,
  scaleY: retractedScaleY,
  weightGuides: retractedWeightGuides,
  windGuides: retractedWindGuides,
  referenceWeight: 12000,
  correctForAntiIce: distance => distance * 1.25,
  referenceSample: { oat: 28, altitude: 5003, ordinate: 974.5, oatBounds: [25, 30], altitudeBounds: [4000, 6000] },
});

const thirdSegmentCharts = new Map([
  ['extended', thirdSegmentExtended],
  ['retracted', thirdSegmentRetracted],
]);

function thirdSegmentChart(flaps) {
  const chart = thirdSegmentCharts.get(flaps);
  if (!chart) throw new RangeError('Select a flap configuration.');
  return chart;
}

export function thirdSegmentTemperatureRange(altitude, flaps = 'extended') {
  return thirdSegmentChart(flaps).temperatureRange(altitude);
}

export function thirdSegmentDistance({ flaps = 'extended', ...inputs }) {
  return thirdSegmentChart(flaps).calculate(inputs);
}

export function mountThirdSegment(document, limits) {
  mountFlapTakeoffSegment(document, limits, {
    formId: 'third-segment',
    prefix: 'third',
    outputId: 'third-distance',
    chartForFlaps: thirdSegmentChart,
  });
}
