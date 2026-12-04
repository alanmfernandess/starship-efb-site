const axesWithLowerBoundRule = new Set(['temperature', 'altitude']);

export function resolveChartInput(value, { axis, minimum, maximum }) {
  if (![value, minimum, maximum].every(Number.isFinite) || minimum > maximum) {
    throw new TypeError('Expected a finite chart input and valid axis bounds.');
  }

  if (value > maximum || (value < minimum && !axesWithLowerBoundRule.has(axis))) {
    throw new RangeError('Input is outside the chart range.');
  }

  const appliedValue = Math.max(value, minimum);
  return { appliedValue, usedLowerBound: value < minimum };
}

// All five values are coordinates on the same plotted axis. The caller
// evaluates the same two chart guidelines at the reference and target lines.
export function projectBetweenGuides(referenceValue, reference, target) {
  const { lower: referenceLower, upper: referenceUpper } = reference;
  const { lower: targetLower, upper: targetUpper } = target;
  if (![referenceValue, referenceLower, referenceUpper, targetLower, targetUpper]
    .every(Number.isFinite)) {
    throw new TypeError('Expected finite chart coordinates.');
  }

  if (referenceLower >= referenceUpper || targetLower > targetUpper) {
    throw new RangeError('Invalid guideline bounds.');
  }

  if (referenceValue < referenceLower || referenceValue > referenceUpper) {
    throw new RangeError('Reference value is outside the guideline pair.');
  }

  const fraction = (referenceValue - referenceLower) / (referenceUpper - referenceLower);
  return targetLower + fraction * (targetUpper - targetLower);
}
