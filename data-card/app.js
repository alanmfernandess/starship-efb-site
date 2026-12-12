import { createAlerts } from './alerts.js';
import { cruiseComparisonView, qualifiedRcpView } from './cruise-comparison.js';
import { applyCruiseFactor } from './perf-model.js';
import { createPerformanceView, formatFactor } from './performance-view.js';
import { bindTerminalKeyboard } from './terminal-keyboard.js';
import { bindTerminalSelects, createTerminalOptions } from './terminal-options.js';
import { startTerminal } from './startup.js';
import { createLogbook } from './logbook.js';
import { createOeiReview } from './oei-review.js';
import { createTerminalRedraw } from './terminal-redraw.js';
import { createRunwayPlot } from './runway-plot.js';
import './mmel-view.js';
import { analyzeTakeoff, calculateTakeoffTorque } from './calculator.js';
import { maximumTakeoffOat } from './src/takeoff-torque.js';
import { nadpProfile, NADP_START_AAL_FT, NADP_TOP_AAL_FT } from './src/nadp.js';
import { OBSTACLE_CLEARANCE_FT } from './src/oei.js';
import { createUnitControls, readDecimal } from './units.js';
import { createLandingView } from './landing-view.js';
import { formatRunwayCrosswind, importTakeoffWind, runwayWindDirection } from './wind-fields.js';

const $ = id => document.getElementById(id);
const form = $('takeoff');
const alerts = createAlerts($('efb-alert'));
bindTerminalKeyboard($('terminal-keyboard'));
const units = createUnitControls(document.querySelector('main'));
const logbook = createLogbook($('logbook-view'), document.querySelector('#uplink-form').dataset, units, ()=>performance.resetAll());
const performance = createPerformanceView($('performance-view'), logbook.performance, renderCruise, units, logbook.performanceContext);
const numeric = id => units.read($(id));
function format(value, digits = 0, mode = 'round') {
  if (!Number.isFinite(value)) return '—';
  const scale = 10 ** digits;
  const scaled = value * scale;
  const rounded = mode === 'ceil' ? Math.ceil(scaled - 1e-9) : mode === 'floor' ? Math.floor(scaled + 1e-9)
    : Math.sign(scaled) * Math.round(Math.abs(scaled));
  return ((rounded || 0) / scale).toFixed(digits);
}
const oeiReview = createOeiReview(form, units, format);
const landing = createLandingView(form, units, format, oeiReview.renderArrival);
const set = (id, value, digits = 0, mode) => { $(id).textContent = format(value, digits, mode); };
const setDimensional = (id, value, kind, rounding) => set(id, units.display(value, kind), 0, rounding);
const lengthText = value => format(units.display(value, 'length'));
const nadpTicks = [
  [ $('nadp-tick-top'), NADP_TOP_AAL_FT ],
  [ $('nadp-tick-start'), NADP_START_AAL_FT ],
  [ $('nadp-tick-zero'), 0 ],
];
const nadpWindow = $('nadp-window');
for (const [tick, altitude] of nadpTicks) tick.style.bottom = `${100 * altitude / NADP_TOP_AAL_FT}%`;
nadpWindow.style.bottom = `${100 * NADP_START_AAL_FT / NADP_TOP_AAL_FT}%`;

function renderNadp() {
  const profile = nadpProfile(form.elements.nadp.value);
  const aalUnit = `${units.label('length')} AAL`;
  $('profile-mnop').textContent = profile ? `${profile.mnop.torquePercent}% · ${format(profile.mnop.propellerRpm)} RPM` : '—';
  $('profile-start').textContent = profile ? `${lengthText(profile.earliestNoiseProcedureAalFt)} ${aalUnit}` : '—';
  $('profile-altitude').textContent = '—';
  if (profile) {
    const { min, max } = profile.accelerationAalFt;
    const acceleration = min === max ? lengthText(min) : `${lengthText(min)}–${lengthText(max)}`;
    $('profile-altitude').textContent = `${acceleration} ${aalUnit}`;
  }
  for (const [tick, altitude] of nadpTicks) {
    tick.textContent = `${lengthText(altitude)} ${units.label('length')}`;
    tick.toggleAttribute('data-active', Boolean(profile && altitude));
  }
  nadpWindow.hidden = !profile || profile.accelerationAalFt.min === profile.accelerationAalFt.max;
}

