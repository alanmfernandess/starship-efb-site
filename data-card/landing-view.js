import { hasRunwayWindInputs } from './src/wind.js';
import { estimateGearUpConditions as estimateGearConditions } from './oei-rates.js';
import { analyzeLanding, MAX_LANDING_WEIGHT_LB } from './src/landing.js';
import { formatRunwayCrosswind, importWindDirection, runwayWindDirection } from './wind-fields.js';

// Nominal simulator reference, not an AFM gear-retraction height.
const DEFAULT_GEAR_UP_HEIGHT_FT = 400;

const stateText = { waiting: 'DATA REQUIRED', outside: 'OUT OF CHART', fails: 'DOES NOT MEET', meets: 'MEETS' };
const severity = { waiting: '', outside: 'partial', fails: 'bad', meets: 'ok' };
const landingIssues = { rwycc: 'SELECT RWYCC', nil: 'RWYCC 0 · NIL', 'anti-skid': 'LDF N/A · ANTI-SKID OFF' };
const plannedSurfaceLabels = { dry: 'DRY (PLAN)', wet: 'WET (PLAN)', contaminated: 'CONTAM. (PLAN)' };
const runwayFields = ['ldg-lda','ldg-heading','ldg-slope'];
const fields = [...runwayFields, 'ldg-runway','ldg-oat','ldg-alt','ldg-wind-dir','ldg-wind','ldg-weight',
  'ldg-ext-oat','ldg-ext-alt','ldg-ret-oat','ldg-ret-alt'];

