import { finalizeEntry } from './field-entry.js';
import {intervals,nextMilestone,totalMinutes,schedule,calendarItems,inspectionChecklist,completeMilestones,parseHours,displayHours,addMonths,dueChecks,validateConcurrent} from './maintenance-model.js';
const node=(tag,text='')=>Object.assign(document.createElement(tag),{textContent:text});
const today=()=>new Date().toISOString().slice(0,10);
export function createMaintenanceView(root,request,context,onSaved=()=>{}){
  let seq=0,tail='',loaded=null,working=false;
  const validTail=t=>/^[A-Z0-9][A-Z0-9-]{0,15}$/.test(t);
  function close(){seq++;loaded=null;working=false;root.replaceChildren();}
  function button(label,fn){const b=node('button',label);b.type='button';b.addEventListener('click',fn);return b;}
  function field(parent,label,value='',kind='text'){
    const wrap=node('label',label+' '),input=node('input');input.type='text';input.value=value;
    input.autocomplete='off';input.spellcheck=false;input.dataset.keyboard=kind;input.inputMode='none';
    const max={duration:10,'history-date':10,'maintenance-hours':7,text:2000};
    input.maxLength=max[kind]??2000;
    if(kind==='duration')input.placeholder='H...H:MM';
    if(kind==='history-date')input.placeholder='YYYY-MM-DD';
    wrap.append(input);parent.append(wrap);return input;
  }
  function choice(parent,label,value){
    const wrap=node('label',label+' '),select=node('select');
    for(const text of ['YES','NO','UNKNOWN']){const option=node('option',text);option.value=text;select.append(option);}
    select.value=value;wrap.append(select);parent.append(wrap);return select;
  }
  function actionRow(parent,...buttons){const r=node('div');r.className='log-actions';r.append(...buttons);parent.append(r);}
  function fail(message){root.append(node('p',message));}
  async function open(initial){
    close();tail=validTail(initial)?initial:'';
    const token=seq;root.append(node('p','LOADING AIRCRAFT DIRECTORY'));
    try{
      const directory=await request('list');
      if(token!==seq)return;
      if(!directory){root.replaceChildren(node('p','LINK PRIVATE LOGBOOK IN SYNC'));return;}
      const tails=[...new Set([tail,...directory.tails].filter(validTail))].sort();
      tail=validTail(tail)?tail:tails[0]??'';
      root.replaceChildren();
      if(!tail){fail('IMPORT AN OFP WITH AIRCRAFT REGISTRATION');return;}
      await load(tail,tails);
    }catch(e){if(token===seq){root.replaceChildren();fail('MAINTENANCE UNAVAILABLE · '+e.message);}}
  }
  async function load(selected,tails){
    const token=++seq;tail=selected;loaded=null;working=false;root.replaceChildren(node('p','LOADING MAINTENANCE RECORDS'));
    try{
      const data=await request('read',{tail});
      if(token!==seq)return;
      if(!data)throw Error('DEVICE NOT LINKED');
      loaded={...data,tails,book:context().book};render();
    }catch(e){if(token===seq){root.replaceChildren(button('REFRESH',()=>load(selected,tails)));fail('MAINTENANCE UNAVAILABLE · '+e.message);}}
  }
  function heading(){
    root.replaceChildren();
    const row=node('div');row.className='log-actions';
    const select=node('select');select.setAttribute('aria-label','Aircraft registration');
    for(const t of loaded.tails){const option=node('option',t);option.value=t;select.append(option);}
    select.value=tail;select.addEventListener('change',()=>load(select.value,loaded.tails));
    row.append(select,button('REFRESH',()=>load(tail,loaded.tails)));root.append(row,node('small','SIMULATION ONLY · NOT AIRWORTHINESS RELEASE'));
  }
  function getBaseline(){return loaded?.state?.baseline??null;}
  function total(){return totalMinutes(getBaseline(),loaded.summary,loaded.performanceGeneration);}
  function render(){
    heading();
    const baseline=getBaseline(),hours=total(),rows=schedule(hours,baseline,today());
    root.append(node('h3','TOTAL AIRFRAME TIME · '+displayHours(hours)+' H'),
      node('p','RECORDED F6 TIME · '+displayHours(loaded.summary.minutes)+' H · RECORDED FLIGHTS '+loaded.summary.completed),
      node('p','AIRCRAFT BASELINE · '+displayHours(baseline?.offsetMinutes)+' H'));
    if(loaded.history?.some(x=>x.entry?.kind==='BASELINE'&&x.entry.note?.startsWith('AUTO ZERO BASELINE')))root.append(node('small','INITIAL CALENDAR CLOCKS USE VIRTUAL COMMISSIONING DATE · NOT A PHYSICAL INSPECTION RECORD'));
    if(hours===null)fail('BASELINE OR F6 RECONCILIATION REQUIRED');
    for(const row of rows)root.append(node('p','CHECK '+row.check+' · '+displayHours(row.due)+' H · '+row.status+(row.remaining===null?'':' · '+(row.remaining<0?'-':'')+displayHours(Math.abs(row.remaining))+' H REMAINING')+(row.check==='C'?' · CALENDAR '+(row.dateDue??'UNKNOWN')+' · '+row.calendarStatus:'')));
    for(const item of calendarItems(baseline,today()))root.append(node('p',item.key.toUpperCase()+' · '+(item.due??'UNKNOWN')+' · '+item.status));
    if(hours!==null&&dueChecks(rows).length)root.append(node('p','INSPECTION WINDOW OPEN OR OVERDUE'));
    actionRow(root,button('AIRCRAFT BASELINE',baselineForm),button('PERFORM INSPECTION',inspectionForm),button('CALENDAR ITEMS',calendarForm),button('SERVICE BULLETINS',sbForm),button('MAINTENANCE HISTORY',history));
  }
  function formStart(title){heading();root.append(node('h3',title));const fields=node('div');fields.className='log-fields';root.append(fields);return fields;}
  function controls(fn){actionRow(root,button('SAVE',()=>{
    for(const field of root.querySelectorAll('input[data-keyboard]')){
      const mode=field.dataset.keyboard,value=finalizeEntry(mode,field.value);
      if(value===null){field.setAttribute('aria-invalid','true');fail('INVALID ENTRY · '+field.labels?.[0]?.textContent.trim());field.focus();return;}
      field.value=value;field.removeAttribute('aria-invalid');
    }
    fn();
  }),button('CANCEL',render));}
  async function save(state,entry){
    if(working||!loaded)return;
    const token=seq, selected=tail, snapshot=loaded, buttonList=[...root.querySelectorAll('button,select,input')];
    if(context().book!==snapshot.book||context().generation!==snapshot.performanceGeneration){fail('MAINTENANCE RELOAD REQUIRED');return;}
    working=true;buttonList.forEach(x=>x.disabled=true);
    try{
      const result=await request('append',{tail:selected,expectedRevision:snapshot.revision,snapshot:snapshot.snapshot,state,entry,id:crypto.randomUUID()});
      if(!result?.saved)throw Error('SAVE NOT CONFIRMED');
      onSaved();
      if(token!==seq)return;
      await load(selected,snapshot.tails);
    }catch(e){if(token===seq){working=false;buttonList.forEach(x=>x.disabled=false);fail('SAVE FAILED · '+e.message+' · REFRESH BEFORE RETRY');}}
  }
  function baselineForm(){
    const b=getBaseline(),fields=formStart('AIRCRAFT BASELINE · RECONCILE EXISTING HISTORY');
    const time=field(fields,'CURRENT TOTAL HOURS HH:MM',total()===null?'':displayHours(total()),'duration');
    const last={};for(const c of Object.keys(intervals))last[c]=field(fields,'LAST COMPLIED NOMINAL '+c+' HOURS (0 = NONE; BLANK = UNKNOWN)',b?.lastNominal?.[c]==null?'':String(b.lastNominal[c]/60),'maintenance-hours');
    const cDate=field(fields,'LAST C · YYYY-MM-DD',b?.lastCDate??'','history-date');
    const alt=field(fields,'LAST ALTIMETER/STATIC · YYYY-MM-DD',b?.altimeterStatic??'','history-date');
    const trans=field(fields,'LAST TRANSPONDER · YYYY-MM-DD',b?.transponder??'','history-date');
    const first=choice(fields,'FIRST A AFTER MANUFACTURE PENDING? YES / NO / UNKNOWN',b?.firstA===true?'YES':b?.firstA===false?'NO':'UNKNOWN');
    const reason=field(fields,'BASELINE SOURCE / RECONCILIATION NOTE');
    controls(()=>{
      const n=parseHours(time.value),lastNominal={};
      if(n===null||loaded.summary.timed!==loaded.summary.completed||n<loaded.summary.minutes||!reason.value.trim()){fail('ENTER VALID TOTAL AND SOURCE; VERIFY F6');return;}
      for(const [c,input] of Object.entries(last)){
        if(!input.value.trim()){lastNominal[c]=null;continue;}
        if(!/^\d+$/.test(input.value)){fail('INVALID NOMINAL '+c);return;}
        const mark=Number(input.value)*60;
        try{nextMilestone(c,mark);if(mark>n+600)throw Error();}catch{fail('INVALID NOMINAL '+c);return;}
        lastNominal[c]=mark;
      }
      const dates=[cDate,alt,trans].map(i=>i.value.trim()||null);
      if(dates.some(d=>d&&(!addMonths(d,0)||d>today()))){fail('INVALID HISTORICAL DATE');return;}
      const f=first.value.trim().toUpperCase();
      if(!['YES','NO','UNKNOWN'].includes(f)||(f==='YES'&&lastNominal.A!==0)){fail('INVALID FIRST A STATUS');return;}
      const baseline={generation:loaded.performanceGeneration,offsetMinutes:n-loaded.summary.minutes,lastNominal,lastCDate:dates[0],altimeterStatic:dates[1],transponder:dates[2],firstA:f==='YES'?true:f==='NO'?false:null,sbModified:b?.sbModified??null};
      save({baseline},{kind:'BASELINE',actualMinutes:n,note:reason.value.trim(),date:today()});
    });
  }
  function inspectionForm(){
    const b=getBaseline(),n=total();
    if(n===null||!b){fail('RECONCILE BASELINE FIRST');return;}
    const rows=schedule(n,b,today());
    if(rows.some(r=>r.due===null)){fail('ESTABLISH HOURLY INSPECTION HISTORY FIRST');return;}
    const due=dueChecks(rows);
    if(!due.length){fail('NO INSPECTION WINDOW OPEN');return;}
    const fields=formStart('PERFORM VIRTUAL INSPECTION');
    const earliest=Math.min(...due.filter(r=>r.status!=='NOT DUE'&&r.status!=='UNKNOWN').map(r=>r.due));
    const choices=due.map(r=>{const label=node('label',r.check+' · '+r.status+' · '+displayHours(r.due));const check=node('input');check.type='checkbox';check.checked=r.due===earliest||(r.check==='C'&&r.status==='NOT DUE');label.prepend(check);fields.append(label);return {r,check};});
    const details=node('div');root.append(details);
    const draw=()=>{
      details.replaceChildren();
      const chosen=choices.filter(x=>x.check.checked).map(x=>x.r.check);
      // Calendar C is not a credit against an hourly milestone outside its window.
      const tasks=inspectionChecklist(chosen,{firstA:b.firstA!==false,sbModified:b.sbModified});
      for(const item of tasks){const label=node('label',item.id+' · '+item.label+' · VIRTUAL');const checkbox=node('input');checkbox.type='checkbox';checkbox.dataset.task=item.id;label.prepend(checkbox);details.append(label,node('br'));}
    };
    choices.forEach(x=>x.check.addEventListener('change',draw));draw();
    const note=field(fields,'OBSERVATIONS / DISCREPANCIES');
    controls(()=>{
      const selected=choices.filter(x=>x.check.checked).map(x=>x.r);
      const checklist=[...details.querySelectorAll('[data-task]')];
      if(!selected.length||!checklist.length||checklist.some(i=>!i.checked)){fail('CONFIRM EVERY APPLICABLE VIRTUAL TASK');return;}
      const completed=Object.fromEntries(selected.filter(r=>r.status!=='NOT DUE').map(r=>[r.check,r.due]));
      let lastNominal;
      try{validateConcurrent(rows,selected,b.lastNominal);lastNominal=completeMilestones(b.lastNominal,completed);}catch(e){fail(e.message);return;}
      save({baseline:{...b,lastNominal,lastCDate:selected.some(r=>r.check==='C')?today():b.lastCDate,firstA:selected.some(r=>r.check==='A')?false:b.firstA}},
        {kind:'INSPECTION',actualMinutes:n,date:today(),checks:selected.map(r=>r.check),completed,tasks:checklist.map(i=>i.dataset.task),note:note.value.trim(),virtual:true});
    });
  }
  function calendarForm(){
    const b=getBaseline(),n=total();if(n===null||!b){fail('RECONCILE BASELINE FIRST');return;}
    const fields=formStart('CALENDAR ITEMS · VIRTUAL RECORD');
    const items=calendarItems(b,today());const choices=items.map(x=>{const label=node('label',x.key.toUpperCase()+' · '+(x.due??'UNKNOWN'));const checkbox=node('input');checkbox.type='checkbox';label.prepend(checkbox);fields.append(label);return {x,checkbox};});
    controls(()=>{const selected=choices.filter(x=>x.checkbox.checked).map(x=>x.x.key);if(!selected.length){fail('SELECT COMPLETED ITEMS');return;}
      save({baseline:{...b,...Object.fromEntries(selected.map(k=>[k,today()]))}},{kind:'CALENDAR',actualMinutes:n,date:today(),items:selected,virtual:true});});
  }
  function sbForm(){
    const b=getBaseline();if(!b||total()===null){fail('RECONCILE BASELINE FIRST');return;}
    const fields=formStart('SB 53-3457 · MODIFICATION STATUS');
    const status=choice(fields,'COMPLIED? YES / NO / UNKNOWN',b.sbModified===true?'YES':b.sbModified===false?'NO':'UNKNOWN');
    const note=field(fields,'SOURCE / NOTE');
    controls(()=>{const s=status.value.trim().toUpperCase();if(!['YES','NO','UNKNOWN'].includes(s)||!note.value.trim()){fail('ENTER STATUS AND SOURCE');return;}
      save({baseline:{...b,sbModified:s==='YES'?true:s==='NO'?false:null}},{kind:'SB',date:today(),note:note.value.trim(),sb:'53-3457',status:s});});
  }
  function history(){
    heading();root.append(node('h3','MAINTENANCE HISTORY'));
    for(const item of loaded.history??[]){const e=item.entry??{};root.append(node('p',e.date+' · '+e.kind+' · '+displayHours(e.actualMinutes)+' H · '+(e.checks??e.items??[]).join(' / ')),node('small',e.note??''));}
    actionRow(root,button('RETURN',render));
  }
  return {open,close};
}
