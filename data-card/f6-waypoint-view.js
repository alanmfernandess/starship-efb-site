// F6 CRT adapter; existing flight events, calibration, storage and RPC are untouched.
import {createF6WaypointSession,restoreF6WaypointSession} from './f6-waypoint-session.js';
import {createF6WaypointSync} from './f6-waypoint-sync.js';
import {createF6WaypointOutbox} from './f6-waypoint-outbox.js';
import {archiveInput,sameF6} from './f6-waypoint-archive.js';
import {DIVERSION_PROFILE} from './f6-diversion-connector.js';
const kinds=['MAIN','ALTERNATE'];
const profileInfo={
  CLIMB:['climbSequences','ITT 800°C · 1600 RPM · CHART SPEED SCHEDULE'],
  STEP_CLIMB:['climbSequences','ITT 800°C · 1600 RPM · CHART SPEED SCHEDULE'],
  DESCENT:['descentSequences','CLEAN · VMO −25 KIAS · 2000 FPM'],
  STEP_DESCENT:['descentSequences','CLEAN · VMO −25 KIAS · 2000 FPM'],
  CLIMB_LEVEL_OFF:['levelOffSequences','SELECTED NOMINAL CRUISE · 1600 RPM'],
  DESCENT_LEVEL_OFF:['levelOffSequences','SELECTED NOMINAL CRUISE · 1600 RPM']
};
const readable=v=>String(v??'').replaceAll('_',' ');
const make=(tag,value)=>Object.assign(document.createElement(tag),{textContent:value});
export function createWaypointView(root,units,recording,{request,context}={}){
  const get=id=>root.querySelector('#wp-'+id);
  let data=null,session=null,regime='MNOP',antiIce='off',options={},locked=false,touched=false,expanded=false,selected=null,error='';
  let diversionConfirmation=null,diversionError='';
  let recoveryStorage;try{recoveryStorage=globalThis.sessionStorage;}catch{/* fail closed for writes */}
  const synchronizer=createF6WaypointSync({request,context:context??(()=>({book:null,generation:0})),outbox:createF6WaypointOutbox(recoveryStorage),
    canWrite:()=>recording.canSample(),onState:()=>render(),
    onContextChange:()=>{
      session=null;options={};locked=false;touched=false;selected=null;diversionConfirmation=null;diversionError='';
      get('diversion-distance').value='';get('diversion-time').value='';
      if(data)try{construct();if(snap('MAIN')?.rows.length)selected={kind:'MAIN',sequence:0};}catch(e){error=e.message;}
    },
    onArchive:(restored,archive)=>{
      session=restored;regime=restored.regime;antiIce=restored.antiIce;options=archive.options;locked=true;touched=true;
      const cfg=archive.routes.ALTERNATE?.diversion;
      if(cfg){get('diversion-distance').value=String(cfg.distanceNm);get('diversion-time').value=String(cfg.timeSeconds);}
      if(!selected||!snap(selected.kind)?.rows[selected.sequence])selected=snap('MAIN')?.rows.length?{kind:'MAIN',sequence:0}:null;
    }});
  const canEdit=()=>recording.canSample()&&synchronizer.state().ready&&!session?.readOnly;
  function candidate(){return locked?restoreF6WaypointSession(session.exportArchive(),{currentData:data}):createF6WaypointSession(data,{regime,antiIce,routeOptions:options});}
  const value=v=>Number.isFinite(v)?String(Math.round(units.display(v,'weight'))):'—';
  const weight=v=>Number.isFinite(v)?value(v)+' '+units.label('weight'):'—';
  const id=d=>d&&[d.generatedAt,d.origin,d.destination,d.registration].join('/');
  const routeId=kind=>kind.toLowerCase();
  const snap=kind=>session?.snapshot(kind);
  function construct(nextOptions=options,nextRegime=regime,nextIce=antiIce){
    const next=createF6WaypointSession(data,{regime:nextRegime,antiIce:nextIce,routeOptions:nextOptions});
    session=next;options=nextOptions;regime=nextRegime;antiIce=nextIce;
    diversionConfirmation=null;diversionError='';
  }
  function setFlight(next,planning){
    if(next&&id(next)===id(data)&&session&&sameF6(archiveInput(next),archiveInput(data)))return false;
    data=next;session=null;options={};locked=false;touched=false;expanded=false;selected=null;error='';
    diversionConfirmation=null;diversionError='';get('diversion-distance').value='';get('diversion-time').value='';
    regime=planning?.regime==='RCP'?'RCP':'MNOP';antiIce=planning?.antiIce==='on'?'on':'off';
    if(data)try{construct();}catch(e){error=e.message;}
    if(session?.snapshot('MAIN').rows.length)selected={kind:'MAIN',sequence:0};
    synchronizer.reset(data);render();if(data)void synchronizer.refresh();return true;
  }
  function followPlanning(planning){
    if(!session||touched||locked||!planning||synchronizer.state().busy||synchronizer.state().pending)return;
    if(!['MNOP','RCP'].includes(planning.regime)||!['off','on'].includes(planning.antiIce))return;
    if(planning.regime===regime&&planning.antiIce===antiIce)return;
    try{construct(options,planning.regime,planning.antiIce);error='';}catch(e){error=e.message;}
  }
  function renderRoute(kind){
    const prefix=routeId(kind),s=snap(kind),rows=get(prefix+'-rows');
    rows.replaceChildren();
    get(prefix+'-title').textContent=s?.status==='AVAILABLE'?s.origin+' → '+s.destination:(kind==='MAIN'?'MAIN ROUTE':'ALTERNATE');
    get(prefix+'-status').textContent=s?.status==='AVAILABLE'?(s.anchor.reason?readable(s.anchor.reason):
      (s.anchor.experimental?'EXPERIMENTAL FIRST FIX FOB · ':'FIRST FIX PLAN FOB · ')+weight(s.anchor.initialFuelLb)+(s.anchor.source==='OFP_DECLARED_TAKEOFF'?' · OFP TAKEOFF':'')):readable(s?.reason??'ROUTE UNAVAILABLE');
    get(prefix+'-last').textContent=weight(s?.lastFixPfobLb);
    const terminal=s?.touchdown,forecast=terminal?.forecast;
    const terminalText=forecast?.status==='AVAILABLE'
      ?'TOUCHDOWN EFOB '+weight(terminal.planned.touchdownFuelLb)+' · PFOB '+weight(forecast.touchdownFuelLb)+' · EXPERIMENTAL CLEAN MNOP FLOW PROXY · 3° CALM WIND'
      :'TOUCHDOWN PFOB UNAVAILABLE · '+readable(forecast?.reason??'ROUTE UNAVAILABLE');
    if(kind==='MAIN')get('main-terminal-note').textContent=terminalText;
    else get('alternate-note').textContent=(s?.diversion?'EXPERIMENTAL DIVERSION ACTIVE · ':'INDEPENDENT ROUTE · NO AUTOMATIC DIVERSION FUEL TRANSFER · ')+terminalText;
    for(const x of s?.rows??[]){
      const line=make('div','');line.className='wp-grid wp-row';
      line.dataset.wpSequence=String(x.sequence);
      const actual=make('button',value(x.afobLb));actual.type='button';actual.dataset.wpKind=kind;actual.dataset.wpSelect=String(x.sequence);
      actual.setAttribute('aria-label','AFOB '+x.ident+' · '+(x.sequence+1)+' · '+weight(x.afobLb));
      actual.setAttribute('aria-pressed',String(selected?.kind===kind&&selected.sequence===x.sequence));
      line.append(make('span',x.ident),make('span',value(x.efobLb)),actual,make('span',value(x.pfobLb)));
      rows.append(line);
    }
  }
  function readDiversion(){
    const distance=get('diversion-distance').value.trim().replace(',','.'),time=get('diversion-time').value.trim();
    if(!/^\d+(?:\.\d+)?$/.test(distance)||!/^\d+$/.test(time))throw Error('ENTER CONNECT DISTANCE AND TIME');
    return {confirmed:true,profile:DIVERSION_PROFILE,distanceNm:Number(distance),timeSeconds:Number(time)};
  }
  function renderDiversion(alt){
    const main=snap('MAIN'),from=main?.rows.at(-1),first=alt?.rows[0],available=!!(from&&first);
    get('diversion').hidden=!available||session?.readOnly===true;
    if(!available||session?.readOnly)return;
    const altLabel=x=>x.ident+' · '+(Number.isFinite(x.altitudeFt)?Math.round(units.display(x.altitudeFt,'length'))+' '+units.label('length'):'—');
    get('diversion-from').textContent=altLabel(from);get('diversion-to').textContent=altLabel(first);
    const active=!!alt.diversion;
    let preview=null,reason=diversionError;
    if(!active&&diversionConfirmation){
      try{preview=session.previewDiversion(diversionConfirmation);}catch(e){reason=e.message;}
    }
    const link=active?alt.diversion.forecast.connector:preview?.anchor.connector;
    get('diversion-fob').textContent=weight(link?.startFuelLb);
    get('diversion-burn').textContent=weight(link?.burnLb);
    get('diversion-first').textContent=weight(active?alt.rows[0].pfobLb:link?.firstFixFuelLb);
    get('diversion-touchdown').textContent=weight(active?alt.touchdown.forecast.touchdownFuelLb:preview?.touchdown.touchdownFuelLb);
    for(const k of ['distance','time','confirm'])get('diversion-'+k).disabled=active||!canEdit();
    get('diversion-confirm').setAttribute('aria-pressed',String(active||!!preview));
    get('diversion-activate').setAttribute('aria-pressed',String(active));
    get('diversion-activate').disabled=active||!preview||!canEdit();
    get('diversion-activate').textContent=active?'DIVERSION ACTIVE':'ACTIVATE DIVERSION';
    get('diversion-status').textContent=active
      ?'EXPERIMENTAL MODEL · DIVERSION ACTIVE · '+(alt.diversion.alternateActualsOverride?'ALTN AFOB OVERRIDES CONNECTOR':readable(alt.diversion.forecast.reason)||'EFOB BASIS LOCKED')
      :reason?readable(reason):preview?'EXPERIMENTAL MODEL · PROFILE CONFIRMED'+(preview.touchdown.status==='AVAILABLE'?'':' · TOUCHDOWN UNAVAILABLE · '+readable(preview.touchdown.reason)):'EXPERIMENTAL MODEL · DIVERSION INACTIVE';
  }
  function renderDetail(){
    const x=selected&&snap(selected.kind)?.rows[selected.sequence];
    get('editor').hidden=!x;
    if(!x)return;
    get('fix').textContent=(selected.kind==='MAIN'?'MAIN':'ALTN')+' · '+x.ident+' · '+(x.sequence+1);
    const detail=get('detail');detail.replaceChildren();
    for(const [label,val] of [
      ['PHASE',readable(x.phase)],['ALTITUDE',Number.isFinite(x.altitudeFt)?Math.round(units.display(x.altitudeFt,'length'))+' '+units.label('length'):'—'],
      ['LEG DISTANCE',Number.isFinite(x.distanceNm)?x.distanceNm+' NM':'—'],
      ['EFOB',weight(x.efobLb)],['AFOB',weight(x.afobLb)],['PFOB',weight(x.pfobLb)],
      ...(x.experimentalEfob?[['EFOB BASIS','EXPERIMENTAL HYBRID']]:[]),
      ...(x.plannedBasis?[['LEG MODEL',readable(x.plannedBasis)]]:[]),
      ...(x.experimentalPfob?[['PFOB BASIS','EXPERIMENTAL']]:[]),
      ...(x.forecastBasis?[['FORECAST MODEL',readable(x.forecastBasis)]]:[]),
      ...(x.sequence===0&&snap(selected.kind).anchor.experimental?[['INITIAL MODEL BURN',weight(snap(selected.kind).anchor.initialBurnLb)],['TIME BASIS',snap(selected.kind).anchor.source==='EXPERIMENTAL_DIVERSION_CONNECTOR'?'CONFIRMED CONNECT TIME · PLANNING':'OFP PLANNED · NOT MEASURED']]:[]),
      ['DELTA AFOB − EFOB',weight(x.deltaLb)],['PLAN LEG BURN',weight(x.plannedBurnLb)],['ACTUAL LEG BURN',weight(x.actualSegmentBurnLb)],
      ['MEASURED SPAN',x.measuredSpan?weight(x.measuredSpan.burnLb)+' · '+(x.measuredSpan.fromSequence+1)+'–'+(x.measuredSpan.toSequence+1):'—'],
      ['FORECAST LEG BURN',weight(x.forecastBurnLb)],['PLAN STATUS',readable(x.reason)||'—'],['FORECAST STATUS',readable(x.forecastReason)||'—']
    ]){const div=make('div','');div.append(make('dt',label),make('dd',val));detail.append(div);}
    const initial=x.sequence===0;
    get('anchor-label').hidden=!initial;get('save-anchor').hidden=!initial;
    const planBlocked=locked||synchronizer.state().busy||synchronizer.state().pending;
    get('anchor').disabled=planBlocked;get('save-anchor').disabled=planBlocked;
    units.write(get('anchor'),initial?snap(selected.kind).anchor.initialFuelLb:null);
    units.write(get('actual'),x.afobLb);
    get('actual').disabled=!canEdit();get('save-actual').disabled=!canEdit();get('clear-actual').disabled=!canEdit()||x.afobLb===null;
    const profile=profileInfo[x.phase],confirmed=profile&&(options[selected.kind]?.[profile[0]]??[]).includes(x.sequence);
    get('profile-label').hidden=!profile;get('profile').hidden=!profile;
    get('profile-label').textContent=profile?.[1]??'';
    get('profile').setAttribute('aria-pressed',String(Boolean(confirmed)));
    get('profile').textContent=confirmed?'LEG PROFILE CONFIRMED':'CONFIRM LEG PROFILE';
    get('profile').disabled=planBlocked;
    get('error').textContent=error;
  }
  function render(){
    get('content').hidden=!session;
    get('route-label').textContent=data?data.origin+' → '+data.destination:'';
    get('status').textContent=session?(session.readOnly?'MODEL VERSION UNAVAILABLE · READ ONLY':!recording.canSample()?'F6 RECORDING OFF · READ ONLY AFOB':'WAYPOINTS AVAILABLE'):error||'IMPORT OFP';
    get('sync-status').textContent=synchronizer.state().message||'WAYPOINT SYNC UNAVAILABLE';
    if(!session)return;
    const experimental=snap('MAIN')?.anchor?.experimental===true;
    get('basis').textContent=experimental
      ?'EXPERIMENTAL EFOB · NOT VALIDATED · '+(locked?'BASIS LOCKED':'LOCKS AT FIRST AFOB')
      :locked?'EFOB BASIS LOCKED':'SET PLAN AT FIRST FIX · EFOB LOCKS AT FIRST AFOB';
    for(const b of root.querySelectorAll('[data-wp-regime],[data-wp-ice]')){
      b.disabled=locked||synchronizer.state().busy||synchronizer.state().pending;b.setAttribute('aria-pressed',String(b.dataset.wpRegime===regime||b.dataset.wpIce===antiIce));
    }
    renderRoute('MAIN');renderRoute('ALTERNATE');
    const alt=snap('ALTERNATE');
    get('toggle-alternate').textContent='ALTN · '+(alt.destination??'UNAVAILABLE');
    get('toggle-alternate').setAttribute('aria-expanded',String(expanded));
    get('alternate').hidden=!expanded;get('alternate-note').hidden=!expanded;
    renderDiversion(alt);renderDetail();
  }
  function changePlan(change){
    if(locked||synchronizer.state().busy||synchronizer.state().pending)throw Error('EFOB BASIS LOCKED');
    construct(change.options??options,change.regime??regime,change.antiIce??antiIce);touched=true;
  }
  function entered(field){
    if(!field.value.trim())return null;
    if(!/^\d+$/.test(field.value.trim()))throw Error('INVALID FOB');
    const n=units.read(field);
    if(!Number.isFinite(n)||n<0)throw Error('INVALID FOB');
    return n;
  }
  for(const name of ['distance','time']){
    const invalidate=()=>{if(!session||snap('ALTERNATE')?.diversion)return;diversionConfirmation=null;diversionError='';renderDiversion(snap('ALTERNATE'));};
    get('diversion-'+name).addEventListener('input',invalidate);
    get('diversion-'+name).addEventListener('change',invalidate);
  }
  root.querySelector('[data-perf-screen=waypoints]').addEventListener('click',async event=>{
    const b=event.target.closest('button');if(!b||!session)return;
    error='';
    try{
      if(b.dataset.wpRegime)changePlan({regime:b.dataset.wpRegime});
      else if(b.dataset.wpIce)changePlan({antiIce:b.dataset.wpIce});
      else if(b.id==='wp-toggle-alternate'){
        expanded=!expanded;
        if(!expanded&&selected?.kind==='ALTERNATE')selected={kind:'MAIN',sequence:0};
      }else if(b.id==='wp-diversion-confirm'){
        diversionError='';diversionConfirmation=null;
        try{const config=readDiversion();session.previewDiversion(config);diversionConfirmation=config;}catch(e){diversionError=e.message;}
      }else if(b.id==='wp-diversion-activate'){
        diversionError='';
        try{
          const config=readDiversion();
          if(!diversionConfirmation||config.distanceNm!==diversionConfirmation.distanceNm||config.timeSeconds!==diversionConfirmation.timeSeconds)
            throw Error('CONFIRM DIVERSION PROFILE');
          if(!canEdit())throw Error('F6 RECORDING OFF OR SYNC NOT READY');
          const next=candidate();next.activateDiversion(config);await synchronizer.save(next);
        }catch(e){diversionError=e.message;}
      }else if(b.dataset.wpSelect!==undefined){
        selected={kind:b.dataset.wpKind,sequence:Number(b.dataset.wpSelect)};
      }else if(b.id==='wp-save-anchor'){
        if(!selected||selected.sequence!==0)throw Error('SELECT FIRST FIX');
        changePlan({options:{...options,[selected.kind]:{...options[selected.kind],initialFuelLb:entered(get('anchor'))}}});
      }else if(b.id==='wp-save-actual'||b.id==='wp-clear-actual'){
        if(!canEdit()||!selected)throw Error('F6 RECORDING OFF');
        const fuel=b.id==='wp-clear-actual'?null:entered(get('actual'));
        if(b.id==='wp-save-actual'&&fuel===null)throw Error('ENTER AFOB OR CLEAR');
        if(fuel===snap(selected.kind).rows[selected.sequence].afobLb)return;
        const next=candidate();next.setActual(selected.kind,selected.sequence,fuel);await synchronizer.save(next);
      }else if(b.id==='wp-profile'){
        const x=snap(selected.kind).rows[selected.sequence],profile=profileInfo[x.phase];if(!profile)throw Error('PROFILE UNAVAILABLE');
        const next=new Set(options[selected.kind]?.[profile[0]]??[]);
        if(next.has(x.sequence))next.delete(x.sequence);else next.add(x.sequence);
        changePlan({options:{...options,[selected.kind]:{...options[selected.kind],[profile[0]]:[...next]}}});
      }else return;
    }catch(e){error=e.message;}
    render();
    if(b.dataset.wpSelect!==undefined)get('editor').scrollIntoView({block:'nearest'});
  });
  return {setFlight,followPlanning,render,refresh:()=>synchronizer.refresh(),available:()=>snap('MAIN')?.status==='AVAILABLE',
    reset(){const previous=data;data=null;session=null;synchronizer.reset();setFlight(previous,{regime,antiIce});}};
}
