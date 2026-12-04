const maximumSpeed = 60;
const maximumTailwind = 20;
const tolerance = 1e-9;

function inRange(value, maximum) {
  return Number.isFinite(value) && value >= 0 && value <= maximum;
}

function relativeAngle(windFrom, flightPath) {
  return ((windFrom - flightPath + 540) % 360 - 180) * Math.PI / 180;
}

export function windComponents(speed, windFrom, flightPath) {
  if (!inRange(speed, maximumSpeed)) throw new RangeError('Wind speed is outside the chart range.');
  if (!inRange(windFrom, 360) || !inRange(flightPath, 360)) {
    throw new RangeError('Directions must be between 0° and 360°.');
  }

  const angle = relativeAngle(windFrom, flightPath);
  const along = speed * Math.cos(angle);
  const across = speed * Math.sin(angle);
  if (along < -maximumTailwind - tolerance) {
    throw new RangeError(`Tailwind exceeds the chart range (${maximumTailwind} kt).`);
  }

  return {
    along: Math.abs(along) < tolerance ? 0 : along,
    across: Math.abs(across) < tolerance ? 0 : across,
  };
}

export function mountWind(document, limits) {
  const form = document.querySelector('#wind');
  const [speedField, fromField, pathField] = ['wind-speed', 'wind-from', 'wind-path'].map((id) => ({
    input: document.querySelector(`#${id}`),
    help: document.querySelector(`#${id}-help`),
  }));
  const along = document.querySelector('#wind-along');
  const alongLabel = document.querySelector('#wind-along-label');
  const across = document.querySelector('#wind-across');
  const acrossSide = document.querySelector('#wind-across-side');
  const status = document.querySelector('#wind-status');

  function update() {
    const directionLimits = { min: 0, max: 360, suffix: '°' };
    const from = limits.read(fromField.input, fromField.help, directionLimits);
    const path = limits.read(pathField.input, pathField.help, directionLimits);
    const cosine = Math.cos(relativeAngle(from, path));
    const speedMax = cosine < 0 ? Math.min(maximumSpeed, maximumTailwind / -cosine) : maximumSpeed;
    const speed = limits.read(speedField.input, speedField.help, { min: 0, max: speedMax, suffix: ' kt' });
    const enteredSpeed = speedField.input.valueAsNumber;
    const overTailwind = inRange(enteredSpeed, maximumSpeed) && enteredSpeed > speedMax;
    status.textContent = overTailwind ? `Tailwind exceeds the chart range (${maximumTailwind} kt).` : '';
    const components = [speed, from, path].every(Number.isFinite) ? windComponents(speed, from, path) : null;

    along.value = components ? Math.abs(components.along).toFixed(1) : '—';
    across.value = components ? Math.abs(components.across).toFixed(1) : '—';
    alongLabel.textContent = !components || along.value === '0.0'
      ? 'Along path'
      : components.along < 0 ? 'Tailwind' : 'Headwind';
    acrossSide.textContent = !components || across.value === '0.0'
      ? ''
      : components.across < 0 ? 'From left' : 'From right';
  }

  form.addEventListener('input', update);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    update();
  });
  update();
}
