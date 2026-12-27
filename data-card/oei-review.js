import { estimatedApproachRate, estimatedTakeoffNetRate, finalBlueLineReference, gradientGainFtPerNm } from './oei-rates.js';

const stages = [
  { key: 'first', name: 'INITIAL CLIMB', config: 'GEAR DOWN / IN TRANSIT · V₂' },
  { key: 'second', name: 'GEAR-UP CLIMB', config: 'GEAR UP · TAKEOFF FLAPS · V₂' },
  { key: 'third', name: 'LEVEL ACCELERATION', config: '400 FT AGL · V₂ → VYSE' },
  { key: 'final', name: 'FINAL CLIMB', config: 'GEAR / FLAPS UP · VYSE · MAX CONT' },
];

const obstacleMarkers = {
  first: { x: 21, y: 118, label: 'INITIAL CLIMB' },
  second: { x: 46, y: 75, label: 'GEAR-UP CLIMB' },
  third: { x: 70, y: 67, label: 'BEFORE FINAL CLIMB' },
  final: { x: 94, y: 26, label: 'FINAL CLIMB' },
};

function renderScale(ticks, marker, value, unit, tickStep) {
  const plotted = Number.isFinite(value) ? value : 0;
  const bottom = Math.min(0, Math.floor(plotted / tickStep) * tickStep);
  const top = Math.max(4 * tickStep, Math.ceil(plotted / tickStep) * tickStep);
  const step = (top - bottom) / tickStep > 5 ? 2 * tickStep : tickStep;
  const position = point => 100 * (point - bottom) / (top - bottom) + '%';
  const labels = [bottom];
  for (let tick = Math.ceil(bottom / step) * step; tick < top; tick += step) {
    if (tick !== bottom) labels.push(tick);
  }
  if (top - labels.at(-1) < step / 2 && labels.at(-1) !== 0) labels.pop();
  labels.push(top);
  ticks.replaceChildren(...labels.map(tick => {
    const label = document.createElement('span');
    label.className = 'approach-tick';
    label.style.bottom = position(tick);
    label.textContent = `${tick} ${unit}`;
    return label;
  }));
  marker.hidden = !Number.isFinite(value);
  if (!marker.hidden) marker.style.bottom = position(value);
}

