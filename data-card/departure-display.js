import { messageFor } from './alerts.js';

// Presentation only. The calculator and the existing alert catalog own the checks.
export function createDepartureDisplay(form, units, format) {
  const get = id => document.getElementById(id);
  const view = get('takeoff-view');
  const dialog = get('f1-dialog');
  const button = get('f1-alerts');
  const sources = [...view.querySelectorAll('.f1-source')];
  const status = get('status');
  const ceiling = get('oei-ceiling');
  let entries = [];
  let index = 0;
  let pending = false;
  let previous = '';

  function source(input, auto) {
    const tag = input.closest('.field')?.querySelector('.f1-source');
    if (tag) tag.textContent = !input.value ? '' : auto ? 'AUTO' : 'MAN';
  }
  function resetSources() {
    for (const tag of sources) tag.textContent = '';
  }
  function read() {
    const entry = entries[index];
    get('f1-title').textContent = entry ? 'ALERTS · ' + (index + 1) + '/' + entries.length : 'ALERTS [00]';
    get('f1-code').textContent = entry?.message ?? 'NO ACTIVE ALERTS';
    get('f1-reason').textContent = entry?.reason ?? '';
    get('f1-action').textContent = entry?.action ?? '';
    get('f1-prev').hidden = get('f1-next').hidden = entries.length < 2;
    dialog.scrollTop = 0;
  }
  function open(basis) {
    pending = false;
    get('f1-message').hidden = basis;
    get('f1-basis').hidden = !basis;
    get('f1-close').textContent = basis ? 'CLOSE' : 'ACK';
    index = 0;
    if (basis) {
      get('f1-title').textContent = 'F1 · AFM BASIS';
      get('f1-prev').hidden = get('f1-next').hidden = true;
    } else read();
    dialog.showModal();
  }
  function announce() {
    if (!pending || view.hidden || document.querySelector('dialog[open]')) return;
    open(false);
  }
  button.onclick = () => open(false);
  get('f1-afm').onclick = () => open(true);
  get('f1-close').onclick = () => dialog.close();
  for (const [id, delta] of [['f1-prev', -1], ['f1-next', 1]]) get(id).onclick = () => {
    index = (index + delta + entries.length) % entries.length;
    read();
  };
  // Complete the edit (including the touch keyboard) before moving focus.
  form.addEventListener('change', event => {
    if (view.contains(event.target)) queueMicrotask(announce);
  });
  document.addEventListener('close', announce, true);
  new MutationObserver(announce).observe(view, { attributes:true, attributeFilter:['hidden'] });

  function render(result, input) {
    const cap = result.limits?.limitingWeight;
    const known = Number.isFinite(cap);
    for (const [id, value, mode] of [
      ['f1-weight', input.weight, 'ceil'], ['f1-limit', cap, 'floor'],
      ['f1-delta', known ? cap - input.weight : null, 'floor'],
    ]) get(id).textContent = format(units.display(value, 'weight'), 0, mode);
    get('f1-delta').toggleAttribute('data-negative', known && cap < input.weight);
    for (const tag of sources) {
      const field = tag.previousElementSibling;
      if (!field.value || !tag.textContent) source(field, false);
    }

    const obstacle = result.oei.obstacle.state;
    const noCeiling = Number.isFinite(input.ceilingOat) && Number.isFinite(input.weight)
      && !Number.isFinite(result.oei.ceiling);
    ceiling.parentElement.toggleAttribute('data-f1-unavailable', noCeiling);
    get('obstacle-status').hidden = input.obstacleStarted && obstacle !== 'meets';
    const failed = status.dataset.state === 'bad';
    const issues = [];
    function add(id, title, fallback, action) {
      const node = get(id);
      const entry = messageFor(node) ?? { message:node.textContent, reason:fallback, action };
      issues.push({...entry, message:title + ' · ' + entry.message});
    }
    if (!result.valid || result.dispatch !== 'PARTIAL' || status.dataset.takeoffIssues || status.dataset.v1Issue ||
        input.altitude < 0 || result.oei.state !== 'available') {
      add('status','TAKEOFF','Review the indicated takeoff inputs and chart coverage.','Check the marked fields in F1.');
    }
    if (!result.valid && ['partial','outside'].includes(result.oei.state))
      add('oei-status','OEI','The complete OEI path is unavailable.','Check departure conditions and chart coverage.');
    if (input.obstacleStarted && obstacle !== 'meets' && obstacle !== 'fails')
      add('obstacle-status','OBSTACLE','The obstacle assessment is incomplete or failed.','Check height and distance from brake release.');
    if (noCeiling)
      add('oei-ceiling','CEILING','No ceiling is available for these conditions.','Verify ceiling OAT and weight.');
    entries = issues;
    button.textContent = 'ALERTS [' + String(entries.length).padStart(2,'0') + ']';
    button.toggleAttribute('data-active', entries.length > 0);
    const marked = new Set(result.fields ?? []);
    if (result.valid && !(input.tora > 0)) marked.add('tora');
    if (result.runway?.margin < 0) marked.add('tora');
    if (known && cap < input.weight) marked.add('weight');
    if (input.obstacleStarted && obstacle !== 'meets') {
      marked.add('obstacle-height'); marked.add('obstacle-distance');
    }
    if (noCeiling) marked.add('ceiling-oat');
    for (const field of view.querySelectorAll('.field input'))
      field.toggleAttribute('data-f1-attention', marked.has(field.id));

    // Acknowledgment dismisses the dialog, never the live condition.
    const key = [
      failed && status.dataset.takeoffIssues, status.dataset.v1Issue, noCeiling,
      result.valid ? result.dispatch === 'INCOMPLETE' && status.dataset.takeoffIssues
        : result.reason !== 'ENTER' && result.reason,
      obstacle === 'fails', obstacle === 'outside',
    ].filter(Boolean).join('|');
    if (key !== previous) pending = Boolean(key && issues.length);
    previous = key;
    if (!issues.length) pending = false;
    if (dialog.open && !get('f1-message').hidden) {
      index = Math.min(index, Math.max(0, entries.length - 1));
      read();
    }
  }
  return { render, source, resetSources, announce };
}
