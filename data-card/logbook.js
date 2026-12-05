export function createLogbook(app) {
  const get = id => app.querySelector('#sl-' + id);
  const storageKey = 'starship.efb.failure-logbook.v1';
  const unlinked = { id:'unlinked', tail:'—', route:'—' };
  let flight = unlinked;

  function loadRecords() {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) ?? '[]');
      return Array.isArray(saved) ? saved.filter(record => typeof record?.key === 'string'
        && typeof record.failure === 'string' && typeof record.time === 'string') : [];
    } catch {
      return [];
    }
  }

  let records = loadRecords();
  let view = 'flight';
  let selected;
  let draftFlight;
  let editing = false;
  let editingReport = null;
  const form = get('form');
  const inputs = form.elements;
  const node = (tag, text) => Object.assign(document.createElement(tag), {textContent:text});
  function persist() {
    try {
      localStorage.setItem(storageKey, JSON.stringify(records));
    } catch {
      get('message').textContent += ' · STORAGE UNAVAILABLE';
    }
  }

  function render() {
    const search = get('search').value.trim().toUpperCase();
    const filter = get('filter').value;
    const matches = records.filter(record => (view === 'history' || record.id === flight.id)
      && (!filter || record.status === filter)
      && [record.failure,record.route,record.tail,record.symptom].join(' ').toUpperCase().includes(search));
    const report = matches.find(record => record.key === selected) ?? matches[0];
    selected = report?.key;
    get('count').textContent = matches.length + ' REPORT' + (matches.length === 1 ? '' : 'S');
    get('list').replaceChildren(...matches.map(record => {
      const item = node('li','');
      const button = node('button','');
      button.type = 'button';
      button.dataset.key = record.key;
      button.setAttribute('aria-current', String(record.key === selected && !editing));
      button.append(node('span', record.failure), node('small', record.phase+' · '+record.time+'Z · '+record.status));
      item.append(button);
      return item;
    }));
    get('editor').hidden = !editing;
    get('detail').hidden = editing;
    get('detail-title').textContent = report?.failure ?? 'NO MATCHING REPORTS';
    get('status').textContent = report?.status ?? '';
    get('edit').hidden = !report;
    get('resolve').hidden = report?.status !== 'OPEN';
    get('facts').replaceChildren();
    get('notes').replaceChildren();
    get('resolution').textContent = report?.resolution ?? '';
    if (!report) return;
    for (const [label,value] of [['AIRCRAFT',report.tail],['ROUTE',report.route],['EVENT · UTC',report.date+' '+report.time+'Z'],['PHASE',report.phase],['OUTCOME',report.outcome || 'UNRECORDED']]) {
      const pair = node('div','');
      pair.append(node('dt',label),node('dd',value));
      get('facts').append(pair);
    }
    for (const [label,value] of [['OBSERVATION',report.symptom],['ACTION TAKEN',report.action]]) {
      if (value) get('notes').append(node('small',label),node('p',value));
    }
  }
  function chooseView(next) {
    view = next;
    for (const button of app.querySelectorAll('[data-view]')) button.setAttribute('aria-pressed',String(button.dataset.view === view));
  }
  function syncObservation() {
    inputs.symptom.required = inputs.failure.value === 'UNKNOWN';
    get('custom-field').hidden = !inputs.symptom.required;
    get('note-label').textContent = inputs.symptom.required ? 'OBSERVATION · REQUIRED' : 'OBSERVATION · OPTIONAL';
    inputs.symptom.setCustomValidity('');
  }
  get('new').addEventListener('click', () => {
    editingReport = null;
    get('editor-title').textContent = 'NEW FAILURE REPORT';
    form.reset();
    draftFlight = flight;
    inputs.time.value = new Date().toISOString().slice(11,16);
    form.querySelector('details').open = false;
    editing = true;
    get('message').textContent = '';
    syncObservation();
    render();
    inputs.phase.focus();
  });
  get('edit').addEventListener('click', () => {
    editingReport = records.find(record => record.key === selected);
    get('editor-title').textContent = 'EDIT FAILURE REPORT';
    for (const key of ['phase','time','symptom','action','outcome']) inputs[key].value = editingReport[key] ?? '';
    inputs.failure.value = editingReport.catalogFailure ?? editingReport.failure;
    if (!inputs.failure.value) inputs.failure.value = 'UNKNOWN';
    inputs.customFailure.value = editingReport.customFailure ?? '';
    form.querySelector('details').open = true;
    editing = true;
    syncObservation();
    render();
    inputs.phase.focus();
  });
  get('cancel').addEventListener('click', () => { editing = false; render(); get('new').focus(); });
  inputs.failure.addEventListener('change', syncObservation);
  inputs.symptom.addEventListener('input', () => inputs.symptom.setCustomValidity(''));
  form.addEventListener('submit', event => event.preventDefault());
  get('save').addEventListener('click', () => {
    if (!form.reportValidity()) return;
    if (inputs.symptom.required && !inputs.symptom.value.trim()) {
      inputs.symptom.setCustomValidity('Describe the observed symptom.');
      inputs.symptom.reportValidity();
      return;
    }
    const values = Object.fromEntries(new FormData(form));
    const original = editingReport ?? {...draftFlight, date:new Date().toISOString().slice(0,10),
      key:globalThis.crypto.randomUUID(), status:'OPEN'};
    const customFailure = values.failure === 'UNKNOWN' ? values.customFailure.trim() : '';
    const report = {...original,...values, customFailure, catalogFailure: values.failure,
      failure: values.failure === 'UNKNOWN' ? customFailure || 'UNIDENTIFIED / OTHER' : values.failure};
    records = editingReport ? records.map(record => record.key === report.key ? report : record) : [report,...records];
    selected = report.key;
    editing = false;
    if (!editingReport) chooseView('flight');
    get('search').value = get('filter').value = '';
    get('message').textContent = 'REPORT SAVED';
    render();
    get('list').querySelector('button').focus();
    persist();
  });
  get('resolve').addEventListener('click', () => {
    const resolvedAt = new Date().toISOString().slice(0,16).replace('T',' ') + 'Z';
    records = records.map(record => record.key === selected
      ? {...record, status:'RESOLVED', resolution:'CLOSED IN LOG · '+resolvedAt} : record);
    get('message').textContent = 'REPORT RESOLVED';
    render();
    get('list').querySelector('[aria-current="true"]')?.focus({preventScroll:true});
    persist();
  });
  get('list').addEventListener('click', event => {
    const button = event.target.closest('button[data-key]');
    if (!button) return;
    selected = button.dataset.key;
    editing = false;
    render();
    get('list').querySelector('[aria-current="true"]').focus();
  });
  for (const button of app.querySelectorAll('[data-view]')) {
    button.addEventListener('click', () => {
      chooseView(button.dataset.view);
      render();
    });
  }
  get('search').addEventListener('input', render);
  get('filter').addEventListener('change', render);
  window.addEventListener('storage', event => {
    if (event.key !== storageKey) return;
    records = loadRecords();
    render();
  });
  render();

  function setFlight(data) {
    flight = data ? {
      id: String(data.generatedAt ?? '') + '/' + data.origin + '/' + data.destination + '/' + (data.registration ?? ''),
      tail: data.registration ?? '—', route: data.origin + ' → ' + data.destination,
    } : unlinked;
    get('flight').textContent = data ? flight.tail + ' · ' + flight.route : 'NO OFP IMPORTED';
    render();
  }
  return { setFlight };
}
