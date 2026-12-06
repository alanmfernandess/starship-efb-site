import { parseClock } from './perf-model.js';

const stages = ['off','toc','tod','on'];
const intervals = [['CLIMB','off','toc','climb'],['CRUISE','toc','tod','cruise'],['DESCENT','tod','on','descent']];
const make = (tag,text='') => Object.assign(document.createElement(tag),{textContent:text});
export const elapsedFrom = (anchor,utc) => (parseClock(utc)-parseClock(anchor)+1440)%1440;

function notice(text) {
  const entry = make('p',text);
  entry.dataset.phaseNotice = '';
  return entry;
}

export function phaseSummary(points, reference, weight = value => Math.round(value)+' lb') {
  const wrapper=make('div');
  const signed = x => (x>0?'+':'')+x;
  const signedWeight = x => (x>0?'+':'')+weight(x);
  for (const [name,start,end,ref] of intervals) {
    if (!points[start] || !points[end]) continue;
    const section=make('section');
    section.className='perf-flight';
    section.append(make('h4',name+' · '+(ref==='cruise'?'MNOP':'OFP')));
    const minutes=elapsedFrom(points[start].utc,points[end].utc);
    const fuel=points[start].fuel-points[end].fuel;
    section.append(make('p','MEASURED · '+minutes+' min · '+weight(fuel)));
    const baseline=reference?.[ref];
    if (baseline) {
      const hasTime=Number.isFinite(baseline.seconds),hasFuel=Number.isFinite(baseline.fuel);
      section.append(make('p','REFERENCE · '+(hasTime?Math.round(baseline.seconds/60)+' min':'—')+
        ' · '+(hasFuel?weight(baseline.fuel):'—')));
      section.append(make('p','DELTA · '+(hasTime?signed(Math.round(minutes-baseline.seconds/60))+' min':'—')+
        ' · '+(hasFuel?signedWeight(fuel-baseline.fuel):'—')));
      if (!hasTime || !hasFuel) section.append(notice('REFERENCE UNAVAILABLE · PARTIAL DATA'));
    } else section.append(notice('REFERENCE UNAVAILABLE'));
    if (points[end].event) section.append(notice('EVENT RECORDED · REVIEW REQUIRED'));
    wrapper.append(section);
  }
  return wrapper;
}

