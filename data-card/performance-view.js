import { createPerformancePhases, elapsedFrom, phaseSummary } from './performance-phases.js';
import { calculateSample, FACTOR_LIMIT, suggestFactor, TOLERANCE, classifyCruiseSample, classifyRcpObservation, calculateRcpObservation, actualModeError, performanceScope, MANUAL_REGIME_EVIDENCE } from './perf-model.js';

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
  let flight, draftFlight, snapshot, draftId, pendingSample, saved, stable = false, ice = 'off';
  let page = 'phases', sample, rows = [], phaseRows = [], suggestion, generation = 0, busy = false, committed = false;
  let resetReloadNeeded=false;
  let release=null,capability=null,mnopReference=null,capabilitySerial=0;
  const rcpCapability=()=>{
    const c=performanceContext();
    return capability&&flight&&release&&capability.book===c.book&&capability.generation===c.generation&&
      capability.tail===flight.tail&&capability.flightId===flight.id&&capability.releaseVersion===release?capability:null;
  };
  async function loadRcpCapability(){
    const serial=++capabilitySerial,current=flight,context=performanceContext();
    capability=null;
    if(!current||!release||!context.book)return;
    try{
      const result=await request('rcp-capability',{tail:current.tail,flight:current.id,regime:'RCP',calibrationProtocol:2,releaseVersion:release});
      if(serial!==capabilitySerial||flight!==current||context.book!==performanceContext().book||
        context.generation!==performanceContext().generation)return;
      if(result?.status==='READY'&&result.releaseVersion===release&&result.calibrationProtocol===2&&
        result.book===context.book&&result.performanceGeneration===context.generation&&result.tail===current.tail&&result.flightId===current.id)
        capability={...result,generation:result.performanceGeneration};
    }catch{/* Legacy backend, revoked book or mismatched release remains blocked. */}
    if(serial===capabilitySerial){updateToggles();onFactor();if(historyMode==='RCP'&&page==='history')void loadRcpHistory();}
  }
  function setPlannedMode({mode,flightId,releaseVersion,projection}={}){
    if(!flight||flight.id!==flightId||!['MNOP','RCP'].includes(mode))return false;
    let reference=mnopReference,valid=true;
    if(mode==='RCP'){
      const c=rcpCapability(),p=projection?.phaseCruise;
      valid=!!c&&releaseVersion===c.releaseVersion&&projection?.regime==='RCP'&&
        Number.isSafeInteger(p?.seconds)&&p.seconds>0&&Number.isFinite(p.fuel)&&p.fuel>=0;
      reference={...mnopReference,cruiseMode:'RCP',releaseVersion:releaseVersion??release,cruise:valid?{seconds:p.seconds,fuel:p.fuel}:null};
    }
    if(JSON.stringify(flight.reference)!==JSON.stringify(reference)&&!phases.setPlannedReference(reference))return false;
    get('planned-mode').textContent=phases.reference()?.cruiseMode??mode;
    return valid;
  }
  let actualMode=null, historyMode='MNOP', draftContext, historyScope;
  const scope=tail=>performanceScope(performanceContext(),tail,'MNOP');
  const activeState=tail=>active.get(scope(tail));
  const sameDraftContext=()=>draftContext===scope(draftFlight?.tail);
  const pendingKey = 'starship.efb.performance.pending.v1';
  try {
    const retained = JSON.parse(localStorage.getItem(pendingKey) ?? 'null');
    const context=performanceContext();
    const sameContext=retained?.context?retained.context.book===context.book&&retained.context.generation===context.generation:context.generation===0;
    if (sameContext && retained?.id && retained.sample?.tail && Number.isFinite(retained.sample.zfw)) {
      pendingSample = retained.sample;
      draftId = retained.id;
      draftFlight = { id:pendingSample.flight, tail:pendingSample.tail, zfw:pendingSample.zfw, route:pendingSample.route };
      draftContext=scope(draftFlight.tail);
      actualMode=classifyCruiseSample(pendingSample)==='CONFIRMED MNOP'?'MNOP':classifyRcpObservation(pendingSample)?'RCP':null;
      committed = true;
      for (const field of fields) { writeSampleField(field,pendingSample[field.name]); field.readOnly = true; }
      stable = !!actualMode && pendingSample.stable===true; ice = pendingSample.antiIce; page = 'review';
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
      const open=!!points.toc&&!points.tod;
      // OFF may create the first book. Rebind only a clean draft.
      if(flight&&draftFlight?.id===flight.id&&!sameDraftContext()&&(!committed||saved)&&!busy){draft();committed=false;}
      for(const button of root.querySelectorAll('nav [data-perf-page]')){
        if(cruisePages.includes(button.dataset.perfPage))button.disabled=!open;
      }
      if(!open&&cruisePages.includes(page))show('phases');
    },
    openSample:()=>show(sample && !saved ? 'review' : 'end'),
    hasDraft:()=>committed&&!saved&&draftFlight?.id===flight?.id,
    isSaving:()=>busy,
    discard:()=>{draft();committed=false;},
    pause:()=>show('phases'),
  });

  function draft() {
    draftFlight = flight;
    try { localStorage.removeItem(pendingKey); } catch {}
    draftContext=scope(draftFlight?.tail);
    snapshot = activeState(draftFlight?.tail);
    actualMode=null;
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
    for(const item of root.querySelectorAll('[data-perf-mode]')){
      item.setAttribute('aria-pressed',String(item.dataset.perfMode===actualMode));
      item.disabled=(item.dataset.perfMode==='RCP'&&!rcpCapability())||!!pendingSample||!!saved;
    }
    get('end-mode').textContent=actualMode??'NOT SELECTED';
    get('enter-end').disabled=actualMode!=='MNOP'&&!(actualMode==='RCP'&&rcpCapability());
    get('enter-review').disabled=!!actualModeError(actualMode,stable,!!rcpCapability());
    get('stable').disabled=(actualMode!=='MNOP'&&!(actualMode==='RCP'&&rcpCapability()))||!!pendingSample||!!saved;
  }

  function applyState(tail, data) {
    active.set(scope(tail),{ factor:Number(data?.factor ?? 0), revision:data?.revision ?? 0 });
    onFactor();
  }

  async function load(history = false) {
    const tail = flight?.tail;
    const token = ++generation;
    const readScope=scope(tail);
    if (!tail) { if (history) renderHistory(); return; }
    try {
      const data=await request('read',{tail,regime:'MNOP',calibrationProtocol:2});
      if (token !== generation || readScope!==scope(tail)) return;
      if(data)applyState(tail,data);
      if (!history) return;
      let nextRows=data?.rows??[], nextPhases=data?.flights??[];
      for(let offset=100; nextRows.length===offset || nextPhases.length===offset; offset+=100){
        const next=await request('read',{tail,offset,regime:'MNOP',calibrationProtocol:2});
        if(token!==generation||readScope!==scope(tail)||!next)break;
        nextRows=nextRows.concat(next.rows ?? []);
        nextPhases=nextPhases.concat(next.flights ?? []);
      }
      if(token===generation&&readScope===scope(tail)){rows=nextRows;phaseRows=nextPhases;historyScope=readScope;renderHistory();}
    } catch (error) {
      if (token === generation && !root.hidden) status(error.message.toUpperCase(), true);
    }
  }

  function readouts(data, details = false) {
    if(classifyRcpObservation(data)){
      const list=document.createElement('dl');
      const readings=[['ACTUAL MODE','CONFIRMED RCP'],['EVIDENCE','MANUAL CONFIRMATION'],['ELAPSED',data.minutes+' min'],
        ['FUEL USED',weight(data.actual)],['REFERENCE','MEASURED ONLY · NO CALIBRATION'],['DATA RELEASE',data.releaseVersion],
        ['START · UTC / FOB',data.start+'Z · '+weight(data.startFuel)],['END · UTC / FOB',data.end+'Z · '+weight(data.endFuel)],
        ['CRUISE','FL'+data.level+' · ISA '+data.isa+' °C'],['POWER',data.rpm+' RPM · '+data.torque+'%']];
      list.append(...readings.map(([label,value])=>{const row=document.createElement('div');row.append(make('dt',label),make('dd',value));return row;}));
      return list;
    }
    const classification=classifyCruiseSample(data);
    const readings = [
      ['ACTUAL MODE',classification],['EVIDENCE',classification==='CONFIRMED MNOP'?'MANUAL CONFIRMATION':'HISTORICAL BASIS ONLY'],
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
      if (!draftFlight?.tail || !Number.isFinite(draftFlight.zfw)) throw new Error('IMPORT A STARSHIP OFP WITH REGISTRATION AND ZFW');
      if(!sameDraftContext()) throw new Error('DRAFT CONTEXT CHANGED · START NEW SAMPLE');
      if(pendingSample&&classifyCruiseSample(pendingSample)!=='CONFIRMED MNOP'&&!classifyRcpObservation(pendingSample)) throw new Error('LEGACY PENDING SAMPLE · CHECK HISTORY OR START NEW SAMPLE');
      const modeIssue=actualModeError(actualMode,stable,!!rcpCapability());
      if(modeIssue)throw new Error(modeIssue);
      snapshot ??= activeState(draftFlight.tail);
      if(actualMode==='MNOP'&&!pendingSample&&!snapshot)throw new Error('ACTIVE MNOP FACTOR UNAVAILABLE · REOPEN F6');
      if(actualMode==='RCP'&&pendingSample&&pendingSample.releaseVersion!==release)throw new Error('RCP RELEASE CHANGED · START NEW SAMPLE');
      const values = Object.fromEntries(fields.map(field=>[field.name,
        ['start','end'].includes(field.name) ? field.value.trim() : field.dataset.inputUnit ? units.read(field) : number(field.value)]));
      for (const key of ['flowLeft','flowRight']) {
        if (!Number.isFinite(values[key])) delete values[key];
        else if (values[key]<0) throw new Error('CHECK FUEL FLOW');
      }
      const input={...values,regime:actualMode,regimeEvidence:MANUAL_REGIME_EVIDENCE,antiIce:ice,stable,zfw:draftFlight.zfw,
        tail:draftFlight.tail,route:draftFlight.route,flight:draftFlight.id};
      sample=pendingSample??(actualMode==='RCP'?calculateRcpObservation(input,release):
        calculateSample({...input,factor:snapshot?.factor??0,factorRevision:snapshot?.revision??0}));
      const points=phases.points();
      if(!phases.canCollect()||draftFlight.id!==flight?.id)throw new Error('CRUISE COLLECTION CLOSED FOR THIS FLIGHT');
      const start=elapsedFrom(points.off.utc,sample.start);
      const end=elapsedFrom(points.off.utc,sample.end);
      if(start<elapsedFrom(points.off.utc,points.toc.utc)||end<=start||end>720)
        throw new Error('SAMPLE MUST START AT OR AFTER TOC');
      if(classifyRcpObservation(sample))get('result').append(readouts(sample));
      else{
        const magnitude=Math.abs(sample.deviation);
        get('result').append(make('p',magnitude<=TOLERANCE?'WITHIN TOLERANCE':
          magnitude<=FACTOR_LIMIT?'OUTSIDE TOLERANCE':'OUTSIDE APPLICATION LIMIT'),readouts(sample));
      }
      get('save').disabled = busy || saved;
    } catch (error) { sample=null; get('result').append(make('p',error.message)); }
  }

  let rcpRows=[],rcpHistoryScope=null,rcpHistorySerial=0;
  async function loadRcpHistory(){
    const serial=++rcpHistorySerial,c=rcpCapability(),current=flight;
    rcpRows=[];rcpHistoryScope=null;
    if(!c||!current){renderHistory();return;}
    try{
      let result=await request('read',{tail:current.tail,regime:'RCP',calibrationProtocol:2,releaseVersion:c.releaseVersion});
      let all=result?.rows??[];
      for(let offset=100;all.length===offset;offset+=100){
        result=await request('read',{tail:current.tail,offset,regime:'RCP',calibrationProtocol:2,releaseVersion:c.releaseVersion});
        all=all.concat(result?.rows??[]);
      }
      if(serial!==rcpHistorySerial||flight!==current||rcpCapability()!==c)return;
      rcpRows=all.filter(({sample})=>classifyRcpObservation(sample)&&sample.tail===current.tail);
      rcpHistoryScope=scope(current.tail);
    }catch(error){if(serial===rcpHistorySerial)status(error.message.toUpperCase(),true);}
    if(serial===rcpHistorySerial&&historyMode==='RCP')renderHistory();
  }
  function renderHistory() {
    const history = get('history');
    history.replaceChildren();
    if(historyScope!==scope(flight?.tail)){rows=[];phaseRows=[];suggestion=undefined;}
    for(const item of root.querySelectorAll('[data-history-mode]'))item.setAttribute('aria-pressed',String(item.dataset.historyMode===historyMode));
    if(historyMode==='RCP'){
      suggestion=undefined;
      get('suggestion').textContent='RCP PERF FACTOR — · CALIBRATION UNAVAILABLE';
      for(const id of ['apply','reset','master-reset'])get(id).hidden=true;
      if(!rcpCapability())history.append(make('p','RCP NOT QUALIFIED · SAMPLE COLLECTION AND FACTOR APPLICATION DISABLED'));
      else if(rcpHistoryScope!==scope(flight?.tail))history.append(make('p','RCP HISTORY UNAVAILABLE'));
      else if(!rcpRows.length)history.append(make('p','NO RCP OBSERVATIONS FOR '+flight.tail));
      else for(const {sample:entry} of rcpRows){
        const section=make('details');section.className='perf-flight';
        section.append(make('summary',entry.flight+' · '+entry.start+'–'+entry.end+'Z'),readouts(entry,true));
        history.append(section);
      }
      return;
    }
    const phasesByFlight=new Map(phaseRows.map(row=>[row.flight,row]));
    const qualifiedRows=rows.filter(({sample})=>classifyCruiseSample(sample)!=='UNCLASSIFIED');
    const auditRows=rows.filter(({sample})=>classifyCruiseSample(sample)==='UNCLASSIFIED');
    suggestion = suggestFactor(qualifiedRows.filter(({sample})=>{
      const points=phasesByFlight.get(sample.flight)?.points;
      return !sample.tocUtc || (!!points?.tod&&!points.tod.event);
    }));
    const current = activeState(flight?.tail);
    get('suggestion').textContent = !flight?.tail ? 'IMPORT OFP TO SELECT AIRCRAFT'
      : 'ACTIVE MNOP '+(current?formatFactor(current.factor):'—')+' · '+suggestion.count+' QUALIFIED FLIGHTS · '+
        (suggestion.factor===null ? 'NO FACTOR SUGGESTED' : 'SUGGESTED '+formatFactor(suggestion.factor));
    get('apply').hidden = busy || !current || suggestion.factor===null || suggestion.factor===current?.factor;
    get('reset').hidden = busy || !current?.factor;
    get('master-reset').hidden = !flight?.tail;
    get('master-reset').disabled = busy || !current;
    const groups = new Map();
    for (const row of qualifiedRows) {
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
        const entryButton=make('button',classifyCruiseSample(entry)+' · '+entry.start+'–'+entry.end+'Z · '+formatFactor(entry.deviation));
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
    if(auditRows.length){
      const audit=make('section');audit.className='perf-flight';
      audit.append(make('h3','UNCLASSIFIED · EXCLUDED FROM CALIBRATION'));
      for(const {sample:entry} of auditRows){
        const details=make('details');details.append(make('summary',String(entry?.flight??'UNKNOWN FLIGHT')+' · '+String(entry?.start??'—')+'–'+String(entry?.end??'—')));
        details.append(make('p','REGIME · '+String(entry?.regime??'UNRECORDED')),make('p','REFERENCE BASIS · '+String(entry?.basis??'UNRECORDED')));
        audit.append(details);
      }
      history.append(audit);
    }
  }

  function show(next) {
    if(cruisePages.includes(next)&&!phases.canCollect()) next='phases';
    page=next;
    for (const panel of root.querySelectorAll('[data-perf-screen]')) panel.hidden=panel.dataset.perfScreen!==next;
    for (const item of root.querySelectorAll('nav [data-perf-page]')) item.setAttribute('aria-pressed',String(item.dataset.perfPage===next));
    updateToggles();
    if (next==='review') review();
    if (next==='history') { rows=[]; phaseRows=[]; historyScope=undefined; renderHistory(); load(true); if(historyMode==='RCP')void loadRcpHistory(); }
  }

  async function save() {
    if(saved||busy||!phases.canCollect()||draftFlight?.id!==flight?.id||!sameDraftContext()||!performanceContext().book)return;
    review();
    if(!sample||(classifyCruiseSample(sample)!=='CONFIRMED MNOP'&&!classifyRcpObservation(sample)))return;
    const rcp=classifyRcpObservation(sample);
    if(rcp&&!rcpCapability())return;
    const saveScope=scope(draftFlight.tail), savingSample=sample, savingId=draftId;
    busy=true; get('save').disabled=true;
    pendingSample ??= sample;
    try { localStorage.setItem(pendingKey,JSON.stringify({ id:draftId,sample:pendingSample,context:performanceContext() })); }
    catch { /* Database writes remain available when local draft storage is full. */ }
    for (const field of fields) field.readOnly=true;
    status('SAVING TO DATABASE');
    try {
      const data=await request('save',{tail:savingSample.tail,id:savingId,sample:savingSample,
        regime:rcp?'RCP':'MNOP',calibrationProtocol:2,...(rcp?{releaseVersion:savingSample.releaseVersion}:{})});
      if(saveScope!==scope(savingSample.tail)||draftId!==savingId)return;
      if(!rcp)applyState(savingSample.tail,data);
      saved=true;
      try { localStorage.removeItem(pendingKey); } catch {}
      get('new').hidden=false;
      status('SAMPLE SAVED TO DATABASE');
      if (page==='history') load(true);
    } catch (error) {
      status('SAVE FAILED · '+error.message.toUpperCase(), true);
    } finally {
      busy=false; get('save').disabled=saved||!sameDraftContext();updateToggles();
    }
  }

  async function setFactor(factor) {
    if(historyMode!=='MNOP'||!flight?.tail||!activeState(flight.tail)||!Number.isFinite(factor)||busy)return;
    busy=true;
    const tail=flight.tail,writeScope=scope(tail);
    try {
      const data=await request('factor',{ tail,percent:factor,revision:activeState(tail)?.revision ?? 0,regime:'MNOP',calibrationProtocol:2 });
      if(writeScope!==scope(tail))return;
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
      if (cruisePages.includes(next)&&(!draftFlight || draftFlight.id!==flight?.id||!sameDraftContext())) {
        if(committed&&!saved){ status('DRAFT CONTEXT CHANGED · REVIEW HISTORY OR START NEW SAMPLE',true); show('review'); return; }
        draft();
      }
      if(cruisePages.includes(next)&&flight?.tail&&!activeState(flight.tail)&&!pendingSample)load(false);
      show(next);
    }
    if((item.dataset.perfMode==='MNOP'||(item.dataset.perfMode==='RCP'&&rcpCapability()))&&!pendingSample&&!saved&&!busy&&phases.canCollect()&&sameDraftContext()){
      actualMode=item.dataset.perfMode;stable=false;committed=true;updateToggles();
    }
    if(item.dataset.historyMode&&['MNOP','RCP'].includes(item.dataset.historyMode)){
      if(resetDialog.open)resetDialog.close();
      historyMode=item.dataset.historyMode;renderHistory();if(historyMode==='RCP')void loadRcpHistory();
    }
    if(item.dataset.perfIce&&!pendingSample&&!saved&&!busy){ice=item.dataset.perfIce;stable=false;committed=true;updateToggles();}
  });
  root.addEventListener('input',event=>{if(fields.includes(event.target)){committed=true;stable=false;updateToggles();}units.forget(event.target);});
  get('stable').addEventListener('click',()=>{if((actualMode==='MNOP'||(actualMode==='RCP'&&rcpCapability()))&&!pendingSample&&!saved&&!busy){stable=!stable;committed=true;updateToggles();}});
  get('save').addEventListener('click',save);
  get('new').hidden = false;
  const restart=()=>{if(!busy){draft();committed=false;status('');show('start');}};
  get('new').addEventListener('click',restart);
  get('restart').addEventListener('click',restart);
  get('apply').addEventListener('click',()=>setFactor(suggestion?.factor));
  get('reset').addEventListener('click',()=>setFactor(0));

  const resetDialog = get('master-dialog');
  const resetConfirm = get('master-confirm');
  let resetTail,resetScope,resetRevision;
  get('master-reset').addEventListener('click', () => {
    if(historyMode!=='MNOP'||!flight?.tail||busy||!activeState(flight.tail))return;
    resetTail=flight.tail;resetScope=scope(resetTail);resetRevision=activeState(resetTail).revision;
    get('master-copy').textContent = 'Delete all saved MNOP PERF FACTOR revisions for ' + resetTail +
      '. Flight points and samples are retained.';
    resetDialog.showModal();
  });
  get('master-cancel').addEventListener('click', () => resetDialog.close());
  resetConfirm.addEventListener('click', async () => {
    const tail = resetTail;
    if(!tail||busy||historyMode!=='MNOP'||flight?.tail!==tail||resetScope!==scope(tail)||resetRevision!==activeState(tail)?.revision){resetDialog.close();return;}
    busy = true;
    resetConfirm.disabled = true;
    generation++;
    try {
      const result=await request('factor-master-reset',{tail,revision:resetRevision,regime:'MNOP',calibrationProtocol:2});
      if(resetScope!==scope(tail))return;
      if (result?.factor !== 0) throw new Error('REQUEST FAILED');
      applyState(tail, result);
      // Preserve captured factor; new samples take the new revision.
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
    capabilitySerial++;capability=null;release=null;rcpRows=[];rcpHistoryScope=null;rcpHistorySerial++;
    if (resetDialog.open) resetDialog.close();
    flight=data?.registration ? { tail:data.registration, zfw:data.zeroFuelWeightLb,
      route:(data.originIata??'—')+' → '+(data.destinationIata??'—'), id:[data.generatedAt,data.origin,data.destination,data.registration].join('/'),
      level:data.cruise?.off?.primaryLevelFt / 100, reference:{ ...data.cruise?.off?.phaseBasis, cruiseMode:'MNOP', route:(data.originIata??'—')+' → '+(data.destinationIata??'—') } } : null;
    mnopReference=flight?.reference??null;
    const envelope=data?.cruiseResearch;
    if(flight&&envelope?.schemaVersion===2&&envelope.basis==='QUALIFIED_NOMINAL'&&envelope.rcpApproved===true&&
      envelope.tail===flight.tail&&envelope.flightId===flight.id&&typeof envelope.releaseVersion==='string'&&envelope.releaseVersion)
      release=envelope.releaseVersion;
    if ((!committed || saved) && !busy) { draft(); committed=false; }
    rows=[];phaseRows=[];historyScope=undefined;suggestion=undefined;
    if(page==='history')renderHistory();
    const current=flight;
    void phases.setFlight(flight).then(()=>{if(flight===current&&release){get('planned-mode').textContent=phases.reference()?.cruiseMode??'MNOP';onFactor();}});
    get('aircraft').textContent=flight ? flight.tail : 'NO SIMBRIEF AIRCRAFT';
    get('planned-mode').textContent=flight?'MNOP':'—';
    if (draftFlight && draftFlight.id!==flight?.id && committed) status('DRAFT RETAINED · '+draftFlight.tail+' · '+draftFlight.route);
    if(release)void loadRcpCapability();
    return load(page==='history');
  }
  function resetAll(){
    generation++;
    capabilitySerial++;capability=null;rcpHistorySerial++;rcpRows=[];rcpHistoryScope=null;
    resetReloadNeeded=true;
    active.clear();rows=[];phaseRows=[];suggestion=undefined;historyScope=undefined;historyMode='MNOP';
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
    if(release)void loadRcpCapability();
    if (!draftFlight) draft();
    if(page!=='history'&&flight?.tail&&!activeState(flight.tail))load(false);
    show(page);
  }
  return { setFlight,open,resetAll,rcpCapability,setPlannedMode,unitChanged(){ phases.refreshUnits(); if(page==='review')review(); if(page==='history')renderHistory(); },factor:(tail,regime='MNOP')=>regime==='MNOP'?(activeState(tail)?.factor??0):null };
}