const clear = () => ['v1','vr','v2','v35','tofl','margin','headwind','crosswind','climb-limit','tire-limit','two-rate','two-gradient'].forEach(id => $(id).textContent = '—');
const importedValue = (id, value) => units.write($(id), value);
let importedFlight = false;
let runwayCourses = null;
const runwayPlot = createRunwayPlot(document.querySelector('.app'));
let cruisePlan = null;
let departureReference = null;
const takeoffFieldLabels = {
  oat: 'OAT', altitude: 'PRESS ALT', weight: 'T/O WEIGHT', gradient: 'RWY SLOPE',
  'wind-speed': 'WIND', 'wind-direction': 'WIND FROM', 'runway-heading': 'RWY HEADING',
};

function plannedLevel(altitudeFt) {
  if (altitudeFt % 100 === 0) return `FL${String(altitudeFt / 100).padStart(3, '0')}`;
  return `${lengthText(altitudeFt)} ${units.label('length')}`;
}

function flightDuration(seconds) {
  if (!Number.isSafeInteger(seconds) || seconds <= 0) return '—';
  const minutes = Math.round(seconds / 60);
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

function renderCruiseComparison(basePlan, antiIce, hasRoute) {
  const objective = form.elements.cruiseObjective.value;
  const qualified = qualifiedRcpView({basePlan,payload:cruisePlan?.research,antiIce,objective,hasRoute,
    tail:cruisePlan?.tail,flightId:cruisePlan?.flightId,context:logbook.performanceContext(),
    capability:typeof performance.setPlannedMode==='function'?performance.rcpCapability?.():null});
  const comparison = qualified.comparison ?? cruiseComparisonView({basePlan,research:cruisePlan?.research,antiIce,objective,hasRoute});
  const selected = form.elements.cruiseMode.value==='RCP';
  // Do not silently switch an already-selected RCP case to MNOP if the
  // current projection or F6 capability becomes unavailable.
  if(!hasRoute)form.elements.cruiseMode.value='MNOP';
  $('cruise-mode-rcp').disabled = !selected && !qualified.selectable;
  $('cruise-suggested-mode').textContent = qualified.selectable ? comparison.researchPreference ?? '—' : '—';
  $('cruise-release-status').textContent = !hasRoute ? 'IMPORT STARSHIP OFP' : qualified.selectable
    ? 'RCP QUALIFIED NOMINAL · '+qualified.plan.releaseVersion : qualified.reason;
  const weight = (n, mode) => Number.isFinite(n) ? format(units.display(n, 'weight'), 0, mode) : '—';
  const signed = n => Number.isFinite(n) ? (units.display(n, 'weight') >= 1 ? '+' : '') + weight(n, 'floor') : '—';
  const preciseDuration = n => Number.isSafeInteger(n) && n > 0
    ? [Math.floor(n / 3600), Math.floor(n % 3600 / 60), n % 60].map(x => String(x).padStart(2, '0')).join(':') : '—';
  const statuses = { MEETS_INPUT_MINIMUM:'MET', BELOW_INPUT_MINIMUM:'BELOW', MINIMUM_UNKNOWN:'UNKNOWN', FUEL_SHORTFALL:'SHORTFALL' };
  for (const r of comparison.modes) {
    const prefix = 'compare-' + r.regime.toLowerCase() + '-';
    const evaluated = r.status === 'RESEARCH_ESTIMATE';
    $(prefix+'burn').textContent = evaluated ? weight(r.levelBurnLb, 'ceil') : '—';
    $(prefix+'arrival').textContent = evaluated ? weight(r.arrivalFuelLb, 'floor') : '—';
    $(prefix+'time').textContent = evaluated ? preciseDuration(r.enrouteSeconds) : '—';
    $(prefix+'margin').textContent = evaluated ? signed(r.reserveMarginLb) : '—';
    $(prefix+'data').textContent = !hasRoute ? '—' : evaluated ? 'EVALUATED' : 'NO DATA';
    $(prefix+'minimum').textContent = evaluated ? statuses[r.eligibility] ?? '—' : '—';
  }
  $('compare-message').textContent = qualified.qualified ? comparison.message.replace(/RESEARCH/g,'NOMINAL') : comparison.message;
  const delta = comparison.delta;
  $('compare-delta').hidden = !delta;
  $('compare-delta').textContent = delta
    ? 'RCP − MNOP: ' + signed(delta.fuelLb) + ' ' + units.label('weight') + ' ARR FOB · ' + (delta.seconds > 0 ? '+' : '') + delta.seconds + ' SEC' : '';
  $('compare-research-note').hidden = qualified.qualified || !comparison.researchAvailable;
  return qualified;
}

function renderCruise() {
  const antiIce = form.elements.cruiseAntiIce.value;
  const hasRoute = !!cruisePlan;
  const basePlan = hasRoute ? cruisePlan.result?.[antiIce] : null;
  const factor = hasRoute ? performance.factor(cruisePlan.tail,'MNOP') : 0;
  const rcp = renderCruiseComparison(basePlan, antiIce, hasRoute);
  const isRcp = form.elements.cruiseMode.value==='RCP';
  const mode = isRcp?'RCP':'MNOP';
  // Planned mode is distinct from manually confirmed actual F6 regime.
  // No RCP card until F6 accepts the matching qualified reference.
  let plan = isRcp ? rcp.plan : applyCruiseFactor(basePlan,factor);
  if(isRcp&&performance.setPlannedMode({mode,flightId:cruisePlan.flightId,releaseVersion:plan?.releaseVersion,projection:plan})!==true){
    plan=null;rcp.reason=rcp.reason??'F6 RCP REFERENCE NOT ACCEPTED';
  }else if(!isRcp&&hasRoute&&typeof performance.setPlannedMode==='function'){
    performance.setPlannedMode({mode,flightId:cruisePlan.flightId});
  }
  $('cruise-active-mode').textContent=mode;
  $('cruise-torque-label').textContent='AVG '+mode+' TORQUE';
  $('cruise-block-label').textContent=mode+' BLOCK FUEL';
  $('cruise-factor').textContent = isRcp?'—':formatFactor(basePlan && Number.isFinite(basePlan.cruiseBurnLb) ? factor : 0);
  $('cruise-factor').title = isRcp?'Qualified nominal RCP · no cross-regime factor':'Cruise fuel flow correction · Black Square Starship';
  const plannedDuration = flightDuration(hasRoute ? cruisePlan.enrouteSeconds : null);
  const mnopDuration = flightDuration(plan?.enrouteSeconds);
  const hasMnopDuration = mnopDuration !== '—';
  $('cruise-time-label').textContent = !isRcp && !hasMnopDuration && plannedDuration !== '—' ? 'SIMBRIEF TIME' : 'EST. FLIGHT TIME';
  $('cruise-enroute').textContent = hasMnopDuration ? mnopDuration : isRcp?'—':plannedDuration;
  $('cruise-planned-time').textContent = plannedDuration;
  $('cruise-planned-time-row').hidden = !hasMnopDuration;
  $('cruise-block-fuel').textContent = format(units.display(plan?.suggestedBlockFuelLb, 'weight'), 0, 'ceil');
  const status = $('cruise-status');
  const margin = $('cruise-margin');
  const hasMinimum = Number.isFinite(plan?.minimumArrivalFuelLb);
  $('cruise-margin-label').textContent = hasMinimum ? 'VS OFP MIN' : 'VS PLAN';
  const levelRows = $('cruise-levels');
  levelRows.replaceChildren();
  const hasLevelDetails = (plan?.levels.length ?? 0) > 1;
  $('cruise-detail').hidden = !hasMnopDuration && !hasLevelDetails;
  $('cruise-level-table').hidden = !hasLevelDetails;
  $('cruise-detail-label').textContent = hasLevelDetails ? 'DETAILS BY LEVEL' : 'FLIGHT TIME DETAILS';
  $('cruise-assumption').hidden = !plan;
  $('cruise-assumption').textContent = isRcp?'RCP NOMINAL · NO FACTOR · NO ICE ACCUM. · F3 REMAINS MNOP':plan !== basePlan
    ? 'PERF FACTOR · FUEL ONLY · BASE MNOP TRAJECTORY · NO ICE ACCUM.'
    : 'ESTIMATE · NO ICE ACCUM.';
  $('cruise-time-warning').dataset.alertCode=mode+' TIME UNAVAILABLE';
  $('cruise-fuel-warning').dataset.alertCode=mode+' BLOCK FUEL UNAVAILABLE';
  $('cruise-time-warning').textContent = plan && !hasMnopDuration ? mode+' TIME UNAVAILABLE' : '';
  $('cruise-fuel-warning').textContent = plan && !Number.isFinite(plan.suggestedBlockFuelLb) ? mode+' BLOCK FUEL UNAVAILABLE' : '';
  if (!plan) {
    status.textContent = isRcp ? 'RCP NOT EVALUATED · '+(rcp.reason??'F6 RCP NOT READY') : hasRoute ? 'MNOP PROJECTION UNAVAILABLE' : 'IMPORT STARSHIP OFP';
    status.dataset.state = '';
    margin.dataset.state = '';
    for (const id of ['cruise-torque', 'cruise-flow', 'cruise-arrival', 'cruise-margin',
      'cruise-level', 'cruise-tas', 'cruise-gs', 'cruise-isa']) $(id).textContent = '—';
    $('cruise-rpm').textContent = '';
    $('cruise-detail').open = false;
    return;
  }
  const weight = value => units.display(value, 'weight');
  const torque = x => Number.isFinite(x) ? format(x, 1) + '%' : '—';
  const flow = x => format(weight(x), 0, 'ceil');
  const isa = x => (x >= 0.5 ? '+' : '') + format(x);
  const belowPlan = plan.vsPlanLb < 0;
  status.textContent = plan.arrivalFuelLb < 0 ? 'FUEL SHORTFALL' : belowPlan ? hasMinimum ? 'BELOW OFP MIN' : 'BELOW PLAN' : 'ON PLAN';
  status.dataset.state = belowPlan ? 'bad' : 'ok';
  margin.dataset.state = belowPlan ? 'bad' : 'ok';
  const { levels, average } = plan;
  $('cruise-torque').textContent = torque(average?.torque);
  $('cruise-rpm').textContent = `${format(plan.propellerRpm)} RPM`;
  $('cruise-flow').textContent = flow(average?.fuelFlow);
  $('cruise-level').textContent = plannedLevel(plan.primaryLevelFt ?? levels[0].altitudeFt);
  $('cruise-tas').textContent = format(average?.tas);
  $('cruise-gs').textContent = format(average?.gs);
  $('cruise-isa').textContent = isa(average?.isa);
  $('cruise-arrival').textContent = plan.arrivalFuelLb >= 0 ? format(weight(plan.arrivalFuelLb), 0, 'floor') : '—';
  const shownMargin = format(weight(plan.vsPlanLb), 0, 'floor');
  margin.textContent = weight(plan.vsPlanLb) >= 1 ? `+${shownMargin}` : shownMargin;
  for (const level of levels) {
    const row = levelRows.insertRow();
    row.insertCell().textContent = plannedLevel(level.altitudeFt);
    row.insertCell().textContent = torque(level.average?.torque);
    row.insertCell().textContent = `${flow(level.average?.fuelFlow)} ${units.label('weight')}/h`;
    row.insertCell().textContent = `${format(level.average?.tas)} kt`;
    row.insertCell().textContent = `${format(level.average?.gs)} kt`;
    row.insertCell().textContent = `${isa(level.average?.isa)} °C`;
  }
}

function clearObstacle() {
  units.write($('obstacle-height'));
  units.write($('obstacle-distance'));
}

function clearDepartureRunway() {
  departureReference = null;
  for (const id of ['runway-heading', 'tora', 'gradient']) units.write($(id));
}

function renderOfpRoute(data) {
  $('mmel-registration').textContent=data?.registration ?? '—';
  $('origin').textContent = data?.originIata ?? '—';
  $('destination').textContent = data?.destinationIata ?? '—';
  const alternates = $('ofp-alternates');
  const entries = Array.isArray(data?.alternates) ? data.alternates : [];
  alternates.textContent = entries.map(airport => airport.role + ' ' + (airport.iata ?? airport.icao)).join(' · ');
  alternates.hidden = !entries.length;
}

function clearImportedFlight() {
  $('footer-aircraft').textContent = '—';
  logbook.setFlight(null);
  performance.setFlight(null);
  runwayCourses = null;
  for (const id of ['runway', 'weight', 'oat', 'altitude', 'wind-direction', 'wind-speed', 'ceiling-oat']) units.write($(id));
  clearDepartureRunway();
  clearObstacle();
  $('origin-metar').textContent = '—';
  $('destination-metar').textContent = '—';
  importedFlight = false;
  cruisePlan = null;
  renderOfpRoute();
  landing.clear();
  refresh();
}

const obstacleLabels = {
  waiting: 'NOT ASSESSED', outside: 'OUT OF CHART', meets: 'MEETS', fails: 'DOES NOT MEET',
};
const segmentLabels = { first: '1ST SEG.', second: '2ND SEG.', third: 'BEFORE FINAL CLIMB', final: 'FINAL SEG.' };
const SERVICE_CEILING_CLIMB_FPM = 50;

function renderOei({ state, obstacle, ceiling }) {
  const status = { partial: 'PARTIAL', outside: 'UNAVAILABLE' }[state];
  $('oei-status').hidden = !status;
  $('oei-status').textContent = status ?? '';
  $('oei-status').dataset.state = 'partial';
  const obstacleStarted = $('obstacle-height').value !== '' || $('obstacle-distance').value !== '';
  $('obstacle-status').textContent = obstacle.state === 'waiting' && obstacleStarted
    ? 'MISSING DATA' : obstacleLabels[obstacle.state];
  const severity = { meets: 'ok', fails: 'bad', outside: 'partial' }[obstacle.state] ?? '';
  $('obstacle-status').dataset.state = severity;
  $('obstacle-comparison').hidden = !obstacle.segment;
  $('obstacle-gradients').hidden = !Number.isFinite(obstacle.required) || !Number.isFinite(obstacle.available);
  $('obstacle-segment').textContent = segmentLabels[obstacle.segment] ?? '—';
  $('obstacle-required').textContent = Number.isFinite(obstacle.required) ? `${format(obstacle.required, 0, 'ceil')}%` : '—';
  $('obstacle-available').textContent = Number.isFinite(obstacle.available) ? `${format(obstacle.available, 0, 'floor')}%` : '—';
  const hasMargin = Number.isFinite(obstacle.margin);
  const distanceMargin = obstacle.unit === 'ft';
  const lengthUnit = units.label('length');
  const marginValue = distanceMargin ? units.display(obstacle.margin, 'length') : obstacle.margin;
  $('obstacle-margin-group').hidden = !hasMargin;
  $('obstacle-margin').dataset.state = severity;
  $('obstacle-margin').textContent = hasMargin
    ? `${marginValue >= 1 ? '+' : ''}${format(marginValue, 0, 'floor')} ${distanceMargin ? lengthUnit : 'pp'}` : '';
  const ceilingRoundedFt = Math.round(ceiling / 100) * 100;
  const shownCeiling = lengthUnit === 'ft' ? ceilingRoundedFt : Math.round(units.display(ceilingRoundedFt, 'length') / 10) * 10;
  $('oei-ceiling').textContent = Number.isFinite(ceiling) ? `≈${format(shownCeiling)} ${lengthUnit}`
    : Number.isFinite(numeric('ceiling-oat')) && Number.isFinite(numeric('weight')) ? 'OUT OF CHART' : '—';
  $('obstacle-clearance').textContent = `${lengthText(OBSTACLE_CLEARANCE_FT)} ${lengthUnit}`;
  $('ceiling-climb-rate').textContent = `${lengthText(SERVICE_CEILING_CLIMB_FPM)} ${lengthUnit}/min`;
}

function refresh() {
  queueMicrotask(() => runwayPlot.render(runwayCourses));
  $('takeoff-card-runway').textContent = $('runway').value.trim().toUpperCase() || '—';
  $('landing-card-runway').textContent = $('ldg-runway').value.trim().toUpperCase() || '—';
  renderCruise();
  landing.render(form.elements.cruiseAntiIce.value);
  const torque = calculateTakeoffTorque({
    oat: numeric('oat'), altitude: numeric('altitude'), antiIce: form.elements.antiIce.value,
  });
  set('torque', torque?.torquePercent, 1);
  const takeoffInputs = {
    oat: numeric('oat'), altitude: numeric('altitude'), weight: numeric('weight'),
    windSpeed: numeric('wind-speed'), windDirection: runwayWindDirection($('wind-direction')), runwayHeading: numeric('runway-heading'),
    tora: numeric('tora'), runwayGradient: numeric('gradient'),
    flaps: form.elements.flaps.value, antiIce: form.elements.antiIce.value, antiSkid: form.elements.antiSkid.value,
    nadp: form.elements.nadp.value,
    obstacleHeight: numeric('obstacle-height'), obstacleDistance: numeric('obstacle-distance'),
    ceilingOat: numeric('ceiling-oat'),
  };
  const result = analyzeTakeoff(takeoffInputs);
  renderOei(result.oei);
  oeiReview.renderDeparture(result, takeoffInputs);
  renderNadp();
  const margin = $('margin');
  margin.dataset.state = !result.valid || !Number.isFinite(result.runway.margin) ? ''
    : result.runway.margin < 0 ? 'bad' : 'ok';
  const status = $('status');
  $('takeoff-along-label').textContent = Number.isFinite(result.wind?.crosswindLimitKt) ? 'TAILWIND CASE' : 'ALONG RWY';
  delete status.dataset.takeoffIssues;
  delete status.dataset.v1Issue;
  delete status.dataset.v1Source;
  if (!result.valid) {
    clear();
    for (const [id, value] of Object.entries(result.speeds ?? {})) set(id, value);
    const fields = result.fields?.map(id => takeoffFieldLabels[id]).join(' / ');
    status.textContent = fields ? `${result.reason} · ${fields}` : result.reason;
    status.dataset.state = 'partial';
    return;
  }
  const needsTora = result.dispatch === 'INCOMPLETE' && result.runway.tofl !== null && !(result.runway.tora > 0);
  const altitudeNote = takeoffInputs.altitude < 0 ? ' · SL CHART' : '';
  const unavailable = [['V1', result.speeds.v1], ['TOFL', result.runway.tofl],
    ['CLIMB LIMIT', result.limits.climb], ['TIRE LIMIT', result.limits.tire], ['TORQUE', result.power.torque]]
    .filter(([, value]) => !Number.isFinite(value)).map(([label]) => label);
  if (result.oei.state !== 'available') unavailable.push('OEI');
  if (result.oei.obstacle.state === 'outside') unavailable.push('OBSTACLE');
  const failures = [];
  if (result.runway.margin < 0) failures.push('TOFL exceeds TORA');
  if (Number.isFinite(result.limits.limitingWeight) && takeoffInputs.weight > result.limits.limitingWeight)
    failures.push('takeoff weight exceeds the limiting weight');
  if (result.oei.obstacle.state === 'fails') failures.push('OEI obstacle clearance is insufficient');
  const notes = [];
  if (needsTora) notes.push('ENTER · TORA');
  if (unavailable.length) notes.push('UNAVAILABLE · ' + unavailable.join(' / '));
  notes.unshift(result.dispatch === 'PARTIAL' ? 'CHECKS MET' : result.dispatch);
  if (result.v1Issue) {
    status.dataset.v1Issue = result.v1Issue;
    status.dataset.v1Source = takeoffInputs.flaps === 'extended' ? '5-35' : '5-57';
  }
  const torqueMaxOat = unavailable.includes('TORQUE') ? maximumTakeoffOat(takeoffInputs.altitude, takeoffInputs.antiIce) : null;
  const torqueOatOutside = torqueMaxOat !== null && takeoffInputs.oat > torqueMaxOat;
  const torqueChart = takeoffInputs.antiIce === 'on' ? '5-18' : '5-17';
  const otherUnavailable = unavailable.filter(label =>
    !(label === 'V1' && result.v1Issue) && !(label === 'TORQUE' && torqueOatOutside));
  if (failures.length || otherUnavailable.length || needsTora || torqueOatOutside) {
    status.dataset.takeoffIssues = [
      failures.length ? failures.join('; ') + '.' : '',
      otherUnavailable.length ? 'No usable result for ' + otherUnavailable.join(', ') + '.' : '',
      needsTora ? 'TORA is needed for the runway margin.' : '',
      torqueOatOutside ? 'OAT ' + format(takeoffInputs.oat) + ' °C exceeds the static torque chart maximum of '
        + format(torqueMaxOat) + ' °C (AFM ' + torqueChart + ').' : '',
    ].filter(Boolean).join(' ');
  }
  status.textContent = notes.join(' · ') + altitudeNote;
  status.dataset.state = result.dispatch === 'DOES NOT MEET' ? 'bad' : 'partial';
  set('v1', result.speeds.v1);
  set('vr', result.speeds.vr); set('v2', result.speeds.v2); set('v35', result.speeds.v35);
  setDimensional('tofl', result.runway.tofl, 'length', 'ceil');
  const runwayMargin = units.display(result.runway.margin, 'length');
  margin.textContent = (runwayMargin >= 1 ? '+' : '') + format(runwayMargin, 0, 'floor');
  set('torque', result.power.torque, 1);
  set('headwind', result.wind.headwind);
  $('crosswind').textContent = formatRunwayCrosswind(result.wind.crosswind, result.wind.crosswindLimitKt, format);
  setDimensional('climb-limit', result.limits.climb, 'weight', 'floor');
  setDimensional('tire-limit', result.limits.tire, 'weight', 'floor');
  setDimensional('two-rate', result.segments.twoRate, 'length', 'floor');
  set('two-gradient', result.segments.twoGradient);
}

function uplinkValid(valid) {
  $('led').classList.toggle('valid', valid);
  $('led').setAttribute('aria-label', valid ? 'Valid data imported' : 'No valid data');
}

const uplinkForm = $('uplink-form');
const pilotIdField = $('pilot-id');
const uplinkStatus = $('uplink-status');
const pilotIdKey = 'starship.efb.simbrief-pilot-id';
const pilotIdPattern = /^\d{1,12}$/;
try {
  const savedPilotId = localStorage.getItem(pilotIdKey);
  if (savedPilotId && pilotIdPattern.test(savedPilotId)) pilotIdField.value = savedPilotId;
} catch { /* Uplink still works if browser storage is unavailable. */ }

pilotIdField.addEventListener('input', () => {
  const pilotId = pilotIdField.value;
  try {
    if (pilotId === '') localStorage.removeItem(pilotIdKey);
    else if (pilotIdPattern.test(pilotId)) localStorage.setItem(pilotIdKey, pilotId);
  } catch { /* Keep the current input if browser storage is unavailable. */ }
  uplinkValid(false);
  uplinkStatus.textContent = '';
  if (importedFlight) clearImportedFlight();
});

uplinkForm.addEventListener('submit', async event => {
  event.preventDefault();
  const button = $('uplink');
  if (button.disabled) return;
  button.disabled = true;
  pilotIdField.readOnly = true;
  uplinkValid(false);
  uplinkStatus.textContent = '';
  cruisePlan = null;
  form.elements.cruiseMode.value='MNOP';
  renderCruise();
  try {
    const { endpoint, apiKey } = uplinkForm.dataset;
    const headers = { 'Content-Type': 'application/json' };
    if (apiKey) {
      headers.apikey = apiKey;
      headers.Authorization = `Bearer ${apiKey}`;
    }
    const input = pilotIdField.value ? { pilotId: pilotIdField.value } : {};
    const response = await fetch(endpoint, {
      method: 'POST', headers, body: JSON.stringify(input),
    });
    const payload = await response.json();
    if (payload.code === 'STARSHIP_REQUIRED') {
      uplinkStatus.textContent = 'STARSHIP PROFILE REQUIRED';
      if (importedFlight) clearImportedFlight();
      alerts.show(uplinkStatus);
      return;
    }
    if (!response.ok || !payload.ok) throw new Error('uplink');
    const data = payload.data;
    $('footer-aircraft').textContent = data.registration ?? '—';
    logbook.setFlight(data);
    importedValue('weight', data.weightLb);
    $('runway').value = data.runway || '';
    const departure = data.departureRunway;
    runwayCourses = {
      takeoff: { ...departure?.magneticCourses, airport: data.origin, active: departure?.magneticCourses?.runway },
      landing: { ...data.landing?.magneticCourses, airport: data.destination, active: data.landing?.magneticCourses?.runway },
    };
    importedValue('runway-heading', departure?.headingTrue);
    importedValue('tora', departure?.toraFt);
    importedValue('gradient', departure?.slopePct);
    departureReference = departure && Object.values(departure).some(Number.isFinite)
      ? { runway: data.runway } : null;
    clearObstacle();
    $('ceiling-oat').value = '';
    $('origin-metar').textContent = data.originMetar || '—';
    $('destination-metar').textContent = data.destinationMetar || '—';
    const weather = data.departureWeather;
    importedValue('oat', weather?.oatC);
    importedValue('altitude', weather?.pressureAltitudeFt);
    const windSpeed = importTakeoffWind($('wind-direction'), weather, data.originMetar, data.origin);
    importedValue('wind-speed', windSpeed);
    cruisePlan = { tail:data.registration, flightId:[data.generatedAt,data.origin,data.destination,data.registration].join('/'), origin: data.origin, destination: data.destination, result: data.cruise, enrouteSeconds: data.enrouteSeconds, research: data.cruiseResearch ?? null };
    performance.setFlight(data);
    landing.load(data.landing, data.origin, data.destination, data.destinationMetar);
    renderOfpRoute(data);
    importedFlight = true;
    uplinkValid(true); refresh();
    if ($('status').dataset.v1Issue) alerts.show($('status'));
  } catch {
    uplinkValid(false);
    if (importedFlight) clearImportedFlight();
    uplinkStatus.textContent = 'UPLINK FAILED';
    alerts.show(uplinkStatus);
  }
  finally { button.disabled = false; pilotIdField.readOnly = false; }
});

form.addEventListener('input', event => {
  if (event.target.tagName === 'SELECT') return;
  units.forget(event.target);
  landing.inputChanged(event.target.id);
  const { id, value } = event.target;
  if (id === 'runway') {
    clearObstacle();
    if (departureReference && value.trim().toUpperCase() !== departureReference[id]) clearDepartureRunway();
  }
  refresh();
});
form.addEventListener('change', event => {
  const input = event.target;
  if (input.matches('[data-number]') && Number.isFinite(readDecimal(input.value))) {
    if (input.dataset.roundInput) units.write(input, units.read(input));
    else input.value = input.value.trim().replace(',', '.');
  }
  refresh();
});
form.addEventListener('submit', event => event.preventDefault());

const main = document.querySelector('main');
const flightStrip = main.querySelector('.flight-strip');
for (const kind of ['length','weight']) {
  const select = $(kind+'-unit');
  select.addEventListener('change',()=>{
    units.select(kind,select.value);
    performance.unitChanged();
    logbook.unitChanged();
    refresh();
  });
}

const terminalRedraw = createTerminalRedraw(main, $('module-redraw-status'));
const phaseControls = [...document.querySelectorAll('.phase-control')];
for (const control of phaseControls) {
  control.addEventListener('click', () => {
    if (control.getAttribute('aria-pressed') === 'true') return;
    const phase = control.dataset.phase;
    const cruise = phase === 'cruise';
    $('takeoff-view').hidden = phase !== 'takeoff';
    $('cruise-view').hidden = !cruise;
    $('landing-view').hidden = phase !== 'landing';
    $('mmel-view').hidden = phase !== 'mmel';
    $('logbook-view').hidden = phase !== 'logbook';
    $('performance-view').hidden = phase !== 'performance';
    flightStrip.hidden = phase === 'mmel' || phase === 'logbook';
    if (phase === 'performance') performance.open();
    if (phase === 'logbook') logbook.openReport();
    form.hidden = ['mmel','logbook','performance'].includes(phase);
    main.scrollTop = 0;
    for (const button of phaseControls) button.setAttribute('aria-pressed', String(button === control));
    runwayPlot.render(runwayCourses);
    oeiReview.showPhase(phase);
    terminalRedraw.redraw(phase);
  });
}
document.addEventListener('keydown', event => {
  if (event.defaultPrevented || !$('startup').hidden || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  const control = phaseControls.find(button => button.getAttribute('aria-keyshortcuts') === event.key);
  if (!control) return;
  event.preventDefault();
  control.click();
  control.focus();
});

const fullscreenButton = $('fullscreen');
const fullscreenMode = matchMedia('(display-mode: fullscreen)');
const standaloneMode = matchMedia('(display-mode: standalone)');
const canEnterFullscreen = navigator.maxTouchPoints > 0 && document.fullscreenEnabled;
let installPrompt;

function updateDisplayControls() {
  const installed = fullscreenMode.matches || standaloneMode.matches || navigator.standalone === true;
  document.documentElement.toggleAttribute('data-installed', installed);
  const showInstall = !installed && Boolean(installPrompt);
  fullscreenButton.textContent = showInstall ? 'INSTALL APP' : 'FULL SCREEN';
  fullscreenButton.hidden = !showInstall && (!canEnterFullscreen || fullscreenMode.matches || Boolean(document.fullscreenElement));
}

window.addEventListener('beforeinstallprompt', event => {
  if (!canEnterFullscreen) return;
  event.preventDefault();
  installPrompt = event;
  updateDisplayControls();
});
window.addEventListener('appinstalled', () => {
  installPrompt = undefined;
  updateDisplayControls();
});
fullscreenMode.addEventListener('change', updateDisplayControls);
standaloneMode.addEventListener('change', updateDisplayControls);
document.addEventListener('fullscreenchange', updateDisplayControls);
fullscreenButton.addEventListener('click', async () => {
  fullscreenButton.disabled = true;
  try {
    if (installPrompt) {
      const prompt = installPrompt;
      installPrompt = undefined;
      await prompt.prompt();
    } else await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
  } catch {
    // Browser or OS policy can decline either request.
  } finally {
    fullscreenButton.disabled = false;
    updateDisplayControls();
  }
});
updateDisplayControls();
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register(new URL('./service-worker.js', import.meta.url)).catch(() => {});
}

oeiReview.showPhase('takeoff');
refresh();

bindTerminalSelects(createTerminalOptions($('terminal-options')));
startTerminal(document);
