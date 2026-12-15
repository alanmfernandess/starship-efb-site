// Final approved F6 history UI. No writes on selection except previously journaled recovery.
import {phaseOptions,evidenceSpec,buildF6Evidence} from './f6-history-evidence.js';
const node=(tag,text='')=>Object.assign(document.createElement(tag),{textContent:text});
const format=v=>String(v??'').replaceAll('_',' ');
const scopeKey=c=>JSON.stringify([c.book,c.generation]);
function makeButton(text,action,value,active=false){
 const b=node('button',text);b.type='button';b.dataset[action]=value;b.setAttribute('aria-pressed',String(active));return b;
}
export function createF6HistoryView(root,runtime,units,recording,context){
 const get=id=>root.querySelector('#fh-'+id),history=root.querySelector('#f6-history'),waypoints=root.querySelector('[data-perf-screen=waypoints]');
 let page='waypoints',scope=scopeKey(context()),tail='',activeTail='',rows=[],cursor=null,intervalId=null,editing=false,phase='',regime='',ice='',busy=false,epoch=0;
 let currentFlight=null,fieldDraft={},boundDraft={},extraDraft={},extraBoundDraft={};
 const weight=x=>Number.isFinite(x)?Math.round(units.display(x,'weight'))+' '+units.label('weight'):'—';
 const status=s=>{get('status').textContent=s;};
 function clearDraft(){editing=false;phase='';regime='';ice='';fieldDraft={};boundDraft={};extraDraft={};extraBoundDraft={};}
 function reset(){epoch++;scope=scopeKey(context());runtime?.clearSelection();rows=[];cursor=null;activeTail='';intervalId=null;busy=false;clearDraft();status('');render();}
 function checkScope(){if(scope!==scopeKey(context())){reset();return false;}return true;}
 function changePage(next){
   checkScope();const changed=page!==next;page=next;waypoints.hidden=next!=='waypoints';history.hidden=next!=='history';
   if(changed)clearDraft();
   for(const b of root.querySelectorAll('[data-f6-view]'))b.setAttribute('aria-pressed',String(b.dataset.f6View===next));
   if(next==='history'){
     if(!get('tail').value&&currentFlight)get('tail').value=currentFlight;
     render();
     // Re-read after returning from waypoints; a corrected AFOB may change the interval identity.
     if(changed&&runtime?.state().selection)void run(()=>runtime.refresh());
   }
 }
 function pairs(target,values){target.replaceChildren(...values.map(([k,v])=>{const d=node('div');d.append(node('dt',k),node('dd',v));return d;}));}
 function current(){return runtime?.state()??{phase:'ERROR',message:'HISTORY UNAVAILABLE',intervals:[],confirmations:[],cruise:[],phases:[],selection:null,ready:false};}
 function render(){
   if(!checkScope())return;
   const s=current(),selected=s.selection?.flightId,row=rows.find(x=>x.flightId===selected);
   get('load').disabled=busy||!runtime;get('more').disabled=busy||!cursor;
   get('flights').replaceChildren(...rows.map(x=>{
     const [stamp,from,to]=x.flightId.split('/'),date=new Date(Number(stamp)*1000);
     const utc=Number.isFinite(+date)?date.toISOString().slice(0,16).replace('T',' '):stamp;
     const b=makeButton(utc+'Z · '+from+'–'+to+(x.legacySample?' · LEGACY':''),'fhFlight',x.flightId,selected===x.flightId);b.disabled=busy;return b;
   }));
   get('flight').textContent=selected??'SELECT OFP RECORD';
   get('legacy').textContent=row?.legacySample?'LEGACY SAMPLE EXISTS · NOT COMBINED':selected?'OBSERVATIONAL ONLY · NO FACTOR CHANGE':'';
   get('sync').textContent=s.message||(selected?s.phase:'');
   get('refresh').disabled=busy||!selected;get('discard').hidden=s.phase!=='CONFLICT';get('discard').disabled=busy;
   get('intervals').replaceChildren(...s.intervals.map(x=>{const b=makeButton(x.route+' · '+x.fromIdent+'–'+x.toIdent+' · '+x.kind+' · '+weight(x.actualBurnLb),'fhInterval',x.id,intervalId===x.id);b.disabled=busy;return b;}));
   if(selected&&s.phase==='READY'&&!s.intervals.length)get('sync').textContent='NO MEASURED INTERVALS';
   const x=s.intervals.find(v=>v.id===intervalId);
   if(!x){intervalId=null;clearDraft();get('detail').hidden=true;return;}
   get('detail').hidden=false;get('segment').textContent=x.fromIdent+' → '+x.toIdent+' · '+x.kind;
   pairs(get('facts'),[['START AFOB',weight(x.startFuelLb)],['END AFOB',weight(x.endFuelLb)],['ACTUAL BURN',weight(x.actualBurnLb)],['PLAN BURN',weight(x.plannedBurnLb)],['PLAN Δ',weight(x.plannedResidualLb)],['QUALIFICATION',format(x.qualification)],...(x.actualPhase?[['ACTUAL PHASE',format(x.actualPhase)],['ACTUAL REGIME',format(x.actualRegime)],['ANTI-ICE',format(x.antiIce).toUpperCase()],['ACTUAL TIME',x.conditions.elapsedSeconds+' SEC']]:[])]);
   const ref=(x.actualPhase==='CRUISE'?s.cruise:s.phases).find(v=>v.id===x.id)?.reference;
   get('reference').textContent=ref?.status==='AVAILABLE'?'REFERENCE BURN '+weight(ref.referenceBurnLb)+' · RESIDUAL '+weight(ref.residualLb)+' · OBSERVATIONAL':format(ref?.reason??x.reason);
   const writable=!busy&&s.ready&&recording.canSample();
   get('edit').disabled=!writable;get('clear').disabled=!writable||!s.confirmations.some(c=>c.id===x.id);
   get('evidence').hidden=!editing;
   if(editing){get('save').disabled=!writable||!phase;for(const e of get('evidence').querySelectorAll('input,button:not(#fh-cancel):not(#fh-save)'))e.disabled=!writable;}
 }
 function capture(){
   for(const e of get('evidence').querySelectorAll('input[data-fh-field]')){
     const obj={field:fieldDraft,bound:boundDraft,extra:extraDraft,extraBound:extraBoundDraft}[e.dataset.fhKind];
     obj[e.dataset.fhField]=e.value;
   }
 }
 function inputs(target,spec,kind,draft){
   for(const [key,label] of spec){
     const l=node('label',label),input=node('input');input.type='text';input.inputMode='none';input.dataset.keyboard='decimal';input.dataset.fhField=key;input.dataset.fhKind=kind;input.maxLength=14;input.autocomplete='off';input.value=draft[key]??'';l.append(input);target.append(l);
   }
 }
 function form(){
   const spec=evidenceSpec(phase);
   get('phases').replaceChildren(...phaseOptions.map(([p,l])=>makeButton(l,'fhPhase',p,p===phase)));
   get('regimes').hidden=!spec?.level;get('regimes').replaceChildren(...['MNOP','RCP'].map(r=>makeButton(r,'fhRegime',r,r===regime)));
   get('ice').replaceChildren(...['off','on'].map(i=>makeButton('ICE '+i.toUpperCase(),'fhIce',i,i===ice)));
   get('profile').textContent=spec?format(spec.profile):'SELECT ACTUAL PHASE';
   get('attestation').textContent=spec?spec.attest:'';
   get('fields').replaceChildren();get('bounds').replaceChildren();
   if(spec){inputs(get('fields'),spec.fields,'field',fieldDraft);inputs(get('fields'),spec.extra,'extra',extraDraft);inputs(get('bounds'),spec.bounds,'bound',boundDraft);inputs(get('bounds'),spec.extraBounds,'extraBound',extraBoundDraft);}
 }
 function edit(){
   clearDraft();editing=true;
   const c=current().confirmations.find(x=>x.id===intervalId);
   if(c){phase=c.conditions.phase;regime=c.conditions.regime;ice=c.conditions.antiIce;fieldDraft={...c.conditions};boundDraft={...c.uncertainty};const e=c.phaseReplay??c.cruiseReplay;extraDraft={...e};extraBoundDraft={...e?.uncertainty};}
   form();render();
 }
 function numbers(obj){return Object.fromEntries(Object.entries(obj).map(([k,v])=>[k,typeof v==='number'?v:typeof v==='string'&&v.trim()!==''&&/^[+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)$/.test(v.trim())?Number(v.replace(',','.')):NaN]));}
 async function run(fn){
   if(busy)return;
   const token=epoch;busy=true;status('');render();
   try{await fn(token);}catch(e){if(token===epoch)status(e.message||'HISTORY REQUEST FAILED');}
   finally{if(token===epoch){busy=false;render();}}
 }
 async function list(more,token){
   const t=more?activeTail:get('tail').value.trim().toUpperCase();
   if(!more){runtime.clearSelection();rows=[];cursor=null;intervalId=null;clearDraft();activeTail=t;get('tail').value=t;render();}
   const p=await runtime.list(t,more?cursor:null);if(token!==epoch||!checkScope())return;
   rows=more?[...rows,...p.rows.filter(x=>!rows.some(r=>r.flightId===x.flightId))]:p.rows;cursor=p.nextCursor;
   status(rows.length?'':'NO WAYPOINT RECORDS');
 }
 history.addEventListener('click',event=>{
   const b=event.target.closest('button');if(!b||b.disabled||!runtime||!checkScope())return;
   if(b.dataset.fhFlight){void run(async token=>{intervalId=null;clearDraft();await runtime.select(activeTail,b.dataset.fhFlight);if(token!==epoch)return;render();});}
   else if(b.dataset.fhInterval){intervalId=b.dataset.fhInterval;clearDraft();render();}
   else if(b.dataset.fhPhase){clearDraft();editing=true;phase=b.dataset.fhPhase;form();render();}
   else if(b.dataset.fhRegime||b.dataset.fhIce){capture();if(b.dataset.fhRegime)regime=b.dataset.fhRegime;else ice=b.dataset.fhIce;form();render();}
   else if(b.id==='fh-load')void run(t=>list(false,t));
   else if(b.id==='fh-more')void run(t=>list(true,t));
   else if(b.id==='fh-refresh')void run(async()=>{clearDraft();await runtime.refresh();});
   else if(b.id==='fh-discard')void run(async()=>{clearDraft();runtime.discardConflict();await runtime.refresh();});
   else if(b.id==='fh-edit')edit();
   else if(b.id==='fh-cancel'){clearDraft();render();}
   else if(b.id==='fh-clear')void run(async()=>{clearDraft();await runtime.save(intervalId,null);});
   else if(b.id==='fh-save'){
     capture();void run(async()=>{const value=buildF6Evidence({phase,regime,antiIce:ice,fields:numbers(fieldDraft),bounds:numbers(boundDraft),extra:numbers(extraDraft),extraBounds:numbers(extraBoundDraft),attested:true});await runtime.save(intervalId,value);if(runtime.state().phase==='READY')clearDraft();});
   }
 });
 for(const b of root.querySelectorAll('[data-f6-view]'))b.addEventListener('click',()=>changePage(b.dataset.f6View));
 return {setFlight(data){currentFlight=data?.registration??null;changePage('waypoints');},open(){checkScope();if(page==='history'){render();if(runtime?.state().selection&&!editing)void run(()=>runtime.refresh());}},reset,recordingChanged(){if(!recording.canSample())clearDraft();render();},unitChanged(){render();}};
}
