// AFM calculations use feet and pounds. These conversion factors are exact.
const dimensions = {
  length: { native: 'ft', metric: 'm', factor: 0.3048 },
  weight: { native: 'lb', metric: 'kg', factor: 0.45359237 },
};

export function readDecimal(value) {
  const text = value.trim();
  if (!/^[+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)$/.test(text)) return NaN;
  return Number(text.replace(',', '.'));
}

export function createUnitControls(form) {
  const nativeValues = new WeakMap();
  const groups = Object.fromEntries(Object.entries(dimensions).map(([kind, definition]) => {
    const fields = [...form.querySelectorAll(`[data-input-unit="${kind}"]`)];
    return [kind, {
      ...definition,
      selected: definition.native,
      fields,
      bounds: fields.map(input => ({ min: input.dataset.min, max: input.dataset.max })),
      labels: form.querySelectorAll(`[data-unit-label="${kind}"]`),
    }];
  }));

  function read(input) {
    const entered = readDecimal(input.value);
    if (!Number.isFinite(entered)) return NaN;
    const group = groups[input.dataset.inputUnit];
    if (!group) return entered;
    const previous = nativeValues.get(input);
    if (previous?.shown === input.value) return previous.value;
    if (group.selected === group.native) return entered;
    const native = entered / group.factor;
    const nearestInteger = Math.round(native);
    return Math.abs(native - nearestInteger) < 1e-9 ? nearestInteger : native;
  }

  function display(value, kind) {
    if (!Number.isFinite(value)) return NaN;
    const group = groups[kind];
    return group.selected === group.native ? value : value * group.factor;
  }

  function decimal(value) {
    // Avoid floating point tails in HTML values and converted limits.
    return Number(value.toPrecision(15)).toString();
  }

  function write(input, value) {
    nativeValues.delete(input);
    if (!Number.isFinite(value)) {
      input.value = '';
      return;
    }
    const kind = input.dataset.inputUnit;
    if (!kind) {
      input.value = String(value);
      return;
    }
    const converted = display(value, kind);
    const integerRounding = input.dataset.roundInput;
    if (integerRounding) {
      const rounded = integerRounding === 'ceil' ? Math.ceil(converted - 1e-9)
        : integerRounding === 'floor' ? Math.floor(converted + 1e-9) : Math.round(converted);
      input.value = String(rounded);
    } else {
      const rounded = Number(converted.toFixed(2));
      const min = Number(input.dataset.min);
      const max = Number(input.dataset.max);
      const atLimit = converted <= min || rounded < min || converted >= max || rounded > max;
      input.value = atLimit ? decimal(converted) : String(rounded);
    }
    // Calculations and chart limits use the original value until the pilot edits the field.
    nativeValues.set(input, { shown: input.value, value });
  }

  function select(kind, unit) {
    const group = groups[kind];
    if (group.selected === unit) return;
    if (unit !== group.native && unit !== group.metric) throw new TypeError('Unknown unit.');
    const values = group.fields.map(read);
    group.selected = unit;
    group.fields.forEach((input, index) => {
      const { min, max } = group.bounds[index];
      if (min !== undefined) input.dataset.min = decimal(display(Number(min), kind));
      if (max !== undefined) input.dataset.max = decimal(display(Number(max), kind));
      write(input, values[index]);
    });
    for (const label of group.labels) label.textContent = unit + (label.dataset.unitSuffix ?? '');
  }

  return { read, write, select, display, label: kind => groups[kind].selected, forget: input => nativeValues.delete(input) };
}
