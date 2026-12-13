import { alertCatalog } from './alert-catalog.js';

const sources = [
  '#uplink-status', '#status', '#cruise-status', '#rcp-status', '#rcp-warning', '#oei-status', '#oei-segment-result', '#obstacle-status',
  '#ldg-distance-status', '#ldg-weight-status', '#auto-source-arrival', '#gear-extension-status',
  '#oei-ceiling', '#rwy-plot-status', '[data-alert-code]', '[data-phase-notice]', '#sl-form-message', '#sl-message', '#sl-sync-status', '#sl-pair-status',
  '#perf-flight-state', '#perf-aircraft', '#perf-suggestion', '#sl-flight', '#perf-message', '[data-phase-error]', '#perf-result > p',
  '[data-option-status]', '#terminal-keyboard-status',
].join(', ');

const v1Reasons = {
  'tailwind-guide': 'After slope correction, V1 is below the first guide available for a tailwind correction.',
  gradient: 'The slope correction reaches a gap in the chart guides.',
  wind: 'The wind correction has no valid reading on the digitized chart.',
  'anti-skid': 'The anti-skid correction has no valid reading on the digitized chart.',
  bounds: 'The baseline V1, runway slope or wind component is outside the V1 correction chart limits.',
};

export function messageFor(node) {
  const message = node.textContent.trim();
  if (!message) return null;
  const { id } = node;
  const advice = (reason, action) => ({ message, reason, action });

  if (node.dataset.v1Issue) {
    const source = node.dataset.v1Source;
    return advice(v1Reasons[node.dataset.v1Issue] + ' AFM ' + source + '.' +
      (node.dataset.takeoffIssues ? ' ' + node.dataset.takeoffIssues : ''),
      'Verify runway, slope and wind. If correct, consider another applicable runway in SimBrief.');
  }
  const code = message.replace(/^SAVE FAILED · /, '').toUpperCase();
  const serviceError = code.startsWith('FLIGHT POINTS UNAVAILABLE · ') ? code.split(' · ')[1] : '';
  const catalogKey = node.dataset.alertCode || (Object.hasOwn(alertCatalog, serviceError) ? serviceError : code);
  const catalogEntry = (Object.hasOwn(alertCatalog, catalogKey) ? alertCatalog[catalogKey] : undefined) ??
    Object.entries(alertCatalog).find(([name]) => code.startsWith(name + ' · '))?.[1];
  if (Array.isArray(catalogEntry)) return advice(...catalogEntry);
  if (id === 'status' && node.dataset.takeoffIssues) {
    return advice(node.dataset.takeoffIssues, 'Check the indicated margins and the applicable takeoff inputs in F1.');
  }
  if (message === 'IMPORT STARSHIP OFP' && id === 'cruise-status') {
    return advice('No flight plan is loaded for the cruise calculation.', 'Import the latest Starship OFP through UPLINK.');
  }
  if (id === 'rcp-status' && message.startsWith('RCP PROJECTION UNAVAILABLE')) return advice(
    'The RCP chart or OFP does not support this complete cruise projection. The displayed reason identifies the rejected condition.',
    'Review the OFP and chart domain, or select MNOP. RCP anti-ice and interpolation across unsupported cells are not available.');
  if (id === 'rcp-status' && message === 'RCP BELOW OFP MIN') return advice(
    'The estimated RCP arrival fuel is below the explicit OFP minimum.', 'Review the OFP fuel load or choose the other regime.');
  if (id === 'rcp-status' && message === 'RCP WEIGHT OR FUEL LIMIT EXCEEDED') return advice(
    'The forecast exceeds an OFP departure, landing or fuel-capacity limit.', 'Review the OFP fuel and weight limits.');
  if (id === 'rcp-warning' && message === 'RCP BLOCK FUEL UNAVAILABLE') return advice(
    'No RCP block fuel recommendation was established within the chart and OFP limits.', 'Review fuel, weights and the explicit OFP minimum.');
  if (message === 'MNOP PROJECTION UNAVAILABLE') return advice(
    'The selected anti-ice case has no usable projection from the OFP route, fuel and chart inputs.',
    'Review TOC/TOD, cruise level, ISA, winds and planned fuel in SimBrief, then regenerate the OFP.');
  if (message === 'MNOP TIME UNAVAILABLE') return advice('There is insufficient OFP timing data to estimate the full MNOP flight time.',
    'Verify the SimBrief navlog times and regenerate the OFP.');
  if (message === 'MNOP BLOCK FUEL UNAVAILABLE') return advice('No block fuel recommendation could be established from the OFP inputs within the model limits.',
    'Review taxi fuel, tank capacity and takeoff and landing weights in SimBrief.');
  if (message === 'DATA REQUIRED' && id === 'rwy-plot-status') return advice(
    'The schematic requires available runway length and a calculated distance.',
    'Check TORA in F1 or LDA in F3 and review the performance status.');
  if (message === 'WIND INPUT OUT OF RANGE') return advice('The runway wind component could not be calculated from the supplied wind and heading.',
    'Verify runway heading, wind direction and speed in F3.');
  if (message === 'LANDING CLIMB OUT OF CHART') return advice('The balked landing climb chart has no reading for the gear-extension conditions and weight.',
    'Verify gear-extension altitude, temperature, anti-ice and landing weight in F3.');
  if (message === 'DATA REQUIRED' && id.startsWith('ldg-')) return advice(
    id === 'ldg-weight-status' ? 'Landing weight is unavailable.' : 'The landing calculation is missing one or more runway or aircraft inputs.',
    'Import the OFP or complete the applicable inputs in F3.');
  if (message === 'ENTER · RUNWAY / LDA') return advice('A valid runway identifier and positive LDA are required to compare distances.',
    'Select the arrival runway in F3 and verify LDA against the OFP.');
  if (message === 'ENTER · GEAR EXT HEIGHT AGL') return advice('The profile needs the configured height of gear extension.', 'Enter HEIGHT AGL in F3 or switch to manual conditions.');
  if (message === 'ENTER · GEAR EXT') return advice('The landing weight limit depends on the conditions at gear extension.',
    'Set HEIGHT AGL in the F3 profile or enter gear-extension pressure altitude and OAT manually.');
  if (message.startsWith('START NEW REPORT TO USE')) return advice('The draft belongs to an earlier flight.', 'Start a new report to use the current OFP.');
  if (message.startsWith('UTC MUST FOLLOW')) return advice(...alertCatalog['CHECK UTC POINT ORDER']);
  if (/^(ENTER UTC|ENTER FUEL)/.test(message)) return advice('The flight point requires a valid UTC and fuel on board.', 'Use HH:MM for UTC and enter a whole fuel quantity in the selected unit.');
  if (message.includes('STORAGE UNAVAILABLE')) return advice('The browser could not store local EFB data.');

  if (message.startsWith('ENTER') || /^(MISSING DATA|CHECK CONFIGURATION|FIELD OAT|LANDING WEIGHT REQUIRED)/.test(message)) {
    return advice('Required inputs for this check are missing or invalid.', id === 'obstacle-status'
      ? 'Enter obstacle height and distance in F1.'
      : 'Complete or correct the indicated fields in this module.');
  }
  if (/^(OUT OF|WIND OUT|UNAVAILABLE)/.test(message)) {
    return advice('The selected inputs do not have a reading in the available performance charts.',
      'Verify the imported conditions and the configuration entered in the EFB.');
  }
  if (/^(FUEL SHORTFALL|BELOW PLAN|BELOW OFP MIN)/.test(message)) return advice(message === 'FUEL SHORTFALL'
    ? 'The MNOP projection uses more fuel than is available en route.'
    : message === 'BELOW OFP MIN' ? 'Projected MNOP arrival fuel is below the OFP minimum arrival reference.'
      : 'The projected MNOP arrival fuel is below the OFP prediction.',
  'Review MNOP BLOCK FUEL and regenerate the OFP with the applicable fuel load.');
  if (message === 'DATA UNAVAILABLE' && id === 'cruise-status') return advice('No usable MNOP cruise projection is available.',
    'Import a Starship OFP. If already imported, verify the planned cruise levels and conditions.');
  if (/DOES NOT MEET|SHORT$|INSUFFICIENT/.test(message)) {
    if (id === 'obstacle-status') return advice('The available OEI climb performance does not meet the obstacle check.');
    if (id === 'ldg-weight-status') return advice('Landing weight exceeds the applicable limit.', 'Review landing weight in F3 or revise the OFP.');
    if (id === 'ldg-distance-status') return advice('The required landing distance exceeds LDA.', 'Review the selected runway and LDA in F3 or revise the OFP.');
    return advice('The takeoff runway, weight or obstacle check did not meet its requirement.', 'Review the individual margins in F1.');
  }
  if (/^(SELECT RWYCC|CONFIRM SURFACE)/.test(message)) return advice('The runway condition must be specified for this distance calculation.', 'Enter the reported surface or RWYCC in F3.');
  if (message.includes('RWYCC 0')) return advice('The reported runway condition is NIL. No landing distance is provided for this code.');
  if (message.startsWith('LDF N/A')) return advice('The selected landing distance factor is unavailable with anti-skid off.');
  if (message === 'PARTIAL' && id === 'oei-status') return advice('One or more OEI climb segments have no chart reading.');
  if (id === 'status' && /^CHECKS MET(?: · SL CHART)?$/.test(message)) {
    return advice('All takeoff checks evaluated by this summary met their criteria. Review each result and any separate checks.');
  }
  if (id === 'perf-suggestion' && message.endsWith('NO FACTOR SUGGESTED')) {
    const count = Number(message.match(/(\d+) QUALIFIED FLIGHTS/)?.[1]);
    return count < 8
      ? advice('At least eight qualified flights are required to evaluate a factor.', 'Record more qualifying stabilized cruise samples.')
      : advice('The flight history does not support applying a new factor.');
  }
  if (message.startsWith('WAIT FOR CRUISE SAMPLE SAVE')) return advice('A cruise sample is still being saved.', 'Wait for confirmation, then confirm TOD again.');
  if (message === 'INCOMPLETE') return advice('At least one required takeoff performance check is unavailable.');
  if (/^(INVALID ENTRY|USE 00:00|COMPLETE THE ENTRY|PASTE UNAVAILABLE)/.test(message)) {
    return advice('The terminal could not accept the entry.', 'Check the field format or enter the value using the terminal keys.');
  }
  if (/^(IMPORT (OFP|AN OFP)|NO SIMBRIEF AIRCRAFT)/.test(message)) return advice('This feature requires aircraft information from the OFP.', 'Import a Starship OFP with the aircraft registration.');
  if (/^(CONFIRM TOC FIRST|UTC MUST FOLLOW|FOB EXCEEDS|SAMPLE MUST|CRUISE COLLECTION CLOSED|TOD PRECEDES)/.test(message)) {
    return advice('The event or sample conflicts with the current flight sequence or fuel readings.', 'Review the recorded UTC and FOB in F6 FLIGHT POINTS.');
  }
  if (/^(DRAFT BELONGS|DRAFT RETAINED)/.test(message)) return advice('The draft is associated with a different flight.', 'Reopen its OFP before continuing the draft.');
  if (/^(OUTSIDE TOLERANCE|OUTSIDE APPLICATION LIMIT)/.test(message)) return advice('The observed fuel deviation exceeds the indicated PERF FACTOR threshold.');
  if (/UNAVAILABLE|FAILED|NOT SAVED|ERROR|TIMEOUT|NETWORK/.test(message) &&
    (id.startsWith('sl-') || id.startsWith('perf-') || node.hasAttribute('data-phase-error'))) {
    return advice('The requested operation could not be completed.',
      'If the connection is available again, retry the operation in this module.');
  }
  if (node.hasAttribute('data-operation-error') || code.startsWith('SYNC FAILED · ')) return advice('The operation could not be completed.', 'Review the current module and retry if appropriate.');
  if (node.hasAttribute?.('data-phase-error') && !/^SAVING|^WAIT/.test(message)) {
    return advice('The flight point was not accepted.', 'Review the indicated readings in F6 before trying again.');
  }
  if (node.matches?.('#perf-result > p') && !message.startsWith('WITHIN TOLERANCE')) {
    return advice('The sample cannot be evaluated with the current readings.', 'Review the indicated fields in F6.');
  }
  return null;
}

