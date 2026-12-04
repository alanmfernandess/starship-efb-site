import { createTakeoffSegment, mountTakeoffSegment } from './takeoff-segment.js';

// AFM 5-41 scan, repeated on AFM 5-63. [OAT °C, ordinate], every 2,000 ft from sea level.
const pressureTraces = [
  [[-15, 651], [-10, 658.5], [-5, 667], [0, 674.5], [5, 682], [10, 691], [15, 698.5],
    [20, 704], [25, 712], [30, 724], [35, 746.5], [40, 787.5], [44, 822], [48, 862.5], [52, 914]],
  [[-19, 675], [-15, 680], [-10, 688], [-5, 697.5], [0, 702.5], [5, 711.5], [10, 720],
    [15, 726.5], [20, 733.5], [25, 743], [28, 759.5], [30, 774], [35, 811.5], [40, 857],
    [44, 896.5], [48, 940]],
  [[-23.5, 697], [-20, 700.5], [-15, 711], [-10, 718], [-5, 727], [0, 735.5], [5, 743],
    [10, 747], [15, 755], [20, 773.5], [25, 804.5], [28, 824], [30, 839], [35, 879.5],
    [40, 927], [44, 967]],
  [[-27, 722], [-25, 725], [-20, 732], [-15, 741], [-10, 749], [-5, 757], [0, 762],
    [5, 771], [10, 781], [15, 805.5], [20, 837.5], [25, 871.5], [28, 892],
    [30, 906], [35, 946], [40, 994]],
  [[-30.5, 745], [-25, 756.5], [-20, 762], [-15, 771], [-10, 778.5], [-5, 784], [0, 789.5],
    [5, 817], [10, 844], [15, 873], [20, 904], [25, 935.5], [30, 969.5], [35, 1010.5], [36, 1021]],
  [[-34.5, 769.5], [-30, 776], [-25, 786], [-20, 791.5], [-15, 800], [-10, 809.5],
    [-5, 830], [0, 853], [5, 880], [10, 907], [15, 934], [20, 964], [25, 997],
    [30, 1036], [32, 1053]],
];

const scaleY = y => (943 - y) / 61.6;
const weights = [12000, 12500, 13000, 13500, 14000, 14500, 14900];
// The final ordinate in each row is the 14,900 lb reference point.
const weightGuides = [
  [927.5, 950, 974, 995.5, 1016, 1037, 1053],
  [834, 861, 883, 909.5, 933.5, 957, 974],
  [737.5, 767, 795.5, 821.5, 849.5, 875, 893.5],
  [616, 653, 691, 722.5, 756.5, 787.5, 806.5],
  [529, 567.5, 604.5, 638, 669, 699.5, 726],
  [429.5, 472, 512, 551, 587, 620.5, 646],
].map(row => [scaleY(row.at(-1)), weights.map((weight, index) => [weight, scaleY(row[index])])]);

// [Zero wind, 10 kt tailwind, 10 kt headwind, 30 kt headwind] scan ordinates.
const windGuides = [
  [1053, 1047, 1055, 1060],
  [961, 962, 959.5, 956.5],
  [878, 885, 870, 860.5],
  [790, 807, 780.5, 761],
  [698, 725, 684.5, 659],
  [611, 638, 595, 561],
  [519, 565, 497, 452],
  [434, 496, 406, 356],
].map(([reference, tail, head10, head30]) => [
  scaleY(reference),
  [[-10, scaleY(tail)], [0, scaleY(reference)], [10, scaleY(head10)], [30, scaleY(head30)]],
]);

export const {
  temperatureRange: finalSegmentTemperatureRange,
  calculate: finalSegmentGradient,
} = createTakeoffSegment({
  page: '5-41',
  pressureTraces,
  scaleY,
  weightGuides,
  windGuides,
  referenceWeight: 14900,
  correctForAntiIce: gradient => gradient - 1.1,
  // The manual draws the input projection as an interior point in the ambient panel.
  referenceSample: { oat: 28, altitude: 5003, ordinate: 860, oatBounds: [25, 30], altitudeBounds: [4000, 6000] },
});

export function mountFinalSegment(document, limits) {
  mountTakeoffSegment(document, limits, {
    formId: 'final-segment',
    prefix: 'final',
    outputId: 'final-gradient',
    temperatureRange: finalSegmentTemperatureRange,
    calculate: finalSegmentGradient,
  });
}
