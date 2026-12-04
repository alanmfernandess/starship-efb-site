import { createTakeoffSegment, mountFlapTakeoffSegment } from './takeoff-segment.js';

// AFM 5-37 scan. [OAT °C, ordinate in the scan], every 2,000 ft from sea level.
const pressureTraces = [
  [[-15, 703], [-10, 710.5], [-5, 719], [0, 726.5], [5, 733], [10, 740.5], [15, 747.5],
    [20, 754], [25, 758], [30, 768.5], [34, 775], [35, 784.5], [40, 819],
    [45, 865], [49, 911], [52, 940]],
  [[-19, 728], [-15, 732], [-10, 740], [-5, 748.5], [0, 755], [5, 762], [10, 769.5],
    [15, 775], [20, 783.5], [25, 791], [28, 800], [30, 813], [35, 845],
    [40, 892], [44, 931], [48, 966]],
  [[-23, 752], [-20, 754.5], [-15, 758.5], [-10, 768.5], [-5, 776], [0, 784], [5, 791],
    [10, 797], [15, 804], [20, 815], [25, 842.5], [28, 861], [30, 875],
    [35, 908], [40, 956], [44, 991]],
  [[-27, 774], [-25, 776], [-20, 783.5], [-15, 790.5], [-10, 799], [-5, 806], [0, 814],
    [5, 821], [10, 829], [15, 846], [20, 875.5], [25, 904.5], [28, 923.5], [30, 935.5],
    [35, 977], [40, 1018]],
  [[-30, 797], [-25, 805], [-20, 814.5], [-15, 817.5], [-10, 827.5], [-5, 834], [0, 841],
    [5, 853.5], [10, 878.5], [15, 907.5], [20, 935.5], [25, 963], [30, 995.5],
    [35, 1035], [36, 1046]],
  [[-34, 821], [-30, 827.5], [-25, 836], [-20, 843], [-15, 849], [-10, 856], [-5, 866],
    [0, 889], [5, 914], [10, 939], [15, 964.5], [20, 992.5], [25, 1021],
    [30, 1055], [32, 1071]],
];

// Zero ordinates are read in each panel independently to account for scan alignment.
const scaleY = y => (931.5 - y) / 58.54;
const scaleWeightY = y => (932 - y) / 58.54;
const scaleWindY = y => (932.5 - y) / 58.54;
const masses = [12000, 12500, 13000, 13500, 14000, 14500, 14900];
// The last ordinate in each row is the guide's intersection with the reference line.
const weightGuides = [
  [930, 959, 987.5, 1010, 1034, 1054, 1073],
  [850, 883, 914.5, 941.5, 968, 993, 1011],
  [774, 811, 841.5, 873.5, 901, 928, 948],
  [707, 744, 777.5, 812.5, 838, 864, 886],
  [631, 668, 700.5, 737.5, 769.5, 801.5, 823],
  [552, 595.5, 636.5, 671, 704, 738, 759],
  [477, 530, 564.5, 605.5, 640.5, 678, 701],
].map(row => [scaleWeightY(row.at(-1)), masses.map((weight, index) => [weight, scaleWeightY(row[index])])]);

// [Zero wind ordinate, 10 kt tailwind ordinate, 30 kt headwind ordinate].
const windGuides = [
  [1075, 1066, 1087],
  [999, 998, 1003],
  [924, 929, 916.5],
  [849, 863, 831.5],
  [775, 796, 741.5],
  [699, 729, 653.5],
  [626, 663, 570.5],
  [552, 604, 479],
  [477, 539, 384],
].map(([reference, tail, head]) => [
  scaleWindY(reference),
  [[-10, scaleWindY(tail)], [0, scaleWindY(reference)], [30, scaleWindY(head)]],
]);

const secondSegmentExtended = createTakeoffSegment({ page: '5-37', pressureTraces, scaleY, weightGuides, windGuides, referenceWeight: 14900, correctForAntiIce: value => value - 1 });

