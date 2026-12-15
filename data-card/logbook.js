import { failureCatalog } from './failure-catalog.js';
import { createTerminalOptions, numberedOptions } from './terminal-options.js';
import { appendLogEvent, mergeLogbookReports, validLogbookReport, isOperationalEvent, eventCategories, eventPhases, operationalEventRecord, eventFlightValid } from './logbook-model.js';
import { createLogbookSync } from './logbook-sync.js';
import { aircraftTails, aircraftSummary, flightRecord } from './aircraft-log.js';
import { buildFlightReplay } from './flight-replay.js';
import { createMaintenanceView } from './maintenance-view.js';
import { maintenanceAttention } from './maintenance-model.js';

export function createLogbook(app, connection, units, clearPerformance = () => {}, recording = {canLog:()=>true,payload:(a,v)=>v,subscribe:()=>{}}) {
  const get = id => app.querySelector('#sl-' + id);
  const storageKey = 'starship.efb.failure-logbook.v1';
  const unlinked = { id:'unlinked', tail:'—', route:'—' };
  let flight = unlinked;

  function operationError(error) {
    get('message').dataset.operationError = error.message.toUpperCase();
    get('message').textContent = error.message.toUpperCase();
  }

  function loadRecords() {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) ?? '[]');
      return Array.isArray(saved) ? saved.filter(validLogbookReport) : [];
    } catch {
      get('message').textContent = 'LOCAL HISTORY UNAVAILABLE';
      return [];
    }
  }

  let records = loadRecords();
  const message = get('message');
  new MutationObserver(() => {
    if (message.dataset.operationError && message.dataset.operationError !== message.textContent) {
      delete message.dataset.operationError;
    }
  }).observe(message, { childList:true });
  let view = 'flight';
  let historyTail;
  let aircraftTail, remoteTails=[], flightRows=[], aircraftFactor=null, aircraftState='', aircraftGeneration=0;
  let filter = '';
  let syncState = {};
  let reportReceipt;
  let selected;
  let draftFlight;
  let editing = false;
  let showEditor = false;
  let editingReport = null;
  let eventDraft=null, eventCategory='', eventPhase='';
  let replayId=null;
  const form = get('form');
  const inputs = form.elements;
  const node = (tag, text) => Object.assign(document.createElement(tag), {textContent:text});
  const openOptions = createTerminalOptions(get('catalog'));
  const content = app.querySelector('.log-content');
  const syncConfig = connection.apiKey && connection.endpoint?.startsWith('https:')
    ? { url:new URL(connection.endpoint).origin, key:connection.apiKey } : null;
  const sync = createLogbookSync(syncConfig, state => {
    syncState = state;
    if(!state.paired){get('maintenance-status').dataset.alertCode='';get('maintenance-status').textContent='';}
    get('sync-status').dataset.alertCode = state.issue ? state.issue.toUpperCase() : '';
    get('sync-status').textContent = !state.available ? 'SYNC UNAVAILABLE'
      : state.issue ? 'SYNC FAILED · ' + state.issue.toUpperCase()
      : state.pending ? 'SYNC PENDING · ' + state.pending
      : !(state.signedIn || state.paired) ? 'REMOTE SAVE STARTS WITH FIRST REPORT'
      : state.checked ? 'SYNCED' : 'WAITING FOR SYNC';
    const count = localReports().length;
    if (reportReceipt && reportReceipt.every(id => !state.pendingIds.includes(id))) {
      if (get('message').textContent === 'REPORT PENDING · AWAITING DATABASE') {
        get('message').textContent = state.recovery ? 'REPORT SAVED TO DATABASE · SAVE RECOVERY KEY IN SYNC'
          : 'REPORT SAVED TO DATABASE';
      }
      reportReceipt = undefined;
    }
    get('import').textContent = count ? 'IMPORT LOCAL LOGBOOK (' + count + ')' : 'IMPORT LOCAL LOGBOOK';
    get('sync-account').textContent = state.signedIn && state.email ? state.email : '';
    for (const id of ['email','code','send','verify']) get(id).disabled = state.signedIn || !state.available;
    const linked = state.paired || state.signedIn;
    get('import').hidden = !linked || !count;
    get('import').disabled = get('import').hidden;
    get('master-actions').hidden = !state.paired;
    get('refresh').hidden = !linked && !state.pending;
    get('refresh').disabled = get('refresh').hidden || !state.available;
    get('signout').hidden = !state.signedIn || state.paired;
    get('signout').disabled = get('signout').hidden;
    get('legacy-toggle').hidden = state.paired || !state.available;
    if (state.paired) get('legacy').hidden = true;
    for (const id of ['create-book','generate','pair-join']) {
      get(id).hidden = !state.available || (id === 'generate' ? !state.paired : state.paired);
      if (get(id) instanceof HTMLButtonElement) get(id).disabled = get(id).hidden;
    }
    for (const id of ['claim','recover','approve','deny']) get(id).disabled = !state.available;
    const { code, challenge, devices = [] } = state.pairing;
    get('pair-approval').hidden = !challenge;
    const pairingText = state.waiting ? 'VERIFY ' + state.waiting + ' · WAITING FOR APPROVAL'
      : challenge ? 'VERIFY ' + challenge
      : code ? 'PAIRING CODE ' + code + ' · SINGLE USE · 5 MIN'
      : state.paired ? 'PRIVATE LOGBOOK LINKED' : '';
    if (get('pair-status').textContent !== pairingText) get('pair-status').textContent = pairingText;
    get('recovery-display').hidden = !state.recovery;
    get('new-recovery').textContent = state.recovery || '';
    const deviceFingerprint = JSON.stringify(devices);
    if (get('device-list').dataset.devices !== deviceFingerprint) {
      get('device-list').dataset.devices = deviceFingerprint;
      get('device-list').replaceChildren(...devices.map((device,index) => {
        const label = 'DEVICE ' + (index+1) + ' · ' + device.created.slice(0,10);
        if (device.current) return node('span',label + ' · THIS DEVICE');
        const button = node('button','REVOKE ' + label);
        button.type = 'button';
        button.addEventListener('click',()=>revokeDevice(device.id));
        return button;
      }));
    }
  }, () => {
    records = [];
    aircraftGeneration++; remoteTails=[]; flightRows=[]; aircraftFactor=null; aircraftTail=undefined; aircraftState='';replayId=null;
    reportReceipt = undefined;
    selected = undefined;
    historyTail = undefined;
    editing = false;
    editingReport = null;
    eventDraft=null;
    showEditor = false;
    get('search').value = '';
    setFilter('');
    persist();
    render();
  }, clearPerformance);
  records = mergeLogbookReports(records, sync.queuedReports());

  function localReports() {
    const known = new Set([...syncState.known, ...sync.queuedReports().map(report => report.key)]);
    return records.filter(report => !known.has(report.key));
  }

  function syncNow() { return sync.sync(incoming => {
    records = mergeLogbookReports(records,incoming);
    if (!persist()) throw new Error('LOCAL STORAGE UNAVAILABLE');
    render();
  }); }

  function persist() {
    try {
      localStorage.setItem(storageKey, JSON.stringify(records));
      return true;
    } catch {
      get('message').textContent += ' · STORAGE UNAVAILABLE';
      return false;
    }
  }

  const statusLabel = status => status === 'RESOLVED' ? 'CLOSED' : status;
  function render() {
    const directory=view==='aircraft';
    get('aircraft-panel').hidden=!directory;
    app.querySelector('.log-index').hidden=directory;
    get('event-editor').hidden=directory||!eventDraft;
    if(directory){get('editor').hidden=true;get('detail').hidden=true;renderAircraft();return;}
    const search = get('search').value.trim().toUpperCase();

    get('history-tail').hidden = !['history','events'].includes(view);
    get('filter-key').hidden=view==='events';
    get('history-tail').textContent = 'AIRCRAFT · '+(historyTail ?? flight.tail ?? 'UNASSIGNED').replace(/^—$/,'UNASSIGNED');
    const matches = records.filter(record => (view === 'events' ? isOperationalEvent(record) && record.tail===(historyTail??flight.tail) : view === 'history' ? !isOperationalEvent(record) && (record.tail || '—') === (historyTail ?? flight.tail) : view === 'open' ? !isOperationalEvent(record) && record.status === 'OPEN' && flight.tail !== '—' && record.tail === flight.tail : record.id === flight.id && record.tail === flight.tail)
      && (!filter || (!isOperationalEvent(record) && record.status === filter))
      && [record.failure,record.route,record.tail,record.symptom,record.context].join(' ').toUpperCase().includes(search));
    const report = matches.find(record => record.key === selected) ?? matches[0];
    selected = report?.key;
    get('count').textContent = matches.length + (view==='events'?' EVENT':' REPORT') + (matches.length === 1 ? '' : 'S');
    get('list').replaceChildren(...matches.map(record => {
      const item = node('li','');
      const button = node('button','');
      button.type = 'button';
      button.dataset.key = record.key;
      button.setAttribute('aria-current', String(record.key === selected && !(editing && showEditor)));
      button.append(node('span', record.failure), node('small', record.phase+' · '+record.time+'Z · '+(isOperationalEvent(record)?'RECORDED':statusLabel(record.status))));
      item.append(button);
      return item;
    }));
    get('editor').hidden = !!eventDraft || !(editing && showEditor);
    get('detail').hidden = !!eventDraft || editing && showEditor;
    get('detail-title').textContent = report?.failure ?? (search || filter ? 'NO MATCHING REPORTS'
      : view === 'flight' ? 'NO REPORTS FOR THIS FLIGHT'
      : view === 'open' ? 'NO OPEN ITEMS' : view==='events'?'NO EVENTS FOR THIS AIRCRAFT':'NO REPORTS IN HISTORY');
    get('detail-title').dataset.alertCode = report ? '' : get('detail-title').textContent;
    get('empty-history').hidden = !!report || ['history','events'].includes(view) || !!search || !!filter;
    const event=isOperationalEvent(report);
    get('status').textContent = event?'RECORDED':statusLabel(report?.status ?? '');
    get('edit').textContent=event?'EDIT EVENT':'EDIT REPORT';
    get('edit').hidden = !report;
    get('resolve').hidden = event||report?.status !== 'OPEN';
    get('assign-tail').hidden = !report || !!(report.tail && report.tail!=='—') || flight.tail==='—';
    get('assign-tail').textContent = 'ASSIGN TO '+flight.tail;
    get('facts').replaceChildren();
    get('notes').replaceChildren();
    get('timeline').replaceChildren();
    get('related').replaceChildren();
    for (const id of ['link','event-key']) get(id).hidden = !report||event;
    for (const id of ['note-key','timeline-title']) get(id).hidden = !report;
    get('resolution').textContent = report?.resolution ?? '';
    if (!report) return;
    const related = !event&&report.incident ? records.filter(item => !isOperationalEvent(item)&&item.incident === report.incident && item.tail===report.tail && item.key !== report.key) : [];
    if (related.length) {
      get('related').append(node('small','LINKED INCIDENT'));
      for (const item of related) {
        const button = node('button', item.time + 'Z · ' + item.failure);
        button.type = 'button';
        button.addEventListener('click', () => { chooseView('history'); historyTail=item.tail; selected = item.key; filter = ''; get('search').value = ''; render(); });
        get('related').append(button);
      }
    }
    const initial = { at:report.date+'T'+report.time, kind:'OBSERVED', note:report.originalSymptom ?? report.symptom ?? '' };
    for (const event of [initial,...(report.timeline ?? [])]) {
      get('timeline').append(node('li', event.at.slice(0,16).replace('T',' ')+'Z · '+event.kind+(event.note ? ' · '+event.note : '')));
    }
    const previous = !event && report.catalogFailure && report.catalogFailure !== 'UNKNOWN' && records.find(item =>
      item.tail === report.tail && item.key !== report.key && item.catalogFailure === report.catalogFailure
        && (item.date+' '+item.time)<(report.date+' '+report.time));
    if (previous) get('related').append(node('p','PREVIOUS REPORT · '+previous.date+' '+previous.time+'Z'));
    const detailFacts=[['AIRCRAFT',report.tail],['ROUTE',report.route],['EVENT · UTC',report.date+' '+report.time+'Z'],['PHASE',report.phase]];
    if(event)detailFacts.push(['CATEGORY',report.eventCategory]);
    else detailFacts.push(['OUTCOME',report.outcome || 'UNRECORDED'],['FAULT STATE',report.faultState || 'ACTIVE']);
    for (const [label,value] of detailFacts) {
      const pair = node('div','');
      pair.append(node('dt',label),node('dd',value));
      get('facts').append(pair);
    }
    for (const [label,value] of [['OBSERVATION',report.symptom],['ACTION TAKEN',report.action],['CONTEXT',report.context]]) {
      if (value) get('notes').append(node('small',label),node('p',value));
    }
  }
  function chooseView(next) {
    if(view==='aircraft'&&next!=='aircraft'){aircraftGeneration++;replayId=null;}
    view = next;
    eventDraft=null;
    showEditor = false;
    if(next==='events')setFilter('');
    for (const button of app.querySelectorAll('[data-view]')) button.setAttribute('aria-pressed',String(button.dataset.view === view));
  }
  function syncObservation() {
    inputs.symptom.required = inputs.failure.value === 'UNKNOWN';
    get('custom-field').hidden = !inputs.symptom.required;
    get('note-label').textContent = inputs.symptom.required ? 'OBSERVATION · REQUIRED' : 'OBSERVATION · OPTIONAL';
    inputs.symptom.setCustomValidity('');
  }
  function startReport() {
    if(!recording.canLog()){get('message').textContent='F5 RECORDING OFF';editing=false;showEditor=false;render();return;}
    eventDraft=null;
    editingReport = null;
    get('editor-title').textContent = 'NEW FAILURE REPORT';
    form.reset();
    draftFlight = flight;
    inputs.time.value = new Date().toISOString().slice(11,16);
    postFlight(false);
    updateFields();
    editing = true;
    showEditor = true;
    get('message').textContent = '';
    syncObservation();
    render();
  }
  get('new').addEventListener('click', () => {
    if(view==='aircraft')chooseView('flight');
    startReport();
    get('phase-key').focus();
  });
  get('edit').addEventListener('click', () => {
    editingReport = records.find(record => record.key === selected);
    if(isOperationalEvent(editingReport)){startOperationalEvent(editingReport);return;}
    get('editor-title').textContent = 'EDIT FAILURE REPORT';
    for (const key of ['phase','time','symptom','action','outcome','context']) inputs[key].value = editingReport[key] ?? '';
    inputs.failure.value = editingReport.catalogFailure ?? editingReport.failure;
    if (!inputs.failure.value) inputs.failure.value = 'UNKNOWN';
    inputs.customFailure.value = editingReport.customFailure ?? '';
    postFlight(false);
    updateFields();
    editing = true;
    showEditor = true;
    syncObservation();
    render();
    get('phase-key').focus();
  });
  get('cancel').addEventListener('click', () => { editing = false; render(); get('new').focus(); });
  inputs.symptom.addEventListener('input', () => inputs.symptom.setCustomValidity(''));
  form.addEventListener('submit', event => event.preventDefault());
  get('save').addEventListener('click', () => {
    if(!editingReport&&!recording.canLog()){get('message').textContent='F5 RECORDING OFF';return;}
    if (!editingReport && draftFlight.tail==='—') {
      if (flight.tail!=='—') get('message').textContent = 'START NEW REPORT TO USE '+flight.tail;
      else get('message').textContent = 'IMPORT AN OFP WITH AIRCRAFT REGISTRATION';
      return;
    }
    if (!inputs.phase.value || (!inputs.failure.value && !inputs.symptom.value.trim())) {
      get('message').textContent = 'ENTER PHASE AND FAILURE OR OBSERVATION';
      return;
    }
    if (!form.reportValidity()) return;
    if (inputs.symptom.required && !inputs.symptom.value.trim()) {
      inputs.symptom.setCustomValidity('Describe the observed symptom.');
      inputs.symptom.reportValidity();
      return;
    }
    const values = Object.fromEntries(new FormData(form));
    values.failure ||= 'UNKNOWN';
    const original = editingReport ?? {...draftFlight, date:new Date().toISOString().slice(0,10),
      key:globalThis.crypto.randomUUID(), status:'OPEN'};
    const customFailure = values.failure === 'UNKNOWN' ? values.customFailure.trim() : '';
    let report = {...original,...values, customFailure, catalogFailure: values.failure,
      failure: values.failure === 'UNKNOWN' ? customFailure || 'UNIDENTIFIED / OTHER' : values.failure};
    report.originalSymptom = original.originalSymptom ?? original.symptom ?? values.symptom;
    report.faultState = original.faultState ?? 'ACTIVE';
    report = appendLogEvent(report, editingReport
      ? original.catalogFailure !== report.catalogFailure && report.catalogFailure !== 'UNKNOWN' ? 'FAILURE IDENTIFIED' : 'REPORT UPDATED'
      : 'REPORT OPENED', editingReport ? report.failure : '');
    if (editingReport && (values.symptom !== original.symptom || values.context !== original.context || values.action !== original.action || values.outcome !== original.outcome)) {
      report = appendLogEvent(report, 'REPORT DETAILS', [values.symptom,values.context,values.action,values.outcome].filter(Boolean).join(' · '));
    }
    if (!syncState.available) {
      get('message').textContent = 'DATABASE UNAVAILABLE · REPORT NOT SAVED';
      return;
    }
    try { reportReceipt = sync.enqueue([report]); }
    catch {
      get('message').textContent = 'STORAGE UNAVAILABLE · REPORT NOT SAVED';
      return;
    }
    selected = report.key;
    editing = false;
    if (!editingReport) chooseView('flight');
    get('search').value = '';
    setFilter('');
    get('message').textContent = 'REPORT PENDING · AWAITING DATABASE';
    records = mergeLogbookReports(records, [report]);
    persist();
    render();
    syncNow();
    get('list').querySelector('button')?.focus();
  });
  get('resolve').addEventListener('click', () => {
    const current = records.find(report => report.key === selected);
    if (!current || isOperationalEvent(current)||current.status !== 'OPEN') return;
    commit([appendLogEvent({ ...current, status:'RESOLVED' }, 'REPORT CLOSED')]);
  });

  function commit(changes) {
    if (!syncState.available) {
      get('message').textContent = 'DATABASE UNAVAILABLE · CHANGES NOT SAVED';
      return false;
    }
    try { reportReceipt = sync.enqueue(changes); } catch {
      get('message').textContent = 'STORAGE UNAVAILABLE · CHANGES NOT SAVED';
      return false;
    }
    get('message').textContent = 'REPORT PENDING · AWAITING DATABASE';
    records = mergeLogbookReports(records, changes);
    persist();
    syncNow();
    render();
    return true;
  }

  function setFilter(value) {
    filter = value === 'ALL' ? '' : value;
    get('filter-key').textContent = '4=STATUS · ' + statusLabel(filter || 'ALL');
  }

  function updateFields() {
    get('phase-key').textContent = inputs.phase.value || 'SELECT PHASE';
    get('catalog-open').textContent = inputs.failure.value === 'UNKNOWN' ? 'UNIDENTIFIED / OTHER'
      : inputs.failure.value || 'SELECT FAILURE';
    get('outcome-key').textContent = inputs.outcome.value || 'UNRECORDED';
  }

  function postFlight(active) {
    get('report-page').hidden = active;
    get('postflight-page').hidden = !active;
  }
  get('postflight-open').addEventListener('click', () => { postFlight(true); inputs.context.focus(); });
  get('postflight-end').addEventListener('click', () => { postFlight(false); get('postflight-open').focus(); });
  form.addEventListener('keydown', event => {
    if (event.key !== 'F3' || get('postflight-page').hidden) return;
    event.preventDefault(); event.stopPropagation();
    get('postflight-end').click();
  });

  const catalogOptions = failureCatalog.map((value,index) => ({code:String(index+1).padStart(3,'0'),label:value,value}));
  function choice(id,title,options,apply,searchable=false) {
    const button = get(id);
    button.addEventListener('click', () => openOptions({title,options,apply,searchable,returnTo:button,content}));
  }
  get('history-tail').addEventListener('click',()=>{
    const tails=[...new Set([...aircraftTails(flight.tail,records,remoteTails),...(records.some(r=>!r.tail||r.tail==='—')?['—']:[])])].sort();
    openOptions({title:'AIRCRAFT HISTORY',returnTo:get('history-tail'),content,
      options:tails.map((tail,index)=>({ code:String(index+1),label:tail==='—'?'UNASSIGNED':tail,value:tail })),
      apply:tail=>{ historyTail=tail; render(); },
    });
  });
  get('assign-tail').addEventListener('click',()=>{
    const report=records.find(item=>item.key===selected);
    const tail=flight.tail;
    if (!report || (report.tail && report.tail!=='—') || tail==='—') return;
    openOptions({ title:'ASSIGN REPORT TO AIRCRAFT',returnTo:get('assign-tail'),content,
      options:[{code:'1',label:'CONFIRM '+tail,value:tail}],
      apply:value=>{ historyTail=value; commit([appendLogEvent({...report,tail:value},'AIRCRAFT ASSIGNED',value)]); },
    });
  });
  choice('phase-key','FLIGHT PHASE',numberedOptions(['PREFLIGHT','TAXI','TAKEOFF','CLIMB','CRUISE','DESCENT','APPROACH','LANDING']),
    value=>{inputs.phase.value=value;updateFields();});
  choice('catalog-open','FAILURE CATALOG',catalogOptions,
    value=>{inputs.failure.value=value;syncObservation();updateFields();},true);
  choice('outcome-key','FLIGHT OUTCOME',numberedOptions(['UNRECORDED','CONTINUED','RETURNED','DIVERTED','ABORTED']),
    value=>{inputs.outcome.value=value==='UNRECORDED'?'':value;updateFields();});
  choice('filter-key','REPORT STATUS',numberedOptions(['ALL','OPEN','CLOSED']),value=>{setFilter(value==='CLOSED'?'RESOLVED':value);render();});
  choice('event-key','FAULT STATE',numberedOptions(['ACTIVE','INTERMITTENT','CLEARED']),value=>{
    const report=records.find(item=>item.key===selected);
    if (report&&!isOperationalEvent(report)) commit([appendLogEvent({...report,faultState:value},'FAULT STATE',value)]);
  });

  get('link').addEventListener('click', () => {
    const current = records.find(report => report.key === selected);
    if (!current) return;
    if(isOperationalEvent(current))return;
    const candidates = records.filter(report => !isOperationalEvent(report)&&report.key !== current.key && report.id === current.id && report.tail===current.tail);
    if (!candidates.length) { get('message').textContent = 'NO OTHER REPORTS FOR THIS FLIGHT'; return; }
    const options = candidates.map((report,index)=>({code:String(index+1),label:report.time+'Z · '+report.failure,value:report.key}));
    openOptions({title:'LINK INCIDENT',options,returnTo:get('link'),content,apply:key=>{
      const related = records.find(report=>report.key===key);
      const incident = related.incident || current.incident || crypto.randomUUID();
      const group = records.filter(report=>!isOperationalEvent(report)&&report.tail===current.tail && (report.key===current.key || report.key===related.key
        || (current.incident && report.incident===current.incident)));
      commit(group.filter(report=>report.incident!==incident)
        .map(report=>appendLogEvent({...report,incident},'INCIDENT LINKED',report.key===current.key?related.failure:current.failure)));
    }});
  });

  // Read-only aircraft records. F6 remains the sole source of measured flight points.
  const duration=minutes=>minutes===null?'—':Math.floor(minutes/60)+'H '+String(minutes%60).padStart(2,'0')+'M';
  const fuel=value=>Number.isFinite(value)?Math.round(units.display(value,'weight'))+' '+units.label('weight').toUpperCase():'—';
  function facts(target,items){
    target.replaceChildren(...items.map(([label,value])=>{
      const pair=node('div','');pair.append(node('dt',label),node('dd',String(value)));return pair;
    }));
  }
  function replayPanel(entry){
    const panel=node('section','');
    panel.append(node('h2','FLIGHT REPLAY · '+aircraftTail),node('small','READ-ONLY RECORD RECONSTRUCTION · NOT TELEMETRY'));
    const replay=buildFlightReplay(entry,aircraftTail,records);
    if(!replay)return panel;
    panel.append(node('p',replay.aligned
      ?'UTC ALIGNMENT TO OFF · F6 POINT DATES NOT RECORDED · ORDER ESTIMATED'+(replay.complete?'':' · FLIGHT INCOMPLETE')
      :'NO VALID OFF-REFERENCED SEQUENCE · RECORDS SHOWN SEPARATELY'));
    const groups=[['PREFLIGHT · REPORTED',replay.preflight],['FLIGHT · UTC ORDER',replay.timeline],
      ['F6 POINTS · UNALIGNED',replay.unorderedPoints],['POSTFLIGHT · REPORTED',replay.postflight],
      ['UNPLACED RECORDS · CHECK TIME / PHASE',replay.unplaced]];
    for(const [heading,items] of groups){
      if(!items.length)continue;
      panel.append(node('h3',heading));
      const list=node('ol','');
      for(const item of items){
        const row=node('li','');
        if(item.kind==='POINT'){
          row.append(node('p',item.time+'Z · '+item.label+' · FOB '+fuel(item.fuel)),node('small',item.event?'F6 EVENT FLAG RECORDED':'F6 CONFIRMED POINT'));
        }else{
          const button=node('button',(item.date??'')+' '+item.time+'Z · '+item.kind+' · '+item.label);
          button.type='button';
          button.addEventListener('click',()=>{
            historyTail=aircraftTail;chooseView(item.kind==='EVENT'?'events':'history');selected=item.key;
            get('search').value='';setFilter('');render();
          });
          row.append(button,node('small',item.phase+' · '+item.status));
          if(item.description)row.append(node('p',item.description));
          if(item.action)row.append(node('p','ACTION · '+item.action));
        }
        list.append(row);
      }
      panel.append(list);
    }
    if(!replay.timeline.length&&!replay.preflight.length&&!replay.postflight.length&&!replay.unplaced.length&&!replay.unorderedPoints.length)
      panel.append(node('p','NO RECORDED POINTS OR EVENTS'));
    return panel;
  }

  function renderAircraft(){
    const tails=aircraftTails(flight.tail,records,remoteTails);
    get('aircraft-select').textContent='AIRCRAFT · '+(aircraftTail??'SELECT');
    get('aircraft-select').disabled=!tails.length;
    get('aircraft-failures').disabled=!aircraftTail;
    get('aircraft-events').disabled=!aircraftTail;
    get('aircraft-message').textContent=aircraftState||(!aircraftTail?'NO AIRCRAFT RECORDED':'');
    const summary=aircraftSummary(aircraftTail,flightRows,records);
    const available=aircraftState==='FLIGHT RECORDS LOADED';
    facts(get('aircraft-facts'),[
      ['AIRCRAFT',aircraftTail??'—'],
      ['COMPLETED FLIGHTS',available?summary.completed:'—'],
      ['LOGGED FLIGHT TIME',available?duration(summary.minutes)+(summary.timed<summary.completed?' · PARTIAL':''):'—'],
      ['LOGGED FUEL USED',available?fuel(summary.fuel)+(summary.fueled<summary.completed?' · PARTIAL':''):'—'],
      ['FAILURE REPORTS',aircraftTail?summary.reports:'—'],
      ['OPEN FAILURES',aircraftTail?summary.open:'—'],
      ['OPERATIONAL EVENTS',aircraftTail?summary.events:'—'],
      ['ACTIVE PERF FACTOR',available&&Number.isFinite(aircraftFactor)?(aircraftFactor>0?'+':'')+aircraftFactor.toFixed(1)+'%':'—']
    ]);
    get('aircraft-flights').replaceChildren();
    if(!available)return;
    const entries=[...summary.entries];
    const known=new Set(entries.map(e=>e.id));
    // Include F5-only flights without adding them to completed-flight or fuel totals.
    for(const report of records){
      if(report.tail!==aircraftTail||known.has(report.id))continue;
      const entry=flightRecord({flight:report.id,points:{}},aircraftTail);
      if(entry){entries.push(entry);known.add(entry.id);}
    }
    for(const entry of entries){
      const section=node('section','');
      section.className='log-detail';
      section.append(node('h2',entry.route+' · OFP '+entry.ofpDate),node('p',entry.complete?(entry.maintenanceEligible?'COMPLETED':'COMPLETED · EXCLUDED FROM F5 TOTALS'):Object.keys(entry.points).length?'INCOMPLETE':'F5 RECORDS ONLY · NO F6 POINTS'));
      const details=node('dl','');
      const own=records.filter(r=>r.tail===aircraftTail&&r.id===entry.id);
      const readouts=[];
      for(const [key,label] of [['off','OFF'],['toc','TOC'],['tod','TOD'],['on','ON']]){
        const point=entry.points[key];
        readouts.push([label,point?point.utc+'Z · '+fuel(point.fuel):'—']);
      }
      facts(details,[...readouts,['FLIGHT TIME',duration(entry.minutes)],['FUEL USED',fuel(entry.fuel)],['FAILURE REPORTS',own.filter(r=>!isOperationalEvent(r)).length],['EVENTS',own.filter(isOperationalEvent).length]]);
      section.append(details);
      const replay=node('button',replayId===entry.id?'CLOSE REPLAY':'FLIGHT REPLAY');
      replay.type='button';replay.setAttribute('aria-expanded',String(replayId===entry.id));
      replay.addEventListener('click',()=>{replayId=replayId===entry.id?null:entry.id;renderAircraft();});
      section.append(replay);
      if(replayId===entry.id)section.append(replayPanel(entry));
      for(const report of own){
        const button=node('button',report.date+' '+report.time+'Z · '+report.failure);
        button.type='button';
        button.addEventListener('click',()=>{
          historyTail=aircraftTail;chooseView(isOperationalEvent(report)?'events':'history');selected=report.key;get('search').value='';setFilter('');render();
        });
        section.append(button);
      }
      get('aircraft-flights').append(section);
    }
    if(!entries.length)get('aircraft-flights').append(node('p','NO FLIGHT RECORDS FOR THIS AIRCRAFT'));
  }
  async function loadAircraft(refreshDirectory=true){
    const generation=++aircraftGeneration;
    flightRows=[];aircraftFactor=null;aircraftState='LOADING FLIGHT RECORDS';renderAircraft();
    try{
      if(refreshDirectory){
        const directory=await sync.performance('aircraft-list',{tail:'DIRECTORY'});
        if(generation!==aircraftGeneration||view!=='aircraft')return;
        if(!directory){remoteTails=[];aircraftState='LINK PRIVATE LOGBOOK IN SYNC';renderAircraft();return;}
        if(!Array.isArray(directory.tails))throw new Error('REQUEST FAILED');
        remoteTails=directory.tails;
      }
      const tails=aircraftTails(flight.tail,records,remoteTails);
      if(!tails.includes(aircraftTail))aircraftTail=tails.includes(flight.tail)?flight.tail:tails[0];
      if(!aircraftTail){aircraftState='NO AIRCRAFT RECORDED';renderAircraft();return;}
      const tail=aircraftTail;
      let all=[],factor;
      for(let offset=0;;offset+=100){
        const data=await sync.performance('aircraft-flights',{tail,offset});
        if(generation!==aircraftGeneration||view!=='aircraft'||aircraftTail!==tail)return;
        if(!data){aircraftState='LINK PRIVATE LOGBOOK IN SYNC';renderAircraft();return;}
        if(!Array.isArray(data.flights))throw new Error('REQUEST FAILED');
        if(offset===0)factor=Number(data.factor);
        all=all.concat(data.flights);
        if(data.flights.length<100)break;
      }
      flightRows=all;aircraftFactor=factor;aircraftState='FLIGHT RECORDS LOADED';renderAircraft();
    }catch(error){
      if(generation!==aircraftGeneration||view!=='aircraft')return;
      flightRows=[];aircraftFactor=null;aircraftState='AIRCRAFT RECORDS UNAVAILABLE';renderAircraft();operationError(error);
    }
  }
  get('aircraft').addEventListener('click',()=>{
    if(!get('catalog').hidden)get('catalog-back').click();
    for(const page of ['sync-page','note-page','export-page'])switchPage(page,false);
    chooseView('aircraft');
    aircraftTail=flight.tail!=='—'?flight.tail:aircraftTail;
    render();loadAircraft();
  });
  get('aircraft-select').addEventListener('click',()=>{
    const tails=aircraftTails(flight.tail,records,remoteTails);
    openOptions({title:'AIRCRAFT DIRECTORY',returnTo:get('aircraft-select'),content,
      options:tails.map((tail,index)=>({code:String(index+1),label:tail,value:tail})),
      apply:tail=>{replayId=null;aircraftTail=tail;loadAircraft(false);}
    });
  });
  get('aircraft-refresh').addEventListener('click',()=>{syncNow();loadAircraft();});
  get('aircraft-failures').addEventListener('click',()=>{
    historyTail=aircraftTail;chooseView('history');get('search').value='';setFilter('');render();
  });
  get('aircraft-events').addEventListener('click',()=>{
    historyTail=aircraftTail;chooseView('events');get('search').value='';render();syncNow();
  });
  get('aircraft-back').addEventListener('click',()=>{chooseView('flight');render();});

  // Operational entries share the existing private logbook queue and audit timeline.
  function startOperationalEvent(original=null){
    if(!original&&!recording.canLog()){get('message').textContent='F5 RECORDING OFF';return;}
    const target=original??flight;
    if(!eventFlightValid(target)){get('message').textContent='IMPORT AN OFP WITH AIRCRAFT REGISTRATION';return;}
    if(!original)chooseView('flight');
    editing=false;showEditor=false;editingReport=null;
    eventDraft={target:{id:target.id,tail:target.tail,route:target.route},original};
    const now=new Date().toISOString();
    eventCategory=original?.eventCategory??'';
    eventPhase=original?.phase??'';
    get('event-title').textContent=original?'EDIT OPERATIONAL EVENT':'NEW OPERATIONAL EVENT';
    get('event-aircraft').textContent=target.tail+' · '+target.route;
    get('event-category').textContent=eventCategory||'SELECT CATEGORY';
    get('event-phase').textContent=eventPhase||'SELECT PHASE';
    get('event-date').value=original?.date??now.slice(0,10);
    get('event-time').value=original?.time??now.slice(11,16);
    get('event-description').value=original?.symptom??'';
    get('event-action').value=original?.action??'';
    get('message').textContent='';
    render();
  }
  get('log-event').addEventListener('click',()=>{
    if(!get('catalog').hidden)get('catalog-back').click();
    for(const page of ['sync-page','note-page','export-page'])switchPage(page,false);
    startOperationalEvent();
  });
  choice('event-category','EVENT CATEGORY',numberedOptions(eventCategories),
    value=>{eventCategory=value;get('event-category').textContent=value;});
  choice('event-phase','EVENT PHASE',numberedOptions(eventPhases),
    value=>{eventPhase=value;get('event-phase').textContent=value;});
  get('event-cancel').addEventListener('click',()=>{eventDraft=null;get('message').textContent='';render();});
  get('event-save').addEventListener('click',()=>{
    if(!eventDraft)return;
    const {target,original}=eventDraft;
    if(!original&&!recording.canLog()){get('message').textContent='F5 RECORDING OFF';return;}
    if(!original&&(target.id!==flight.id||target.tail!==flight.tail)){
      get('message').textContent='START NEW REPORT TO USE '+flight.tail;return;
    }
    if(original&&!records.some(r=>r.key===original.key&&r.tail===original.tail&&r.updatedAt===original.updatedAt)){
      get('message').textContent='EVENT CHANGED · REOPEN HISTORY';return;
    }
    let entry;
    try{
      entry=operationalEventRecord(target,{eventCategory,phase:eventPhase,date:get('event-date').value.trim(),
        time:get('event-time').value.trim(),symptom:get('event-description').value,action:get('event-action').value},original?.key??crypto.randomUUID());
    }catch(error){operationError(error);return;}
    const prior=original??entry;
    entry=appendLogEvent({...prior,...entry,originalSymptom:prior.originalSymptom??prior.symptom},
      original?'EVENT UPDATED':'EVENT RECORDED',original?[entry.date,entry.time+'Z',entry.eventCategory,entry.phase,entry.symptom,entry.action].join(' · '):'');
    if(!commit([entry]))return;
    eventDraft=null;
    if(original){historyTail=entry.tail;chooseView('events');}
    else chooseView('flight');
    selected=entry.key;setFilter('');get('search').value='';render();
  });

  const mainCommand = app.querySelector('.sl-command');
  function switchPage(target, visible, focus) {
    get(target).hidden = !visible;
    content.hidden = visible;
    mainCommand.hidden = visible;
    if (focus) get(focus).focus();
  }
  let maintenanceAlertSequence=0;
  async function refreshMaintenanceAttention(){
    const token=++maintenanceAlertSequence,tail=flight.tail;
    const target=get('maintenance-status'),context=sync.performanceContext();
    if(!context.book||!(/^[A-Z0-9][A-Z0-9-]{0,15}$/).test(tail)){target.dataset.alertCode='';target.textContent='';return;}
    let message='';
    try{
      const result=await sync.maintenance('status',{tail});
      if(token!==maintenanceAlertSequence||flight.tail!==tail||sync.performanceContext().book!==context.book)return;
      message=maintenanceAttention(result,new Date().toISOString().slice(0,10));
    }catch{
      if(token!==maintenanceAlertSequence||flight.tail!==tail||sync.performanceContext().book!==context.book)return;
      message='MAINTENANCE STATUS UNAVAILABLE';
    }
    target.dataset.alertCode=message;target.textContent=message?message+' · '+tail:'';
  }
  const maintenance=createMaintenanceView(get('maintenance-content'),sync.maintenance, sync.performanceContext,refreshMaintenanceAttention);
  async function performanceWithMaintenance(action,values){
    const result=await sync.performance(action,recording.payload(action,values));
    if(['phase-set','phase-correct'].includes(action))void refreshMaintenanceAttention();
    return result;
  }
  function closeMaintenance(){
    maintenance.close();
    get('maintenance-page').hidden=true;
  }
  get('maintenance').addEventListener('click',()=>{
    if(!get('catalog').hidden)get('catalog-back').click();
    for(const page of ['sync-page','note-page','export-page'])switchPage(page,false);
    switchPage('maintenance-page',true,'maintenance-back');
    maintenance.open(flight.tail);
  });
  get('maintenance-back').addEventListener('click',()=>{
    closeMaintenance();switchPage('maintenance-page',false,'maintenance');
  });
  get('maintenance-page').addEventListener('keydown',event=>{
    if(event.key==='F3'){event.preventDefault();event.stopPropagation();get('maintenance-back').click();}
  });
  // Any other F5 navigation dismisses the maintenance view and invalidates pending reads.
  app.addEventListener('click',event=>{
    const button=event.target.closest('button');
    if(!get('maintenance-page').hidden&&button&&!get('maintenance-page').contains(button)&&button!==get('maintenance')){
      closeMaintenance();content.hidden=false;mainCommand.hidden=false;
    }
  },true);
  get('note-key').addEventListener('click',()=>{get('note-input').value='';switchPage('note-page',true,'note-input');});
  get('note-back').addEventListener('click',()=>switchPage('note-page',false,'note-key'));
  get('note-save').addEventListener('click',()=>{
    const report=records.find(item=>item.key===selected);
    const note=get('note-input').value.trim();
    if (!report || !note) {get('message').textContent='ENTER AN OBSERVATION';return;}
    if (!commit([appendLogEvent(report,'OBSERVATION',note)])) return;
    switchPage('note-page',false,'note-key');
  });

  get('open-items').addEventListener('click',()=>{chooseView('open');setFilter('');render();});
  get('sync').addEventListener('click',()=>{
    sync.notify();
    switchPage('sync-page',true,'sync-back');
    refreshDevices();
    syncNow();
  });
  get('empty-history').addEventListener('click',()=>app.querySelector('nav [data-view=history]').click());
  get('sync-back').addEventListener('click',()=>switchPage('sync-page',false,'sync'));
  async function syncAction(id,action) {
    const button=get(id);
    if(button.disabled)return;
    button.disabled=true;
    try { await action(); } catch(error) { operationError(error); }
    finally { sync.notify(); }
  }
  let checkingDevices = false;
  async function refreshDevices() {
    if (checkingDevices || get('sync-page').hidden || app.hidden) return;
    checkingDevices = true;
    const wasPaired = syncState.paired;
    try {
      await sync.refreshPairing();
      if (!wasPaired && syncState.paired) await syncNow();
    } catch (error) {
      operationError(error);
    } finally {
      checkingDevices = false;
    }
  }
  setInterval(refreshDevices, 2500);
  get('legacy-toggle').addEventListener('click',()=>{
    get('legacy').hidden = !get('legacy').hidden;
  });
  get('create-book').addEventListener('click',()=>syncAction('create-book',async()=>{
    await sync.startBook();
    get('message').textContent = 'PRIVATE LOGBOOK CREATED · IMPORT LOCAL REPORTS IF NEEDED';
    await syncNow();
  }));
  get('recovery-done').addEventListener('click',()=>sync.acknowledgeRecovery());
  get('generate').addEventListener('click',()=>syncAction('generate',()=>sync.managePairing('generate')));
  get('claim').addEventListener('click',()=>syncAction('claim',async()=>{
    await sync.claim(get('pair-code').value);
    get('pair-code').value = '';
  }));
  get('recover').addEventListener('click',()=>syncAction('recover',async()=>{
    await sync.recoverBook(get('recovery').value);
    get('recovery').value = '';
    await syncNow();
  }));
  for (const action of ['approve','deny']) {
    get(action).addEventListener('click',()=>syncAction(action,()=>
      sync.managePairing(action,{ challenge:syncState.pairing.challenge })));
  }
  async function revokeDevice(device) {
    if (get('device-list').dataset.confirm !== device) {
      get('device-list').dataset.confirm = device;
      get('message').textContent = 'SELECT REVOKE AGAIN TO CONFIRM';
      return;
    }
    delete get('device-list').dataset.confirm;
    try { await sync.managePairing('revoke',{device}); }
    catch (error) { operationError(error); }
  }
  get('send').addEventListener('click',()=>syncAction('send',async()=>{
    if (!get('email').value || !get('email').checkValidity()) throw new Error('INVALID EMAIL');
    await sync.sendCode(get('email').value.trim());
    get('message').textContent='CHECK EMAIL · PASTE CODE OR COPY SIGN-IN LINK';
  }));
  get('verify').addEventListener('click',()=>syncAction('verify',async()=>{
    const code=get('code').value;
    if (!code.trim()) throw new Error('INVALID CODE OR LINK');
    get('code').value='';
    await sync.signIn(get('email').value.trim(),code);
    get('message').textContent='SIGNED IN';
    await syncNow();
  }));
  get('refresh').addEventListener('click',()=>syncAction('refresh',syncNow));
  const masterDialog = get('master-dialog');
  const masterConfirm = get('master-confirm');
  let masterAction, masterContext;
  for (const [action,buttonId,title,description] of [
    ['master-reset','master-reset','MASTER RESET F5','Permanently delete all F5 failure reports and operational events for EVERY AIRCRAFT in this private logbook. F6 flight points, samples and factors remain. This cannot be undone.'],
    ['master-reset-all','master-reset-all','FULL F5/F6 DATA RESET','Permanently delete all F5 reports and events AND all F6 flight records, cruise samples and PERF FACTOR history for EVERY AIRCRAFT in this private logbook. Maintenance history remains; its hour baseline requires reconciliation after the reset. Linked devices and EFB settings remain. This cannot be undone.'],
    ['master-unlink','master-unlink','MASTER UNLINK','Disconnect every device, including this one. Saved reports remain in the private logbook. Keep the recovery key to regain access.'],
  ]) {
    get(buttonId).addEventListener('click', () => {
      masterAction = action;
      masterContext=sync.resetContext();
      get('master-title').textContent = title;
      get('master-copy').textContent = description;
      masterConfirm.textContent = 'CONFIRM ' + title;
      masterDialog.showModal();
    });
  }
  get('master-cancel').addEventListener('click', () => masterDialog.close());
  masterDialog.addEventListener('cancel',event=>{if(masterConfirm.disabled)event.preventDefault();});
  masterConfirm.addEventListener('click', async () => {
    if(masterConfirm.disabled)return;
    const action = masterAction, context=masterContext;
    masterConfirm.disabled = true;
    get('master-cancel').disabled=true;
    try {
      await sync.masterControl(action,context);
      masterDialog.close();
      get('message').textContent = action==='master-reset-all'?'FULL F5/F6 RESET COMPLETE':action === 'master-reset' ? 'LOGBOOK RESET COMPLETE' : 'ALL DEVICES UNLINKED';
    } catch (error) {
      masterDialog.close();
      operationError(error);
    } finally {
      masterConfirm.disabled = false;
      get('master-cancel').disabled=false;
    }
  });

  get('import').addEventListener('click',()=>syncAction('import',async()=>{
    const local = localReports();
    if(!local.length){get('message').textContent='NO LOCAL REPORTS TO IMPORT';return;}
    sync.enqueue(local);
    await syncNow();
  }));
  get('signout').addEventListener('click',()=>syncAction('signout',async()=>{
    await sync.signOut();
    get('message').textContent='SIGNED OUT';
  }));
  function download(name,text,type) {
    try {
      const url=URL.createObjectURL(new Blob([text],{type}));
      const link=document.createElement('a');
      link.href=url;link.download=name;link.click();
      setTimeout(()=>URL.revokeObjectURL(url),1000);
    } catch {
      get('message').textContent='EXPORT FAILED';
    }
  }
  get('export').addEventListener('click',()=>switchPage('export-page',true,'export-flight'));
  get('export-back').addEventListener('click',()=>switchPage('export-page',false,'export'));
  get('export-flight').addEventListener('click',()=>{
    const reports=records.filter(report=>report.id===flight.id&&report.tail===flight.tail);
    if(!reports.length){get('message').textContent='NO REPORTS FOR THIS FLIGHT';return;}
    const lines=reports.flatMap(report=>[
      `${report.date} ${report.time}Z · ${report.phase} · ${report.failure} · ${isOperationalEvent(report)?'RECORDED':report.status}`,
      report.originalSymptom ?? report.symptom ?? '',
      ...(isOperationalEvent(report)?[report.symptom,report.action].filter(Boolean):[]),
      ...(report.timeline ?? []).map(event=>event.at+' · '+event.kind+' · '+event.note),
      '',
    ]);
    download('starship-flight-report.txt',[flight.tail+' · '+flight.route,'',...lines].join('\n'),'text/plain');
  });
  get('backup').addEventListener('click',()=>download('starship-logbook.json',JSON.stringify({version:1,reports:records},null,2),'application/json'));
  get('restore').addEventListener('click',()=>get('backup-file').click());
  get('backup-file').addEventListener('change',async()=>{
    const file=get('backup-file').files[0];
    get('backup-file').value='';
    if(!file)return;
    try {
      if(file.size>5_000_000) throw new Error();
      const backup=JSON.parse(await file.text());
      if(backup.version!==1 || !Array.isArray(backup.reports) || !backup.reports.every(validLogbookReport)) throw new Error();
      commit(backup.reports);
    } catch {get('message').textContent='INVALID BACKUP';}
  });
  for (const [panel,back] of [['sync-page','sync-back'],['note-page','note-back'],['export-page','export-back']]) {
    get(panel).addEventListener('keydown',event=>{
      if(event.key!=='F3')return;
      event.preventDefault();event.stopPropagation();get(back).click();
    });
  }
  const command=get('main-command');
  function executeMain() {
    const controls = {'1':get('new'),'2':app.querySelector('[data-view=flight]'),'3':app.querySelector('[data-view=history]'),
      '4':view==='events'?null:get('filter-key'),'5':get('open-items'),'6':get('aircraft'),'7':get('sync'),'8':get('export'),'9':get('log-event'),'10':app.querySelector('[data-view=events]'),'11':get('maintenance'),'12':get('flight-records')};
    const code=command.value.trim();
    if(!Object.hasOwn(controls,code)||!controls[code]){get('message').textContent='INVALID OPTION';return;}
    command.value='';controls[code].click();
  }
  command.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();executeMain();}});
  get('main-enter').addEventListener('click',executeMain);
  window.addEventListener('online',syncNow);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)syncNow();});
  setInterval(syncNow,30000);
  setInterval(refreshMaintenanceAttention,30000);
  window.addEventListener('online',refreshMaintenanceAttention);
  sync.notify();
  syncNow();
  get('list').addEventListener('click', event => {
    const button = event.target.closest('button[data-key]');
    if (!button) return;
    selected = button.dataset.key;
    eventDraft=null;
    editing = false;
    render();
    get('list').querySelector('[aria-current="true"]').focus();
  });
  for (const button of app.querySelectorAll('[data-view]')) {
    button.addEventListener('click', () => {
      chooseView(button.dataset.view);
      render();
      if (view === 'history'||view==='events') syncNow();
    });
  }
  get('search').addEventListener('input', render);
  window.addEventListener('storage', event => {
    if (event.key !== storageKey) return;
    records = loadRecords();
    render();
  });
  render();

  function setFlight(data) {
    if(!get('maintenance-page').hidden){closeMaintenance();switchPage('maintenance-page',false);}
    historyTail=undefined;
    aircraftGeneration++;flightRows=[];aircraftFactor=null;aircraftState='';replayId=null;
    flight = data ? {
      id: String(data.generatedAt ?? '') + '/' + data.origin + '/' + data.destination + '/' + (data.registration ?? ''),
      tail: data.registration ?? '—', route: (data.originIata ?? '—') + ' → ' + (data.destinationIata ?? '—'),
    } : unlinked;
    get('flight').textContent = data ? flight.tail + ' · ' + flight.route : 'NO OFP IMPORTED';
    aircraftTail=data?.registration;
    render();
    if(view==='aircraft')loadAircraft();
    void refreshMaintenanceAttention();
  }
  function openReport() {
    closeMaintenance();switchPage('maintenance-page',false);
    syncNow();
    if (!get('catalog').hidden) get('catalog-back').click();
    for (const page of ['sync-page', 'note-page', 'export-page']) switchPage(page, false);
    if(eventDraft){render();return;}
    chooseView('flight');
    if (!editing || editingReport) startReport();
    else {
      showEditor = true;
      postFlight(false);
      render();
    }
  }

  recording.subscribe(()=>{get('new').disabled=!recording.canLog();get('log-event').disabled=!recording.canLog();});
  get('new').disabled=!recording.canLog();get('log-event').disabled=!recording.canLog();
  return { setFlight, openReport, performance:performanceWithMaintenance, waypoints:sync.waypoints, historical:sync.historical, historicalList:sync.historicalList, performanceContext:sync.performanceContext, unitChanged:()=>{if(view==='aircraft')renderAircraft();} };
}