export function createPerformancePhases(root,request,{units,weight,onChange,openSample,hasDraft,isSaving,discard,pause}) {
  const get = id => root.querySelector('#perf-'+id);
  const dialog=get('attention');
  const rows=[...root.querySelectorAll('[data-flight-point]')];
  const state=get('flight-state');
  let flight, points={}, loaded=false, pending=false, token=0;
  let attention;
  let loadError;

  function setEvent(button, active) {
    if (!button) return;
    button.setAttribute('aria-pressed', String(active));
    button.textContent = button.dataset.phaseEvent + ' · ' + (active ? 'YES' : 'NO');
  }

  function notify(){
    state.textContent=!flight ? 'IMPORT OFP TO SELECT AIRCRAFT'
      : !loaded ? loadError ?? 'WAITING FOR FLIGHT POINTS'
      : points.on ? 'FLIGHT COMPLETE'
      : points.tod ? 'TOD CONFIRMED · CRUISE CLOSED'
      : points.toc ? 'TOC CONFIRMED · CRUISE OPEN' : 'CONFIRM TOC FIRST';
    rows.forEach((row,i)=>{
      const stage=stages[i];
      const value=points[stage];
      const enabled=!!flight&&loaded&&!pending&&!value&&(i===0||!!points[stages[i-1]]);
      const utc=row.querySelector('[data-phase-utc]');
      const fuel=row.querySelector('[data-phase-fuel]');
      const event=row.querySelector('[data-phase-event]');
      if (value) { utc.value=value.utc; units.write(fuel,value.fuel); setEvent(event,!!value.event); }
      utc.readOnly=fuel.readOnly=!enabled;
      if(event)event.disabled=!enabled;
      row.querySelector('[data-confirm-point]').disabled=!enabled;
      row.querySelector('[data-confirm-point]').textContent=value ? stage.toUpperCase()+' CONFIRMED' : 'CONFIRM '+stage.toUpperCase();
    });
    get('flight-summary').replaceChildren(phaseSummary(points,flight?.reference,weight));
    onChange(points);
  }

  async function save(stage,point,row,abandon=false) {
    if (pending || !flight || isSaving()) return;
    pending=true; notify();
    const current=flight;
    const error=row.querySelector('[data-phase-error]');
    error.textContent='SAVING TO DATABASE';
    try {
      const response=await request('phase-set',{ tail:current.tail,flight:current.id,stage,point,reference:current.reference ?? {} });
      if(flight!==current)return;
      points=response.points;
      error.textContent='';
      if (abandon) discard();
      if (stage==='tod') pause();
    } catch (e) {
      if(flight!==current)return;
      error.textContent=e.message.toUpperCase();
      if (stage==='tod' && /PRECEDES/i.test(e.message)) {
        let latest='';
        try {
          const result=await request('read',{tail:current.tail});
          latest=(result?.rows ?? []).filter(({sample})=>sample.flight===current.id && sample.tocUtc)
            .map(({sample})=>sample.end).filter(utc=>Number.isFinite(parseClock(utc)))
            .sort((a,b)=>elapsedFrom(points.off.utc,b)-elapsedFrom(points.off.utc,a))[0] ?? '';
        } catch { /* Keep the corrective prompt if the history lookup is unavailable. */ }
        if(flight===current)prompt('TOD PRECEDES LAST CRUISE SAMPLE',
          'TOD '+point.utc+'Z'+(latest?' · LAST SAMPLE END '+latest+'Z':'')+' · CORRECT TOD BEFORE CLOSING CRUISE.',
          'CORRECT TOD',null,()=>row.querySelector('[data-phase-utc]').focus());
      }
    } finally { if(flight===current){ pending=false; notify(); } }
  }

  function prompt(title,copy,back,confirm,returnAction){
    const rejected = title === 'TOD PRECEDES LAST CRUISE SAMPLE';
    const unfinished = title === 'CRUISE SAMPLE INCOMPLETE';
    get('attention-reason').textContent = rejected ? 'TOD is earlier than the end of a saved cruise sample.'
      : unfinished ? 'A cruise sample is still in progress. Confirming TOD closes cruise collection.'
        : 'Confirming TOD closes cruise collection for this flight.';
    get('attention-action').textContent = rejected ? 'Correct the TOD time before closing cruise.'
      : unfinished ? 'Return to the sample, or discard it and confirm TOD.'
        : 'Review UTC and FOB, then confirm TOD.';
    attention={confirm,returnAction};
    get('attention-title').textContent=title;
    get('attention-copy').textContent=copy;
    get('attention-back').textContent=back;
    const button=get('attention-confirm');
    button.hidden=!confirm;
    button.textContent=hasDraft()?'DISCARD SAMPLE AND CONFIRM TOD':'CONFIRM TOD';
    dialog.showModal();
  }
  get('attention-back').addEventListener('click',()=>{ dialog.close(); attention?.returnAction?.(); });
  get('attention-confirm').addEventListener('click',()=>{ dialog.close(); attention?.confirm?.(); });

  rows.forEach((row,index)=>{
    const stage=stages[index];
    const eventToggle=row.querySelector('[data-phase-event]');
    eventToggle?.addEventListener('click',()=>
      setEvent(eventToggle,eventToggle.getAttribute('aria-pressed')!=='true'));
    row.querySelector('[data-confirm-point]').addEventListener('click',()=>{
      const utc=row.querySelector('[data-phase-utc]').value.trim();
      const fuelText=row.querySelector('[data-phase-fuel]').value.trim();
      const error=row.querySelector('[data-phase-error]');
      const point={utc,fuel:Math.round(units.read(row.querySelector('[data-phase-fuel]'))),event:row.querySelector('[data-phase-event]')?.getAttribute('aria-pressed')==='true'};
      const previous=points[stages[index-1]];
      const elapsed=points.off&&elapsedFrom(points.off.utc,utc);
      if (!Number.isFinite(parseClock(utc))) { error.textContent='ENTER UTC AS HH:MM'; return; }
      if (!/^\d{1,5}$/.test(fuelText) || point.fuel > 99999) { error.textContent='ENTER FUEL IN WHOLE '+units.label('weight').toUpperCase(); return; }
      if (previous && (elapsed<=elapsedFrom(points.off.utc,previous.utc)||elapsed>720)) {
        error.textContent='UTC MUST FOLLOW '+stages[index-1].toUpperCase()+' WITHIN 12 H OF OFF'; return;
      }
      if (previous && point.fuel>previous.fuel) { error.textContent='FOB EXCEEDS PREVIOUS POINT · '+weight(previous.fuel); return; }
      error.textContent='';
      if (stage!=='tod'){ save(stage,point,row); return; }
      if(isSaving()){error.textContent='WAIT FOR CRUISE SAMPLE SAVE';return;}
      const unfinished=hasDraft();
      prompt(unfinished?'CRUISE SAMPLE INCOMPLETE':'CONFIRM TOD · CLOSE CRUISE COLLECTION?',
        'TOD '+utc+'Z · '+weight(point.fuel),unfinished?'RETURN TO SAMPLE':'REVIEW',
        ()=>save(stage,point,row,unfinished),unfinished?openSample:undefined);
    });
  });

  async function setFlight(next){
    const serial=++token;
    flight=next;points={};loaded=false;pending=false;loadError=undefined;
    if(dialog.open)dialog.close();
    for(const row of rows){
      row.querySelector('[data-phase-utc]').value='';
      units.write(row.querySelector('[data-phase-fuel]'));
      row.querySelector('[data-phase-error]').textContent='';
      setEvent(row.querySelector('[data-phase-event]'),false);
    }
    notify();
    if(!flight)return;
    try {
      const data=await request('phase-read',{tail:flight.tail,flight:flight.id});
      if(serial!==token)return;
      points=data?.points??{};loaded=true;notify();
    } catch (error) {
      if(serial!==token)return;
      loadError='FLIGHT POINTS UNAVAILABLE · '+error.message.toUpperCase();
      notify();
    }
  }

  return {setFlight,refreshUnits:notify,points:()=>points,canCollect:()=>loaded&&!!points.toc&&!points.tod,
    retry:()=>{if(flight&&!loaded)setFlight(flight);}};
}