// AFM 5-59 scan. One trace per 2,000 ft of pressure altitude from sea level.
const retractedPressureTraces = [
  [[-15, 723.5], [-10, 733], [-5, 739.5], [0, 743.5], [5, 753], [10, 760],
    [15, 766], [20, 774], [25, 781.5], [28, 789], [30, 791.5], [33, 796],
    [35, 808], [40, 846], [45, 888], [50, 945], [52, 971]],
  [[-19, 747], [-15, 752], [-10, 759.5], [-5, 766], [0, 774.5], [5, 784.5],
    [10, 791.5], [15, 795], [20, 805], [25, 814.5], [27.5, 820], [30, 833],
    [35, 872.5], [40, 915.5], [44, 952], [48, 997]],
  [[-23, 770.5], [-20, 774], [-15, 782.5], [-10, 790.5], [-5, 795], [0, 805.5],
    [5, 816.5], [10, 820], [15, 826], [20, 836], [25, 866], [28, 885.5],
    [30, 901.5], [35, 934], [40, 978.5], [44, 1020]],
  [[-27, 793], [-25, 794.5], [-20, 805], [-15, 813.5], [-10, 820.5], [-5, 827.5],
    [0, 835], [5, 845], [10, 849.5], [12, 853], [15, 870], [20, 902], [25, 929.5],
    [28, 942], [30, 957.5], [35, 1000.5], [40, 1046]],
  [[-30, 819.5], [-25, 826], [-20, 834.5], [-15, 845], [-10, 848.5], [-5, 852],
    [0, 864], [4, 874], [5, 876.5], [10, 904], [15, 933], [20, 960.5], [25, 989],
    [28, 1008.5], [30, 1021.5], [35, 1061.5], [36, 1068.5]],
  [[-34, 844], [-30, 848], [-25, 851.5], [-20, 863.5], [-15, 872.5], [-10, 878],
    [-5, 888], [0, 913], [5, 938.5], [10, 963.5], [15, 990], [20, 1016.5],
    [25, 1047], [30, 1081], [32, 1097]],
];

const retractedScaleY = y => (1015 - y) / 55.55;
const retractedScaleWeightY = y => (1015.5 - y) / 55.55;
const retractedScaleWindY = y => (1016 - y) / 55.55;
const retractedWeightGuides = [
  [962, 992.5, 1017.5, 1043.5, 1068.5, 1088, 1103.5],
  [880, 913.5, 943.5, 972, 998, 1020.5, 1040],
  [797, 832, 867.5, 901, 929, 957.5, 977],
  [731, 766, 803.5, 837.5, 868, 899, 918],
  [655, 695.5, 734.5, 766.5, 800, 830.5, 852.5],
  [565, 612, 654, 692, 727, 762, 787],
  [486, 536, 581, 624.5, 663, 699, 726],
].map(row => [retractedScaleWeightY(row.at(-1)), masses.map((weight, index) =>
  [weight, retractedScaleWeightY(row[index])])]);

const retractedWindGuides = [
  [1103, 1096, 1110],
  [1027, 1030, 1018.5],
  [949, 963, 933],
  [873, 891, 846],
  [796, 824, 752],
  [714, 755, 664.5],
  [637, 686, 574],
  [559, 620, 481.5],
  [484, 557, 387],
].map(([reference, tail, head]) => [
  retractedScaleWindY(reference),
  [[-10, retractedScaleWindY(tail)], [0, retractedScaleWindY(reference)], [30, retractedScaleWindY(head)]],
]);

const secondSegmentRetracted = createTakeoffSegment({
  page: '5-59',
  pressureTraces: retractedPressureTraces,
  scaleY: retractedScaleY,
  weightGuides: retractedWeightGuides,
  windGuides: retractedWindGuides,
  referenceWeight: 14900,
  correctForAntiIce: value => value - 1,
  referenceSample: {
    oat: 28,
    altitude: 5003,
    ordinate: 920.5,
    oatBounds: [25, 30],
    altitudeBounds: [4000, 6000],
  },
});

const secondSegmentCharts = new Map([
  ['extended', secondSegmentExtended],
  ['retracted', secondSegmentRetracted],
]);

function secondSegmentChart(flaps) {
  const chart = secondSegmentCharts.get(flaps);
  if (!chart) throw new RangeError('Select a flap configuration.');
  return chart;
}

export function secondSegmentTemperatureRange(altitude, flaps = 'extended') {
  return secondSegmentChart(flaps).temperatureRange(altitude);
}

export function secondSegmentGradient({ flaps = 'extended', ...inputs }) {
  return secondSegmentChart(flaps).calculate(inputs);
}

export function mountSecondSegment(document, limits) {
  mountFlapTakeoffSegment(document, limits, {
    formId: 'second-segment',
    prefix: 'second',
    outputId: 'second-gradient',
    chartForFlaps: secondSegmentChart,
  });
}
