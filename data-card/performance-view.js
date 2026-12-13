import { createPerformancePhases, elapsedFrom, phaseSummary } from './performance-phases.js';
import { calculateSample, FACTOR_LIMIT, suggestFactor, TOLERANCE } from './perf-model.js';
import { createRcpCaptureGuard } from './rcp-capture-guard.js';

const number = text => text.trim() ? Number(text.replace(',','.')) : NaN;
const rounded = x => Math.round(x);
export const formatFactor = (x = 0) => (x > 0 ? '+' : '') + x.toFixed(1) + '%';
const make = (tag, text) => Object.assign(document.createElement(tag), { textContent:text });

export function createPerformanceView(root, request, onFactor, units, performanceContext = () => ({book:null,generation:0})) {
  const find = selector => root.querySelector(selector);
  const get = id => find('#perf-' + id);
  const fields = [...root.querySelectorAll('input[name]')];
  function weight(value, suffix='') {
    return Number.isFinite(value) ? rounded(units.display(value,'weight'))+' '+units.label('weight')+suffix : '—';
  }
  function writeSampleField(field,value) {
    if (field.dataset.inputUnit) units.write(field,value);
    else field.value=value ?? '';
  }
  const active = new Map();
  const captureGuard = createRcpCaptureGuard();
  const sampleInhibited=()=>captureGuard.blocked(flight?.id);
  const canCollectSample=()=>phases.canCollect()&&!sampleInhibited();
  let flight, draftFlight, snapshot, draftId, pendingSample, saved, stable = false, ice = 'off';
  let page = 'phases', sample, rows = [], phaseRows = [], suggestion, generation = 0, busy = false, committed = false;
  let resetReloadNeeded=false;
  const pendingKey = 'starship.efb.performance.pending.v1';
  try {
    const retained = JSON.parse(localStorage.getItem(pendingKey) ?? 'null');
    const context=performanceContext();
    const sameContext=retained?.context?retained.context.book===context.book&&retained.context.generation===context.generation:context.generation===0;
    if (sameContext && retained?.id && retained.sample?.tail && Number.isFinite(retained.sample.zfw)) {
      pendingSample = retained.sample;
      draftId = retained.id;
      draftFlight = { id:pendingSample.flight, tail:pendingSample.tail, zfw:pendingSample.zfw, route:pendingSample.route };
      committed = true;
      for (const field of fields) { writeSampleField(field,pendingSample[field.name]); field.readOnly = true; }
      stable = pendingSample.stable; ice = pendingSample.antiIce; page = 'review';
      updateToggles();
    } else if(retained) localStorage.removeItem(pendingKey);
  } catch { /* The existing report stays available in the database. */ }
  const status = (text, failed = false) => {
    get('message').toggleAttribute('data-operation-error', failed);
    get('message').textContent = text;
  };

  const cruisePages = ['start','end','review'];
  const phases = createPerformancePhases(root,request,{ units,weight,
    onChange:points=>{
      updateSampleAccess(!!points.toc&&!points.tod);
    },
    openSample:()=>show(sample && !saved ? 'review' : 'end'),
    hasDraft:()=>committed&&!saved&&draftFlight?.id===flight?.id,
    isSaving:()=>busy,
    discard:()=>{draft();committed=false;},
    pause:()=>show('phases'),
  });

  function updateSampleAccess(open=phases.canCollect()) {
    const inhibited=sampleInhibited();
    get('rcp-lock').hidden=!inhibited;
    for(const button of root.querySelectorAll('nav [data-perf-page]')){
      if(cruisePages.includes(button.dataset.perfPage))button.disabled=!open||inhibited;
    }
    if(inhibited)get('save').disabled=true;
    if((!open||inhibited)&&cruisePages.includes(page))show('phases');
  }
  function markRcpSelection(){
    // Do not discard an existing or in-flight MNOP sample.
    if(busy||(committed&&!saved&&draftFlight?.id===flight?.id))return false;
    captureGuard.mark(flight?.id);
    updateSampleAccess();
    return true;
  }
  window.addEventListener('storage',event=>{
    if(captureGuard.isStorageEvent(flight?.id,event))updateSampleAccess();
  });

  function draft() {
    draftFlight = flight;
    try { localStorage.removeItem(pendingKey); } catch {}
    snapshot = active.get(draftFlight?.tail);
    draftId = crypto.randomUUID();
    fields.forEach(field => { units.forget(field); field.value = field.defaultValue; });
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
      phaseRows = data?.flights ?? [];
      for(let offset=100; rows.length===offset || phaseRows.length===offset; offset+=100){
        const next=await request('read',{tail,offset});
        if(token!==generation||!next)break;
        rows=rows.concat(next.rows ?? []);
        phaseRows=phaseRows.concat(next.flights ?? []);
      }
      if (token === generation) renderHistory();
    } catch (error) {
      if (token === generation && !root.hidden) status(error.message.toUpperCase(), true);
    }
  }

  function readouts(data, details = false) {
    const readings = [
      ['OBSERVED DEVIATION',formatFactor(data.deviation)],['ACTIVE FACTOR AT CAPTURE',formatFactor(data.factor)],
      ['ELAPSED',data.minutes + ' min'],['FUEL USED',weight(data.actual)],
      ['MNOP REFERENCE',weight(data.baseBurn)],['F2 PREDICTION',weight(data.predicted)],
      ['RESIDUAL',formatFactor(data.residual)]
    ];
    if (details) readings.push(['START · UTC / FOB',data.start+'Z · '+weight(data.startFuel)],
      ['END · UTC / FOB',data.end+'Z · '+weight(data.endFuel)],['CRUISE','FL'+data.level+' · ISA '+data.isa+' °C'],
      ['POWER',data.rpm+' RPM · '+data.torque+'%'],['ANTI-ICE',data.antiIce.toUpperCase()],
      ['REFERENCE BASIS',data.basis],['PROFILE',data.profile]);
    if (Number.isFinite(data.flowLeft)) readings.push(['L FUEL FLOW',weight(data.flowLeft,'/h')]);
    if (Number.isFinite(data.flowRight)) readings.push(['R FUEL FLOW',weight(data.flowRight,'/h')]);
    if ([data.flowLeft,data.flowRight].every(Number.isFinite)) readings.push(['TOTAL FUEL FLOW',data.flowLeft + weight(data.flowRight,'/h')]);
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
      if (sampleInhibited()) throw new Error('RCP SELECTED · MNOP SAMPLE COLLECTION INHIBITED');
      if (!draftFlight?.tail || !Number.isFinite(draftFlight.zfw)) throw new Error('IMPORT A STARSHIP OFP WITH REGISTRATION AND ZFW');
      snapshot ??= active.get(draftFlight.tail);
      const values = Object.fromEntries(fields.map(field=>[field.name,
        ['start','end'].includes(field.name) ? field.value.trim() : field.dataset.inputUnit ? units.read(field) : number(field.value)]));
      for (const key of ['flowLeft','flowRight']) {
        if (!Number.isFinite(values[key])) delete values[key];
        else if (values[key]<0) throw new Error('CHECK FUEL FLOW');
      }
      sample = pendingSample ?? calculateSample({ ...values, antiIce:ice,stable, zfw:draftFlight.zfw,
        tail:draftFlight.tail, route:draftFlight.route, flight:draftFlight.id, factor:snapshot?.factor ?? 0,
        factorRevision:snapshot?.revision ?? 0 });
      const points=phases.points();
      if(!canCollectSample()||draftFlight.id!==flight?.id)throw new Error('CRUISE COLLECTION CLOSED FOR THIS FLIGHT');
      const start=elapsedFrom(points.off.utc,sample.start);
      const end=elapsedFrom(points.off.utc,sample.end);
      if(start<elapsedFrom(points.off.utc,points.toc.utc)||end<=start||end>720)
        throw new Error('SAMPLE MUST START AT OR AFTER TOC');
      const magnitude = Math.abs(sample.deviation);
      get('result').append(make('p',magnitude<=TOLERANCE ? 'WITHIN TOLERANCE'
        : magnitude<=FACTOR_LIMIT ? 'OUTSIDE TOLERANCE' : 'OUTSIDE APPLICATION LIMIT'),readouts(sample));
      get('save').disabled = busy || saved;
    } catch (error) { sample=null; get('result').append(make('p',error.message)); }
  }

  function renderHistory() {
    const history = get('history');
    history.replaceChildren();
    const phasesByFlight=new Map(phaseRows.map(row=>[row.flight,row]));
    suggestion = suggestFactor(rows.filter(({sample})=>{
      const points=phasesByFlight.get(sample.flight)?.points;
      return !sample.tocUtc || (!!points?.tod&&!points.tod.event);
    }));
    const current = active.get(flight?.tail);
    get('suggestion').textContent = !flight?.tail ? 'IMPORT OFP TO SELECT AIRCRAFT'
      : 'ACTIVE '+formatFactor(current?.factor)+' · '+suggestion.count+' QUALIFIED FLIGHTS · '+
        (suggestion.factor===null ? 'NO FACTOR SUGGESTED' : 'SUGGESTED '+formatFactor(suggestion.factor));
    get('apply').hidden = busy || suggestion.factor===null || suggestion.factor===current?.factor;
    get('reset').hidden = busy || !current?.factor;
    get('master-reset').hidden = !flight?.tail;
    get('master-reset').disabled = busy;
    const groups = new Map();
    for (const row of rows) {
      const key = row.sample.flight;
      if (!groups.has(key)) groups.set(key,[]);
      groups.get(key).push(row);
    }
    for(const record of phaseRows)if(!groups.has(record.flight))groups.set(record.flight,[]);
    if (!groups.size && flight?.tail) {
      const notice = make('p','NO SAMPLES FOR '+flight.tail);
      notice.dataset.alertCode = 'NO SAMPLES';
      history.append(notice);
    }
    for (const [id,items] of groups) {
      const section = make('section','');
      section.className = 'perf-flight';
      const initial = items[0];
      const [,origin,destination]=id.split('/');
      const date = initial?.captured_at?.slice(0,10) ?? new Date(Number(id.split('/')[0])*1000).toISOString().slice(0,10);
      section.append(make('h3',((id===flight?.id ? flight.route : (initial?.sample.route ?? phasesByFlight.get(id)?.reference?.route ?? origin+' → '+destination)))+' · '+date+' · '+items.length+' SAMPLE(S)'));
      const record=phasesByFlight.get(id);
      if(record){
        const phaseButton=make('button','FLIGHT POINTS');
        phaseButton.type='button';
        phaseButton.setAttribute('aria-expanded','false');
        const details=phaseSummary(record.points,record.reference,weight);
        const checkpoints=Object.entries(record.points).map(([key,p])=>key.toUpperCase()+' '+p.utc+'Z / '+weight(p.fuel));
        details.prepend(make('p',checkpoints.join(' · ')));
        details.hidden=true;
        phaseButton.addEventListener('click',()=>{details.hidden=!details.hidden;phaseButton.setAttribute('aria-expanded',String(!details.hidden));});
        section.append(phaseButton,details,document.createElement('br'));
      }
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
    if(cruisePages.includes(next)&&!canCollectSample()) next='phases';
    page=next;
    for (const panel of root.querySelectorAll('[data-perf-screen]')) panel.hidden=panel.dataset.perfScreen!==next;
    for (const item of root.querySelectorAll('nav [data-perf-page]')) item.setAttribute('aria-pressed',String(item.dataset.perfPage===next));
    if (next==='review') review();
    if (next==='history') { rows=[]; phaseRows=[]; renderHistory(); load(true); }
  }

  async function save() {
    if (!sample || saved || busy || !canCollectSample() || draftFlight?.id!==flight?.id) return;
    busy=true; get('save').disabled=true;
    pendingSample ??= sample;
    try { localStorage.setItem(pendingKey,JSON.stringify({ id:draftId,sample:pendingSample,context:performanceContext() })); }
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
      status('SAVE FAILED · '+error.message.toUpperCase(), true);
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
    } catch (error) { status(error.message.toUpperCase(), true); }
    finally { busy=false; if (page==='history') load(true); }
  }

  root.addEventListener('click',event=>{
    const item=event.target.closest('button');
    if (!item) return;
    if (item.dataset.perfPage) {
      const next=item.dataset.perfPage;
      if(cruisePages.includes(next)&&sampleInhibited()){updateSampleAccess();return;}
      if (cruisePages.includes(next)&&(!draftFlight || draftFlight.id!==flight?.id)) {
        if(committed&&!saved){ status('DRAFT BELONGS TO '+draftFlight.tail+' · '+draftFlight.route); return; }
        draft();
      }
      show(next);
    }
    if (item.dataset.perfIce && !pendingSample) { ice=item.dataset.perfIce; committed=true; updateToggles(); }
  });
  root.addEventListener('input',event=>{ if(fields.includes(event.target))committed=true; units.forget(event.target); });
  get('stable').addEventListener('click',()=>{ if (!pendingSample) { stable=!stable; updateToggles(); } });
  get('save').addEventListener('click',save);
  get('new').hidden = false;
  get('new').addEventListener('click',()=>{ if (!busy && !sampleInhibited()) { draft(); committed=false; status(''); show('start'); } });
  get('apply').addEventListener('click',()=>setFactor(suggestion?.factor));
  get('reset').addEventListener('click',()=>setFactor(0));

  const resetDialog = get('master-dialog');
  const resetConfirm = get('master-confirm');
  let resetTail;
  get('master-reset').addEventListener('click', () => {
    if (!flight?.tail || busy) return;
    resetTail = flight.tail;
    get('master-copy').textContent = 'Delete all saved PERF FACTOR revisions for ' + resetTail +
      '. Flight points and samples are retained.';
    resetDialog.showModal();
  });
  get('master-cancel').addEventListener('click', () => resetDialog.close());
  resetConfirm.addEventListener('click', async () => {
    const tail = resetTail;
    if (!tail || busy || flight?.tail !== tail) return;
    busy = true;
    resetConfirm.disabled = true;
    generation++;
    try {
      const result = await request('factor-master-reset', { tail });
      if (result?.factor !== 0) throw new Error('REQUEST FAILED');
      applyState(tail, result);
      if (draftFlight?.tail === tail) snapshot = active.get(tail);
      if (flight?.tail === tail) status(tail + ' · PERF FACTOR DELETED');
    } catch (error) {
      if (flight?.tail === tail) status(error.message.toUpperCase(), true);
    } finally {
      resetDialog.close();
      resetConfirm.disabled = false;
      busy = false;
      if (page === 'history') load(true);
    }
  });


  function setFlight(data) {
    resetReloadNeeded=false;
    if (resetDialog.open) resetDialog.close();
    flight=data?.registration ? { tail:data.registration, zfw:data.zeroFuelWeightLb,
      route:(data.originIata??'—')+' → '+(data.destinationIata??'—'), id:[data.generatedAt,data.origin,data.destination,data.registration].join('/'),
      level:data.cruise?.off?.primaryLevelFt / 100, reference:{ ...data.cruise?.off?.phaseBasis, route:(data.originIata??'—')+' → '+(data.destinationIata??'—') } } : null;
    if ((!committed || saved) && !busy) { draft(); committed=false; }
    phases.setFlight(flight);
    updateSampleAccess();
    get('aircraft').textContent=flight ? flight.tail : 'NO SIMBRIEF AIRCRAFT';
    if (draftFlight && draftFlight.id!==flight?.id && committed) status('DRAFT RETAINED · '+draftFlight.tail+' · '+draftFlight.route);
    return load(page==='history');
  }
  function resetAll(){
    generation++;
    resetReloadNeeded=true;
    active.clear();rows=[];phaseRows=[];suggestion=undefined;
    if(resetDialog.open)resetDialog.close();
    draft();committed=false;
    phases.setFlight(null);
    get('result').replaceChildren();
    get('save').disabled=true;
    renderHistory();
    show('phases');onFactor();
    status('PERFORMANCE RESET REOPEN F6');
  }
  function open() {
    if(resetReloadNeeded){resetReloadNeeded=false;phases.setFlight(flight);load(false);status('');}
    else phases.retry();
    if (!draftFlight) draft();
    show(page);
  }
  return { setFlight,open,resetAll,markRcpSelection,unitChanged(){ phases.refreshUnits(); if(page==='review')review(); if(page==='history')renderHistory(); },factor:tail=>active.get(tail)?.factor ?? 0 };
}