export function createLandingView(form, units, format, renderOei = () => {}) {
  const $ = id => form.querySelector('#' + id);
  const read = id => units.read($(id));
  const set = (id, value) => units.write($(id), value);
  const surfaceInput = $('ldg-surface');
  const rwyccInput = $('ldg-rwycc');
  function syncRunwayOptions() {
    for (const field of [surfaceInput,rwyccInput]) field.dispatchEvent(new Event('terminal-option-sync'));
  }
  surfaceInput.addEventListener('change', () => { rwyccInput.value = ''; syncRunwayOptions(); });
  const plannedOption = new Option('', 'planned');
  let imported = null;
  let manualWeight = false;
  set('ldg-ret-height', DEFAULT_GEAR_UP_HEIGHT_FT);
  const extensionProfile = $('auto-extension');
  const extensionKey = 'starship.efb.gear-extension-height-ft';
  try {
    const saved = localStorage.getItem(extensionKey);
    const height = saved === null ? NaN : Number(saved);
    if (Number.isFinite(height) && height >= 0) set('ldg-ext-height', height);
  } catch { /* The field can still be used for this session. */ }
  $('ldg-ext-height').addEventListener('change', () => {
    const height = read('ldg-ext-height');
    try {
      if (Number.isFinite(height) && height >= 0) localStorage.setItem(extensionKey, String(height));
      else localStorage.removeItem(extensionKey);
    } catch { /* The field can still be used for this session. */ }
  });
  extensionProfile.addEventListener('click', () => {
    const active = extensionProfile.getAttribute('aria-pressed') !== 'true';
    extensionProfile.setAttribute('aria-pressed', String(active));
    extensionProfile.textContent = 'USE GEAR EXTENSION PROFILE · ' + (active ? 'YES' : 'NO');
    extensionProfile.dispatchEvent(new Event('change', { bubbles: true }));
  });


  function resetSurface() {
    plannedOption.remove();
    surfaceInput.value = 'unknown';
    rwyccInput.value = '';
    syncRunwayOptions();
  }

  function resetRunway() {
    for (const id of runwayFields) set(id);
    resetSurface();
  }

  const gearProfile = $('auto-arrival');
  const useGearProfile = () => gearProfile.getAttribute('aria-pressed')==='true';
  function setGearProfile(active) {
    gearProfile.setAttribute('aria-pressed',String(active));
    gearProfile.textContent='OEI CLIMB CONDITIONS · '+(active?'AUTO':'MANUAL');
  }
  gearProfile.addEventListener('click',()=>{
    setGearProfile(!useGearProfile());
    gearProfile.dispatchEvent(new Event('change',{bubbles:true}));
  });

  const iceControl = $('oei-normal-ice');
  function syncOeiIce() {
    const antiIceOn = form.elements.landingAntiIce.value === 'on';
    const selection = form.elements.oeiNormalIce;
    if (!antiIceOn) selection.value = 'no';
    iceControl.disabled = !antiIceOn;
    const active = antiIceOn && selection.value === 'yes';
    $('oei-ice-penalty').textContent = antiIceOn ? (active ? '−4.00 PP' : '−0.80 PP') : '0.00 PP';
    return active;
  }

  function clear() {
    imported = null;
    manualWeight = false;
    for (const id of fields) set(id);
    setGearProfile(true);
    set('ldg-ret-height', DEFAULT_GEAR_UP_HEIGHT_FT);
    resetSurface();
    form.elements.landingAntiIce.value = 'off';
    form.elements.oeiNormalIce.value = 'no';
    syncOeiIce();
    form.elements.landingAntiSkid.value = 'on';
  }

  function load(data, origin, destination, metar) {
    clear();
    if (!data) return;
    imported = { ...data, origin, destination };
    $('ldg-runway').value = data.runway ?? '';
    set('ldg-lda', data.ldaFt);
    set('ldg-heading', data.headingTrue);
    set('ldg-slope', data.slopePct);
    set('ldg-oat', data.weather?.oatC);
    set('ldg-alt', data.weather?.pressureAltitudeFt);
    importWindDirection($('ldg-wind-dir'), data.weather, metar, destination);
    set('ldg-wind', data.weather?.windSpeedKt);
    if (Object.hasOwn(plannedSurfaceLabels, data.plannedSurface)) {
      plannedOption.text = plannedSurfaceLabels[data.plannedSurface];
      surfaceInput.prepend(plannedOption);
      surfaceInput.value = 'planned';
      syncRunwayOptions();
    }
  }

  function inputChanged(id) {
    if (id === 'ldg-weight') manualWeight = true;
    if (id === 'ldg-runway') resetRunway();
  }

  function render(cruiseAntiIce) {
    let weightSource = manualWeight ? 'MANUAL' : '';
    if (imported && !manualWeight) {
      const forecast = imported.forecastWeightLb?.[cruiseAntiIce];
      const planned = imported.plannedWeightLb;
      weightSource = Number.isFinite(forecast) ? 'CRUISE EST.' : Number.isFinite(planned) ? 'PLAN EST.' : '';
      const weight = forecast ?? planned;
      if (read('ldg-weight') !== weight) set('ldg-weight', weight);
    }
    const weightLb = read('ldg-weight');
    const ldaFt = read('ldg-lda');
    const runway = $('ldg-runway').value.trim().toUpperCase();
    const usePlannedSurface = surfaceInput.value === 'planned';
    const surface = usePlannedSurface ? imported.plannedSurface : surfaceInput.value;
    const dryEstimate = usePlannedSurface && surface === 'dry';
    const nonDry = surface === 'wet' || surface === 'contaminated';
    $('ldg-rwycc-field').hidden = !nonDry;
    $('ldg-distance-label').textContent = nonDry ? 'LDG REQD · LDF' : 'LDG DIST · 50 FT';
    const usingProfile = useGearProfile();
    const height = read('ldg-ret-height');
    const conditions = usingProfile
      ? estimateGearConditions(read('ldg-alt'), read('ldg-oat'), height)
      : { altitudeFt: read('ldg-ret-alt'), oatC: read('ldg-ret-oat') };
    const profileStatus = !usingProfile
      ? Object.values(conditions).every(Number.isFinite) ? 'MANUAL CONDITIONS' : 'ENTER · GEAR-UP CONDITIONS'
      : !Number.isFinite(height) || height < 0 ? 'ENTER · HEIGHT AGL'
        : !conditions ? 'FIELD OAT / PRESS ALT REQUIRED' : 'ESTIMATED · GEAR-UP PROFILE';
    const automaticExtension = extensionProfile.getAttribute('aria-pressed') === 'true';
    const extensionHeight = read('ldg-ext-height');
    const extension = automaticExtension
      ? estimateGearConditions(read('ldg-alt'), read('ldg-oat'), extensionHeight)
      : { altitudeFt: read('ldg-ext-alt'), oatC: read('ldg-ext-oat') };
    $('gear-extension-profile').hidden = !automaticExtension;
    $('gear-extension-manual').hidden = automaticExtension;
    $('gear-extension-alt').textContent = format(units.display(extension?.altitudeFt, 'length'));
    $('gear-extension-oat').textContent = format(extension?.oatC);
    $('gear-extension-status').textContent = automaticExtension
      ? !Number.isFinite(extensionHeight) || extensionHeight < 0 ? 'ENTER · GEAR EXT HEIGHT AGL'
        : extension ? 'ESTIMATED · GEAR EXTENSION' : 'FIELD OAT / PRESS ALT REQUIRED'
      : [extension.altitudeFt, extension.oatC].every(Number.isFinite) ? 'MANUAL CONDITIONS' : 'ENTER · GEAR EXT';
    const oeiNormalIce = syncOeiIce();
    const inputs = {
      runway, weightLb, ldaFt, slopePct: read('ldg-slope'), runwayHeading: read('ldg-heading'),
      oatC: read('ldg-oat'), altitudeFt: read('ldg-alt'), windKt: read('ldg-wind'), windFrom: runwayWindDirection($('ldg-wind-dir')),
      antiIce: form.elements.landingAntiIce.value, antiSkid: form.elements.landingAntiSkid.value, surface, rwycc: rwyccInput.value,
      gearExtensionAltitudeFt: extension?.altitudeFt, gearExtensionOatC: extension?.oatC,
      gearRetractionAltitudeFt: conditions?.altitudeFt, gearRetractionOatC: conditions?.oatC, oeiNormalIce,
    };
    const result = analyzeLanding(inputs);
    const length = (value, rounding) => format(units.display(value, 'length'), 0, rounding);
    $('ldg-vref').textContent = format(result.vref);
    $('ldg-distance').textContent = length(result.distance, 'ceil');
    $('ldg-lda-result').textContent = length(ldaFt > 0 ? ldaFt : null, 'floor');
    $('ldg-margin').textContent = length(result.margin, 'floor');
    const distanceSeverity = result.distanceIssue === 'nil' ? 'bad'
      : (dryEstimate || nonDry) && result.distanceState === 'meets' ? 'estimate' : severity[result.distanceState];
    $('ldg-margin').dataset.state = distanceSeverity;
    $('ldg-weight-result').textContent = `${format(units.display(weightLb, 'weight'), 0, 'ceil')} / ${format(units.display(result.limit ?? MAX_LANDING_WEIGHT_LB, 'weight'), 0, 'floor')}`;
    $('ldg-weight-source').textContent = [Number.isFinite(weightLb) ? weightSource : '', result.limit === null ? 'STRUCTURAL CAP' : 'CLIMB LIMIT']
      .filter(Boolean).join(' · ');
    $('ldg-along-label').textContent = Number.isFinite(result.wind?.crosswindLimitKt) ? 'TAILWIND CASE' : 'ALONG RWY';
    $('ldg-along').textContent = format(result.wind?.along);
    $('ldg-crosswind').textContent = formatRunwayCrosswind(result.wind?.across, result.wind?.crosswindLimitKt, format);
    $('ldg-balked-rate').textContent = length(result.climb.balkedRate, 'floor');
    $('ldg-balked-gradient').textContent = format(result.climb.balkedGradient);
    $('ldg-oei-gradient').textContent = format(result.climb.oeiGradient);
    renderOei({ vref: result.vref, gradient: result.climb.oeiGradient, conditions, usingProfile,
      profileStatus: conditions && [conditions.altitudeFt, conditions.oatC].every(Number.isFinite)
        ? !Number.isFinite(weightLb) ? 'LANDING WEIGHT REQUIRED'
          : !Number.isFinite(result.climb.oeiGradient) ? 'OUT OF CHART' : profileStatus
        : profileStatus });
    const ldfStatus = nonDry && result.distanceState === 'meets' ? 'FAA LDF EST.'
      : nonDry && result.distanceState === 'fails' ? 'FAA LDF EST. · SHORT' : null;
    const dryStatus = dryEstimate && result.distanceState === 'meets' ? 'DRY PAVED EST.'
      : dryEstimate && result.distanceState === 'fails' ? 'DRY EST. · SHORT' : null;
    const missingRunway = result.distance !== null && result.margin === null;
    const invalidWind = hasRunwayWindInputs(inputs.windKt, inputs.windFrom, inputs.runwayHeading) && !result.wind;
    $('ldg-climb-warning').textContent =
      [inputs.gearExtensionAltitudeFt, inputs.gearExtensionOatC, weightLb].every(Number.isFinite)
      && !Number.isFinite(result.climb.balkedRate) ? 'LANDING CLIMB OUT OF CHART' : '';
    $('ldg-distance-status').textContent = landingIssues[result.distanceIssue] ?? ldfStatus ?? dryStatus
      ?? (!dryEstimate && imported && surface === 'unknown' ? 'CONFIRM SURFACE'
        : invalidWind ? 'WIND INPUT OUT OF RANGE'
          : missingRunway ? 'ENTER · RUNWAY / LDA' : stateText[result.distanceState]);
    $('ldg-distance-status').dataset.state = distanceSeverity;
    $('ldg-weight-status').textContent = Number.isFinite(weightLb) && result.weightState === 'waiting' ? 'ENTER · GEAR EXT' : stateText[result.weightState];
    $('ldg-weight-status').dataset.state = severity[result.weightState];
  }

  return { render, load, clear, inputChanged };
}
