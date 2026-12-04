// AFM 5-39. Coordinates are [distance from Reference Zero, total height], both in feet.
// The shared origin is 35 ft. Values were read from the scan's guide centers.
const extendedFirstSegmentFloor = [
  [0, 35], [50, 36.4], [100, 37.9], [150, 39.9], [200, 41.2], [225, 42.8],
  [250, 44], [275, 45.4], [300, 46.7], [325, 47.8], [350, 49.4],
  [375, 50.9], [400, 52.8], [425, 54.5], [450, 56.5], [475, 59],
  [500, 61.6], [508, 62.5],
];

const extendedSecondSegmentGuides = [
  [1, [[0, 35], [500, 40.15], [750, 42.5], [1000, 45.0]]],
  [2, [[0, 35], [500, 45.1], [750, 50.1], [1000, 55.0]]],
  [3, [[0, 35], [500, 50.1], [750, 57.65], [1000, 65.0]]],
  [4, [[0, 35], [200, 43.0], [400, 50.3], [500, 54.3], [750, 64.25], [1000, 74.0]]],
  [5, [[375, 50.65], [450, 54.6], [500, 56.4], [600, 61.9], [750, 69.55], [1000, 81.85]]],
  [6, [[425, 54.1], [500, 58.0], [600, 64.0], [750, 73.05], [1000, 88.0]]],
  [7, [[445, 58.1], [500, 61.75], [600, 68.5], [750, 78.78], [1000, 96.2]]],
  [8, [[445, 62.3], [500, 66.5], [600, 74.85], [750, 86.45], [919, 100]]],
  [9, [[389, 62.3], [500, 73.1], [600, 82.3], [750, 95.7], [797, 100]]],
  [10, [[332, 62.0], [500, 79.6], [600, 89.9], [706, 100]]],
];

// AFM 5-61. The shaded boundary rises to 70 ft where it meets the right edge.
const retractedFirstSegmentFloor = [
  [0, 35], [50, 36.4], [100, 37.8], [150, 39.5], [200, 41.2], [225, 42],
  [250, 43], [275, 43.8], [300, 44.7], [325, 45.5], [350, 46.1], [375, 47],
  [400, 47.8], [425, 48.5], [450, 49.2], [475, 49.8], [500, 50.4], [525, 51.1],
  [550, 52.1], [560, 54], [570, 56.1], [580, 57.75], [590, 59.27], [600, 60.54],
  [610, 62.63], [620, 64.54], [630, 66.82], [640, 68.53], [650, 70],
];

// Traces start and end at their visible edges. The upper curves meet the 100 ft grid.
const retractedSecondSegmentGuides = [
  [1, [[0, 35], [250, 37.55], [500, 39.85], [750, 42.3], [1000, 45.0]]],
  [2, [[0, 35], [250, 39.9], [500, 44.9], [750, 49.95], [1000, 54.85]]],
  [3, [[0, 35], [250, 42.45], [500, 49.9], [650, 54.33], [750, 57.5], [850, 60.23], [1000, 64.65]]],
  [4, [[543, 51.9], [600, 54.7], [650, 56.6], [750, 60.45], [850, 64.35], [1000, 70.3]]],
  [5, [[553, 52.6], [600, 55.35], [650, 58.0], [750, 62.9], [850, 68.0], [1000, 75.35]]],
  [6, [[566, 54.2], [600, 56.2], [650, 59.15], [750, 64.35], [850, 70.12], [1000, 78.4]]],
  [7, [[574, 55.2], [600, 56.95], [650, 60.15], [750, 67.25], [850, 74.24], [1000, 84.5]]],
  [8, [[611, 62.85], [650, 65.55], [750, 73.73], [850, 81.65], [1000, 93.5]]],
  [9, [[650, 70], [700, 74.45], [750, 78.61], [850, 87.42], [900, 91.86], [991, 100]]],
  [10, [[560, 70], [650, 79.37], [750, 89.39], [850, 99.34], [856, 100]]],
  [11, [[471, 70], [500, 73.73], [600, 84.25], [700, 94.84], [749, 100]]],
];

const closeInCharts = new Map([
  ['extended', {
    page: '5-39', firstSegmentFloor: extendedFirstSegmentFloor, maxFirstHeight: 62.5,
    maxFirstGradient: 8.3, secondSegmentGuides: extendedSecondSegmentGuides,
  }],
  ['retracted', {
    page: '5-61', firstSegmentFloor: retractedFirstSegmentFloor, maxFirstHeight: 70,
    maxFirstGradient: 7.5, secondSegmentGuides: retractedSecondSegmentGuides,
  }],
]);

const heightBounds = { min: 0, max: 100, dimension: 'length' };
const distanceBounds = { min: 0, max: 1000, dimension: 'length' };
const referenceHeight = 35;

function traceAt(points, value, axis = 0) {
  const otherAxis = 1 - axis;
  const index = points.findIndex(point => point[axis] >= value);
  if (index < 0) return null;
  const upper = points[index];
  if (upper[axis] === value) return upper[otherAxis];
  if (index === 0) return null;

  const lower = points[index - 1];
  const fraction = (value - lower[axis]) / (upper[axis] - lower[axis]);
  return lower[otherAxis] + fraction * (upper[otherAxis] - lower[otherAxis]);
}

function betweenSecondGuides(secondSegmentGuides, distance, height, axis) {
  const known = axis === 0 ? distance : height;
  const target = axis === 0 ? height : distance;
  let previous = null;
  for (const [gradient, trace] of secondSegmentGuides) {
    const guide = traceAt(trace, known, axis);
    if (guide === target) return gradient;
    const isBetween = previous && guide !== null && (axis === 0
      ? previous.guide < target && target < guide
      : guide < target && target < previous.guide);
    if (isBetween) {
      return previous.gradient + (target - previous.guide) / (guide - previous.guide);
    }
    previous = guide === null ? null : { gradient, guide };
  }
  return null;
}

export function closeInClimbRequirement({ distance, height, flaps = 'extended' }) {
  const chart = closeInCharts.get(flaps);
  if (!chart) throw new RangeError('Select a flap configuration.');
  const within = (value, { min, max }) => Number.isFinite(value) && value >= min && value <= max;
  if (!within(distance, distanceBounds) || !within(height, heightBounds)) {
    throw new RangeError(`Input is outside AFM ${chart.page}.`);
  }
  if (distance === 0) return null;

  const floor = traceAt(chart.firstSegmentFloor, distance);
  const ceiling = Math.min(chart.maxFirstHeight, referenceHeight + distance * chart.maxFirstGradient / 100);
  if (floor !== null && height >= floor && height <= ceiling) {
    // The labeled first-segment guides are rays from the 35 ft reference point.
    return { segment: 'first', gradient: 100 * (height - referenceHeight) / distance };
  }

  // A guide clipped at the top or right can sometimes be read on the other axis.
  const gradient = betweenSecondGuides(chart.secondSegmentGuides, distance, height, 0)
    ?? betweenSecondGuides(chart.secondSegmentGuides, distance, height, 1);
  return gradient === null ? null : { segment: 'second', gradient };
}