export function createOeiReview(form, units, format) {
  const $ = id => form.querySelector('#' + id);
  const put = (id, value) => { $(id).textContent = value; };
  const length = value => units.display(value, 'length');
  const lengthUnit = () => units.label('length');
  const scaleStep = () => lengthUnit() === 'm' ? 50 : 100;
  const rateText = value => format(length(value));
  const departure = $('oei-departure-review');
  const tabs = [...departure.querySelectorAll('.oei-review-nav button')];
  const steps = [...departure.querySelectorAll('[data-step]')];
  const legs = [...departure.querySelectorAll('[data-leg]')];
  let stageIndex = 0;
  let takeoffData;

  function showProfile(nadp) {
    $('f1-nadp-data').hidden = !nadp;
    $('oei-trajectory').hidden = nadp;
    $('f1-scale').hidden = nadp || tabs[0].getAttribute('aria-pressed') !== 'true';
    $('f1-profile').setAttribute('aria-pressed', String(nadp));
    $('f1-path').setAttribute('aria-pressed', String(!nadp));
  }
  $('f1-path').onclick = () => selectTab(tabs[0]);
  $('f1-profile').onclick = () => showProfile(true);
  for (const id of ['f1-oei','f1-nadp']) $(id).onclick = () => {
    showProfile(id === 'f1-nadp');
    if (id === 'f1-oei') selectTab(tabs[0]);
    const selected = $(id === 'f1-nadp' ? 'f1-profile' : 'f1-path');
    selected.focus({preventScroll:true});
    selected.closest('section').scrollIntoView({block:'start'});
  };

  function selectTab(tab) {
    for (const button of tabs) {
      const active = tab === button;
      button.setAttribute('aria-pressed', String(active));
      $(button.getAttribute('aria-controls')).hidden = !active;
    }
    showProfile(false);
  }
  for (const tab of tabs) tab.addEventListener('click', () => selectTab(tab));

  function renderStage() {
    const { result, inputs } = takeoffData;
    const stage = stages[stageIndex];
    const acceleration = stage.key === 'third';
    const final = stage.key === 'final';
    const value = result.oei.segments?.[stage.key];
    const gain = length(gradientGainFtPerNm(value));
    const speed = final ? finalBlueLineReference(inputs.altitude) : result.speeds?.v2;
    const rate = acceleration ? null : estimatedTakeoffNetRate({
      gradient: value, speed, altitudeFt: inputs.altitude, oatC: inputs.oat,
      windSpeed: inputs.windSpeed, windDirection: inputs.windDirection, runwayHeading: inputs.runwayHeading, final,
    });
    put('trajectory-step-title', stage.name);
    put('trajectory-step-config', stage.config);
    put('takeoff-reference-label', acceleration ? 'SPEED REFERENCE' : final ? 'VYSE · BLUE LINE REF' : 'V₂ · AFM');
    put('takeoff-reference-speed', acceleration ? 'V₂ → VYSE' : format(speed));
    $('takeoff-reference-unit').hidden = acceleration || !Number.isFinite(speed);
    $('takeoff-vs-row').hidden = acceleration;
    put('takeoff-estimated-vs', rateText(rate));
    put('takeoff-vs-unit', lengthUnit() + '/min');
    put('trajectory-step-measure', acceleration ? 'ACCEL DISTANCE' : 'NET CLIMB GRAD');
    put('oei-segment-result', value == null && result.oei.segments ? 'OUT OF CHART'
      : format(value, 0, acceleration ? 'ceil' : 'round'));
    put('oei-segment-unit', Number.isFinite(value) ? (acceleration ? 'NM' : '%') : '');
    put('takeoff-net-gain', !acceleration && Number.isFinite(gain) ? `${format(gain)} ${lengthUnit()} / NM` : '');
    put('takeoff-ruler-title', acceleration ? 'ACCELERATION DISTANCE' : 'NET GAIN PER 1 NM HORIZONTAL');
    renderScale($('takeoff-ticks'), $('takeoff-available-line'), acceleration ? value : gain,
      acceleration ? 'NM' : lengthUnit(), acceleration ? 1 : scaleStep());
  }
  for (const [index, button] of steps.entries()) {
    button.addEventListener('click', () => {
      stageIndex = index;
      selectTab(tabs[0]);
      steps.forEach((step, i) => step.setAttribute('aria-pressed', String(i === index)));
      legs.forEach((leg, i) => leg.toggleAttribute('data-active', i === index));
      if (takeoffData) renderStage();
    });
  }
  legs[0].setAttribute('data-active', '');

  function renderDeparture(result, inputs) {
    takeoffData = { result, inputs };
    put('oei-flaps-label', '· T/O FLAPS ' + (inputs.flaps === 'extended' ? 'EXT' : 'RET'));
    renderStage();
    const point = obstacleMarkers[result.oei.obstacle.segment];
    const pin = $('trajectory-obstacle-pin');
    const label = $('trajectory-pin-label');
    label.hidden = !point;
    // SVG uses the hidden attribute through the shared stylesheet.
    pin.toggleAttribute('hidden', !point);
    if (!point) return;
    const stem = $('trajectory-obstacle-stem');
    const tip = $('trajectory-obstacle-tip');
    stem.setAttribute('x1', point.x + '%');
    stem.setAttribute('x2', point.x + '%');
    stem.setAttribute('y1', point.y);
    tip.setAttribute('cx', point.x + '%');
    tip.setAttribute('cy', point.y);
    pin.dataset.state = label.dataset.state = $('obstacle-status').dataset.state;
    label.textContent = 'OBSTACLE SEGMENT · ' + point.label;
  }

  function renderArrival({ vref, gradient, conditions, usingProfile, profileStatus }) {
    const gain = length(gradientGainFtPerNm(gradient));
    put('oei-chart-speed', Number.isFinite(gradient) ? format(vref) : '—');
    put('oei-estimated-vs', rateText(estimatedApproachRate({ gradient, vref, ...conditions })));
    put('oei-vs-unit', lengthUnit() + '/min');
    put('approach-gain', Number.isFinite(gain) ? `${format(gain)} ${lengthUnit()} / NM` : '—');
    renderScale($('approach-ticks'), $('approach-available-line'), gain, lengthUnit(), scaleStep());
    $('oei-gear-manual').hidden = usingProfile;
    $('oei-gear-profile').hidden = !usingProfile;
    put('auto-source-arrival', profileStatus);
    $('auto-source-arrival').toggleAttribute('data-estimated', usingProfile && Boolean(conditions));
    put('oei-profile-alt', conditions ? `${format(length(conditions.altitudeFt))} ${lengthUnit()}` : '—');
    put('oei-profile-oat', conditions ? `${format(conditions.oatC, 1)} °C` : '—');
  }

  function showPhase(phase) {
    departure.hidden = phase !== 'takeoff';
    $('oei-arrival-review').hidden = phase !== 'landing';
  }
  return { renderDeparture, renderArrival, showPhase };
}