const moduleContainers = [
  '#takeoff-view', '#oei-departure-review', '#cruise-view', '#landing-view',
  '#oei-arrival-review', '#mmel-view', '#logbook-view', '#performance-view',
].join(', ');

function moduleFor(node) {
  const id = node.closest(moduleContainers)?.id;
  if (id === 'oei-departure-review') return 'takeoff';
  if (id === 'oei-arrival-review') return 'landing';
  return id?.replace(/-view$/, '');
}

export function needsModuleAttention(node, phase, hasFlight, hasInput) {
  const message = node.textContent.trim();
  if (!message || ['rwy-plot-status', 'sl-detail-title'].includes(node.id)) return false;
  // Empty views, ordinary workflow prompts and in-flight saves do not require a correction.
  if (/^(CHECKS MET(?: · SL CHART)?$|IMPORT STARSHIP OFP$|IMPORT OFP TO SELECT AIRCRAFT$|NO SIMBRIEF AIRCRAFT$|NO OFP IMPORTED$|NO MATCHING ITEMS$|NO (OPEN ITEMS|REPORTS IN HISTORY|MATCHING REPORTS|SAMPLES FOR |FACTOR SUGGESTED)|REPORT PENDING|SYNC PENDING(?: · |$)|WAIT FOR CRUISE SAMPLE SAVE$)/.test(message)
      || message.endsWith('NO FACTOR SUGGESTED')
      || (node.id === 'perf-flight-state' && message === 'CONFIRM TOC FIRST')) return false;
  if (['takeoff', 'landing'].includes(phase) && !hasFlight && !hasInput
      && /^(ENTER|DATA REQUIRED|FIELD OAT|LANDING WEIGHT REQUIRED)/.test(message)) return false;
  return Boolean(messageFor(node));
}

