const sources = [
  '#uplink-status', '#status', '#cruise-status', '#oei-status', '#oei-segment-result', '#obstacle-status',
  '#ldg-distance-status', '#ldg-weight-status', '#auto-source-arrival',
  '#sl-form-message', '#sl-message', '#sl-sync-status', '#sl-pair-status',
  '#perf-flight-state', '#perf-aircraft', '#perf-message', '[data-phase-error]', '#perf-result > p',
  '[data-option-status]', '#terminal-keyboard-status',
].join(', ');

const v1Reasons = {
  'tailwind-guide': 'After slope correction, V1 is below the first guide available for a tailwind correction.',
  gradient: 'The slope correction reaches a gap in the chart guides.',
  wind: 'The wind correction has no valid reading on the digitized chart.',
  'anti-skid': 'The anti-skid correction has no valid reading on the digitized chart.',
  bounds: 'The baseline V1, runway slope or wind component is outside the V1 correction chart limits.',
};

function messageFor(node) {
  const message = node.textContent.trim();
  if (!message) return null;
  const { id } = node;
  const advice = (reason, action) => ({ message, reason, action });

  if (node.dataset.v1Issue) {
    const source = node.dataset.v1Source;
    return advice(v1Reasons[node.dataset.v1Issue] + ' AFM ' + source + '.',
      'Verify runway, slope and wind. If correct, consider another applicable runway in SimBrief.');
  }
  if (message === 'STARSHIP PROFILE REQUIRED') return advice('The imported aircraft profile is not Starship (STAR).', 'Select a Starship profile in SimBrief, regenerate the OFP, then run UPLINK.');
  if (message === 'UPLINK FAILED') return advice('The EFB could not retrieve a usable OFP.', 'Check the Pilot ID and connection, then generate or import the latest OFP again.');
  if (message === 'DATA REQUIRED' && id.startsWith('ldg-')) return advice(
    id === 'ldg-weight-status' ? 'Landing weight is unavailable.' : 'The landing calculation is missing one or more runway or aircraft inputs.',
    'Import the OFP or complete the applicable inputs in F3.');
  if (/^(ENTER UTC|ENTER FUEL)/.test(message)) return advice('The flight point requires a valid UTC and fuel on board.', 'Use HH:MM for UTC and enter a whole fuel quantity in the selected unit.');
  if (message === 'INVALID BACKUP') return advice('The file is not a readable EFB logbook backup.', 'Select a backup exported by F5.');
  if (message.includes('STORAGE UNAVAILABLE')) return advice('The browser could not store local EFB data.');
  if (message.startsWith('FLIGHT POINTS UNAVAILABLE')) return advice('The EFB could not load this flight’s checkpoints.', 'Reopen F6 to retry.');
  if (message.startsWith('ENTER') || /^(MISSING DATA|CHECK CONFIGURATION|FIELD OAT|LANDING WEIGHT REQUIRED)/.test(message)) {
    return advice('Required inputs for this check are missing or invalid.', id === 'obstacle-status'
      ? 'Enter obstacle height and distance in F1.'
      : 'Complete or correct the indicated fields in this module.');
  }
  if (/^(OUT OF|WIND OUT|UNAVAILABLE)/.test(message)) {
    return advice('The selected inputs do not have a reading in the available performance charts.',
      'Verify the imported conditions and the configuration entered in the EFB.');
  }
  if (/^(FUEL SHORTFALL|BELOW PLAN)/.test(message)) return advice(message === 'FUEL SHORTFALL'
    ? 'The MNOP projection uses more fuel than is available en route.'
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
  if (message.startsWith('WAIT FOR CRUISE SAMPLE SAVE')) return advice('A cruise sample is still being saved.', 'Wait for confirmation, then confirm TOD again.');
  if (message === 'INCOMPLETE') return advice('At least one required takeoff performance check is unavailable.');
  if (message === 'INVALID OPTION') return advice('The command does not match an option on this terminal screen.', 'Enter a number from the displayed list.');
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
  if (node.hasAttribute('data-phase-error') && !/^SAVING|^WAIT/.test(message)) {
    return advice('The flight point was not accepted.', 'Review the indicated readings in F6 before trying again.');
  }
  if (node.matches('#perf-result > p') && !message.startsWith('WITHIN TOLERANCE')) {
    return advice('The sample cannot be evaluated with the current readings.', 'Review the indicated fields in F6.');
  }
  return null;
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
  });
  observer.observe(document.body, { childList: true, characterData: true, subtree: true });
  for (const node of document.querySelectorAll(sources)) update(node);
  document.addEventListener('click', event => show(event.target.closest('[data-alert-link]')));
  document.addEventListener('keydown', event => {
    if (!['Enter', ' '].includes(event.key) || !event.target.matches('[data-alert-link]')) return;
    event.preventDefault();
    show(event.target);
  });
  return { show };
}
