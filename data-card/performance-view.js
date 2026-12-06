import { calculateSample, FACTOR_LIMIT, suggestFactor, TOLERANCE } from './perf-model.js';

const number = text => text.trim() ? Number(text.replace(',','.')) : NaN;
const rounded = x => Math.round(x);
export const formatFactor = (x = 0) => (x > 0 ? '+' : '') + x.toFixed(1) + '%';
const make = (tag, text) => Object.assign(document.createElement(tag), { textContent:text });

export function createPerformanceView(root, request, onFactor) {
  const find = selector => root.querySelector(selector);
  const get = id => find('#perf-' + id);
  const fields = [...root.querySelectorAll('input[name]')];
  const active = new Map();
  let flight, draftFlight, snapshot, draftId, pendingSample, saved, stable = false, ice = 'off';
  let page = 'start', sample, rows = [], suggestion, generation = 0, busy = false, committed = false;
  const pendingKey = 'starship.efb.performance.pending.v1';
  try {
    const retained = JSON.parse(localStorage.getItem(pendingKey) ?? 'null');
    if (retained?.id && retained.sample?.tail && Number.isFinite(retained.sample.zfw)) {
      pendingSample = retained.sample;
      draftId = retained.id;
      draftFlight = { id:pendingSample.flight, tail:pendingSample.tail, zfw:pendingSample.zfw, route:pendingSample.route };
      committed = true;
      for (const field of fields) { field.value = pendingSample[field.name] ?? ''; field.readOnly = true; }
      stable = pendingSample.stable; ice = pendingSample.antiIce; page = 'review';
      updateToggles();
    }
  } catch { /* The existing report stays available in the database. */ }
  const status = text => { get('message').textContent = text; };

  function draft() {
    draftFlight = flight;
    try { localStorage.removeItem(pendingKey); } catch {}
    snapshot = active.get(draftFlight?.tail);
    draftId = crypto.randomUUID();
    fields.forEach(field => { field.value = field.defaultValue; });
    if (draftFlight?.level) find('[name=level]').value = draftFlight.level;
    stable = false; ice = 'off'; saved = false; sample = null; pendingSample = null;
    get('new').hidden = false;
    for (const field of fields) field.readOnly = false;
    updateToggles();
  }

  function updateToggles() {
    for (const item of root.querySelectorAll('[data-perf-ice]')) {
      item.setAttribute('aria-pressed',String(item.dataset.perfIce === ice));
    }
    get('stable').setAttribute('aria-pressed',String(stable));
    get('stable').textContent = 'CONDITIONS UNCHANGED · ' + (stable ? 'YES' : 'NO');
  }

  function applyState(tail, data) {
    active.set(tail,{ factor:Number(data?.factor ?? 0), revision:data?.revision ?? 0 });
    onFactor();
  }

  async function load(history = false) {
    const tail = flight?.tail;
    const token = ++generation;
    if (!tail) { if (history) renderHistory(); return; }
    try {
      const data = await request('read',{ tail });
      if (token !== generation) return;
      applyState(tail,data);
      if (!history) return;
      rows = data?.rows ?? [];
      while (rows.length && rows.length % 100 === 0) {
        const next = await request('read',{ tail,offset:rows.length });
        if (token !== generation || !next?.rows.length) break;
        rows = rows.concat(next.rows);
      }
      if (token === generation) renderHistory();
    } catch (error) {
      if (token === generation && !root.hidden) status(error.message.toUpperCase());
    }
  }

  function readouts(data, details = false) {
    const readings = [
      ['OBSERVED DEVIATION',formatFactor(data.deviation)],['ACTIVE FACTOR AT CAPTURE',formatFactor(data.factor)],
      ['ELAPSED',data.minutes + ' min'],['FUEL USED',rounded(data.actual) + ' lb'],
      ['MNOP REFERENCE',rounded(data.baseBurn) + ' lb'],['F2 PREDICTION',rounded(data.predicted) + ' lb'],
      ['RESIDUAL',formatFactor(data.residual)]
    ];
    if (details) readings.push(['START · UTC / FOB',data.start+'Z · '+data.startFuel+' lb'],
      ['END · UTC / FOB',data.end+'Z · '+data.endFuel+' lb'],['CRUISE','FL'+data.level+' · ISA '+data.isa+' °C'],
      ['POWER',data.rpm+' RPM · '+data.torque+'%'],['ANTI-ICE',data.antiIce.toUpperCase()],
      ['REFERENCE BASIS',data.basis],['PROFILE',data.profile]);
    if (Number.isFinite(data.flowLeft)) readings.push(['L FUEL FLOW',data.flowLeft + ' lb/h']);
    if (Number.isFinite(data.flowRight)) readings.push(['R FUEL FLOW',data.flowRight + ' lb/h']);
    if ([data.flowLeft,data.flowRight].every(Number.isFinite)) readings.push(['TOTAL FUEL FLOW',data.flowLeft + data.flowRight + ' lb/h']);
    const list = document.createElement('dl');
    list.append(...readings.map(([label,value])=>{
      const row=document.createElement('div');
      row.append(make('dt',label),make('dd',value));
      return row;
    }));
    return list;
  }

  function review() {
    get('result').replaceChildren();
    get('save').disabled = true;
    try {
      if (!draftFlight?.tail || !Number.isFinite(draftFlight.zfw)) throw new Error('IMPORT A STARSHIP OFP WITH REGISTRATION AND ZFW');
      snapshot ??= active.get(draftFlight.tail);
      const values = Object.fromEntries(fields.map(field=>[field.name,
        ['start','end'].includes(field.name) ? field.value.trim() : number(field.value)]));
      for (const key of ['flowLeft','flowRight']) {
        if (!Number.isFinite(values[key])) delete values[key];
        else if (values[key]<0) throw new Error('CHECK FUEL FLOW');
      }
      sample = pendingSample ?? calculateSample({ ...values, antiIce:ice,stable, zfw:draftFlight.zfw,
        tail:draftFlight.tail, route:draftFlight.route, flight:draftFlight.id, factor:snapshot?.factor ?? 0,
        factorRevision:snapshot?.revision ?? 0 });
      const magnitude = Math.abs(sample.deviation);
      get('result').append(make('p',magnitude<=TOLERANCE ? 'WITHIN TOLERANCE'
        : magnitude<=FACTOR_LIMIT ? 'OUTSIDE TOLERANCE' : 'OUTSIDE APPLICATION LIMIT'),readouts(sample));
      get('save').disabled = busy || saved;
    } catch (error) { sample=null; get('result').append(make('p',error.message)); }
  }

  function renderHistory() {
    const history = get('history');
    history.replaceChildren();
    suggestion = suggestFactor(rows);
    const current = active.get(flight?.tail);
    get('suggestion').textContent = !flight?.tail ? 'IMPORT OFP TO SELECT AIRCRAFT'
      : 'ACTIVE '+formatFactor(current?.factor)+' · '+suggestion.count+' QUALIFIED FLIGHTS · '+
        (suggestion.factor===null ? 'NO FACTOR SUGGESTED' : 'SUGGESTED '+formatFactor(suggestion.factor));
    get('apply').hidden = busy || suggestion.factor===null || suggestion.factor===current?.factor;
    get('reset').hidden = busy || !current?.factor;
    const groups = new Map();
    for (const row of rows) {
      const key = row.sample.flight;
      if (!groups.has(key)) groups.set(key,[]);
      groups.get(key).push(row);
    }
    if (!groups.size && flight?.tail) history.append(make('p','NO SAMPLES FOR '+flight.tail));
    for (const items of groups.values()) {
      const section = make('section','');
      section.className = 'perf-flight';
      const initial = items[0];
      section.append(make('h3',initial.sample.route+' · '+initial.captured_at.slice(0,10)+' · '+items.length+' SAMPLE(S)'));
      for (const {sample:entry} of items) {
        const entryButton=make('button',entry.start+'–'+entry.end+'Z · '+formatFactor(entry.deviation));
        entryButton.type='button';
        entryButton.className='perf-sample';
        entryButton.setAttribute('aria-expanded','false');
        const details=readouts(entry,true);
        details.hidden=true;
        entryButton.addEventListener('click',()=>{
          details.hidden=!details.hidden;
          entryButton.setAttribute('aria-expanded',String(!details.hidden));
        });
        section.append(entryButton,details,document.createElement('br'));
      }
      history.append(section);
    }
  }

  function show(next) {
    page=next;
    for (const panel of root.querySelectorAll('[data-perf-screen]')) panel.hidden=panel.dataset.perfScreen!==next;
    for (const item of root.querySelectorAll('nav [data-perf-page]')) item.setAttribute('aria-pressed',String(item.dataset.perfPage===next));
    if (next==='review') review();
    if (next==='history') { rows=[]; renderHistory(); load(true); }
  }

  async function save() {
    if (!sample || saved || busy) return;
    busy=true; get('save').disabled=true;
    pendingSample ??= sample;
    try { localStorage.setItem(pendingKey,JSON.stringify({ id:draftId,sample:pendingSample })); }
    catch { /* Database writes remain available when local draft storage is full. */ }
    for (const field of fields) field.readOnly=true;
    status('SAVING TO DATABASE');
    try {
      const data=await request('save',{ tail:pendingSample.tail,id:draftId,sample:pendingSample });
      applyState(pendingSample.tail,data);
      saved=true;
      try { localStorage.removeItem(pendingKey); } catch {}
      get('new').hidden=false;
      status('SAMPLE SAVED TO DATABASE');
      if (page==='history') load(true);
    } catch (error) {
      status('SAVE FAILED · '+error.message.toUpperCase());
    } finally {
      busy=false; get('save').disabled=saved;
    }
  }

  async function setFactor(factor) {
    if (!flight?.tail || !Number.isFinite(factor) || busy) return;
    busy=true;
    const tail=flight.tail;
    try {
      const data=await request('factor',{ tail,percent:factor,revision:active.get(tail)?.revision ?? 0 });
      applyState(tail,data);
      status(tail+' · FACTOR SAVED TO DATABASE');
    } catch (error) { status(error.message.toUpperCase()); }
    finally { busy=false; if (page==='history') load(true); }
  }

  root.addEventListener('click',event=>{
    const item=event.target.closest('button');
    if (!item) return;
    if (item.dataset.perfPage) {
      if (!draftFlight) draft();
      if (item.dataset.perfPage!=='history') committed=true;
      show(item.dataset.perfPage);
    }
    if (item.dataset.perfIce && !pendingSample) { ice=item.dataset.perfIce; committed=true; updateToggles(); }
  });
  root.addEventListener('input',()=>{ committed=true; });
  get('stable').addEventListener('click',()=>{ if (!pendingSample) { stable=!stable; updateToggles(); } });
  get('save').addEventListener('click',save);
  get('new').hidden = false;
  get('new').addEventListener('click',()=>{ if (!busy) { draft(); committed=false; status(''); show('start'); } });
  get('apply').addEventListener('click',()=>setFactor(suggestion?.factor));
  get('reset').addEventListener('click',()=>setFactor(0));

  function setFlight(data) {
    flight=data?.registration ? { tail:data.registration, zfw:data.zeroFuelWeightLb,
      route:data.origin+' → '+data.destination, id:[data.generatedAt,data.origin,data.destination,data.registration].join('/'),
      level:data.cruise?.off?.primaryLevelFt / 100 } : null;
    if (!committed && !busy) draft();
    get('aircraft').textContent=flight ? flight.tail+' · '+flight.route : 'NO SIMBRIEF AIRCRAFT';
    if (draftFlight && draftFlight.id!==flight?.id && committed) status('DRAFT RETAINED · '+draftFlight.tail+' · '+draftFlight.route);
    return load(page==='history');
  }
  function open() { if (!draftFlight) draft(); show(page); }
  return { setFlight,open,factor:tail=>active.get(tail)?.factor ?? 0 };
}