export function createAlerts(dialog) {
  const [title, reason, action] = dialog.querySelectorAll('[data-alert-field]');
  function show(node) {
    const entry = node?.getClientRects().length ? messageFor(node) : null;
    if (!entry) return;
    title.textContent = entry.message;
    reason.textContent = entry.reason;
    action.textContent = entry.action ?? '';
    action.parentElement.hidden = !entry.action;
    if (!dialog.open) dialog.showModal();
  }

  const originalRoles = new WeakMap();
  function update(node) {
    const actionable = Boolean(messageFor(node));
    if (node.hasAttribute('data-alert-link') === actionable) return;
    node.toggleAttribute('data-alert-link', actionable);
    if (actionable) {
      if (!originalRoles.has(node)) originalRoles.set(node, node.getAttribute('role'));
      node.setAttribute('role', 'button');
      node.setAttribute('tabindex', '0');
      node.setAttribute('aria-haspopup', 'dialog');
    } else if (node.getAttribute('aria-haspopup') === 'dialog') {
      for (const attribute of ['role', 'tabindex', 'aria-haspopup']) node.removeAttribute(attribute);
      const role = originalRoles.get(node);
      if (role) node.setAttribute('role', role);
    }
  }

  const controls = [...document.querySelectorAll('.phase-control')];
  const uplink = document.getElementById('uplink');
  const entered = new Set();
  const invalidFields = new Set();

  function setAttention(control, active) {
    if (!control || control.hasAttribute('data-module-attention') === active) return;
    control.toggleAttribute('data-module-attention', active);
    if (active) control.setAttribute('aria-description', 'Attention required');
    else control.removeAttribute('aria-description');
  }

  function refreshAttention() {
    const activePhase = controls.find(control => control.getAttribute('aria-pressed') === 'true')?.dataset.phase;
    const hasFlight = document.querySelector('#led.valid') !== null;
    const pending = new Set();
    let uplinkError = false;
    for (const node of document.querySelectorAll(sources)) {
      if (node.id === 'uplink-status') {
        uplinkError = Boolean(messageFor(node));
        continue;
      }
      let phase = moduleFor(node);
      const sharedOption = node.hasAttribute('data-option-status');
      const keyboard = node.id === 'terminal-keyboard-status';
      if (sharedOption && node.closest('[hidden]:not(#logbook-view)')) continue;
      if (keyboard && !node.closest('dialog[open]')) continue;
      if (!phase && (sharedOption || keyboard)) phase = activePhase;
      if (phase && needsModuleAttention(node, phase, hasFlight, entered.has(phase))) pending.add(phase);
    }
    for (const field of invalidFields) {
      if (!field.isConnected || !field.willValidate || field.validity.valid) invalidFields.delete(field);
      else {
        const phase = moduleFor(field);
        if (phase) pending.add(phase);
        else if (field.closest('#uplink-form')) uplinkError = true;
      }
    }
    for (const control of controls) setAttention(control, pending.has(control.dataset.phase));
    setAttention(uplink, uplinkError);
  }

  function inputChanged(event) {
    const phase = moduleFor(event.target);
    if (phase) entered.add(phase);
    refreshAttention();
  }

  document.addEventListener('input', inputChanged);
  document.addEventListener('change', inputChanged);
  document.addEventListener('invalid', event => {
    invalidFields.add(event.target);
    refreshAttention();
  }, true);

  const observer = new MutationObserver(changes => {
    const modified = new Set();
    for (const { target, addedNodes } of changes) {
      const node = target.nodeType === Node.ELEMENT_NODE ? target : target.parentElement;
      const source = node?.closest(sources);
      if (source) modified.add(source);
      for (const added of addedNodes) {
        if (added.nodeType !== Node.ELEMENT_NODE) continue;
        if (added.matches(sources)) modified.add(added);
        for (const child of added.querySelectorAll(sources)) modified.add(child);
      }
    }
    for (const node of modified) update(node);
    refreshAttention();
  });
  observer.observe(document.body, { childList: true, characterData: true, subtree: true,
    attributes: true, attributeFilter: ['data-alert-code', 'data-operation-error', 'data-v1-issue',
      'data-v1-source', 'data-takeoff-issues', 'hidden', 'open', 'aria-pressed'] });
  for (const node of document.querySelectorAll(sources)) update(node);
  refreshAttention();
  document.addEventListener('click', event => show(event.target.closest('[data-alert-link]')));
  document.addEventListener('keydown', event => {
    if (!['Enter', ' '].includes(event.key) || !event.target.matches('[data-alert-link]')) return;
    event.preventDefault();
    show(event.target);
  });
  return { show };
}
