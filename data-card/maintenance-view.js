import { finalizeEntry } from './field-entry.js';
import {intervals,nextMilestone,totalMinutes,schedule,calendarItems,inspectionChecklist,completeMilestones,parseHours,displayHours,addMonths,dueChecks,validateConcurrent} from './maintenance-model.js';
const node=(tag,text='')=>Object.assign(document.createElement(tag),{textContent:text});
const today=()=>new Date().toISOString().slice(0,10);
export function createMaintenanceView(root,request,context,onSaved=()=>{}){
  let seq=0,tail='',loaded=null,working=false;
  const validTail=t=>/^[A-Z0-9][A-Z0-9-]{0,15}$/.test(t);
  function close(){seq++;loaded=null;working=false;root.replaceChildren();}
  function button(label,fn){const b=node('button',label);b.type='button';b.addEventListener('click',fn);return b;}
  function table(parent,headers,rows=[],kind=''){
    const t=node('table');t.className='amm-table '+kind;
    if(headers.length){const head=t.createTHead(),r=head.insertRow();for(const h of headers){const cell=node('th',h);cell.scope='col';r.append(cell);}}
    const body=t.createTBody();
    for(const row of rows)addRow(body,row);
    parent.append(t);return body;
  }
  function addRow(body,values){
    const row=body.insertRow();
    for(const value of values){const cell=row.insertCell();if(typeof value==='string')cell.textContent=value;else if(value!=null)cell.append(value);}
    return row;
  }
  function section(parent,title){parent.append(node('h3',title));}
  function field(parent,label,value='',kind='text'){
    const wrap=node('label',label),input=node('input');input.type='text';input.value=value;
    input.autocomplete='off';input.spellcheck=false;input.dataset.keyboard=kind;input.inputMode='none';
    const max={duration:10,'history-date':10,'maintenance-hours':7,text:2000};
    input.maxLength=max[kind]??2000;
    if(kind==='duration')input.placeholder='H...H:MM';
    if(kind==='history-date')input.placeholder='YYYY-MM-DD';
    wrap.append(input);wrap.className='amm-field';parent.append(wrap);return input;
  }
  function choice(parent,label,value){
    const wrap=node('div');wrap.className='amm-choice';wrap.append(node('span',label));
    const group=node('div');group.className='amm-choice-buttons';group.setAttribute('role','group');group.setAttribute('aria-label',label);
    const choices=['YES','NO','UNKNOWN'].map(text=>button(text,()=>{value=text;sync();}));
    function sync(){choices.forEach(b=>b.setAttribute('aria-pressed',String(b.textContent===value)));}
    group.append(...choices);wrap.append(group);parent.append(wrap);sync();
    return {get value(){return value;}};
  }
  function toggle(label,checked=false,states=['PENDING','COMPLETE']){
    const b=button('',()=>{set(!b.checked);b.dispatchEvent(new Event('change',{bubbles:true}));});
    b.className='amm-toggle';b.setAttribute('aria-label',label);
    Object.defineProperty(b,'checked',{get:()=>b.getAttribute('aria-pressed')==='true'});
    function set(active){b.setAttribute('aria-pressed',String(active));b.textContent=states[active?1:0];}
    set(checked);return b;
  }
  function actionRow(parent,...buttons){const r=node('div');r.className='log-actions amm-actions';r.append(...buttons);parent.append(r);}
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
  function heading(active='OVERVIEW'){
    root.replaceChildren();
    const label=node('h3','AIRCRAFT REGISTRATION');root.append(label);
    const tails=node('div');tails.className='amm-tail-buttons';tails.setAttribute('role','group');tails.setAttribute('aria-label','Aircraft registration');
    for(const t of loaded.tails){const b=button(t,()=>{if(t!==tail)load(t,loaded.tails);});b.setAttribute('aria-pressed',String(t===tail));tails.append(b);}
    root.append(tails,button('REFRESH',()=>load(tail,loaded.tails)),node('small','SIMULATION ONLY · NOT AIRWORTHINESS RELEASE'));
    const nav=node('nav');nav.className='amm-navigation';nav.setAttribute('aria-label','Maintenance sections');
    for(const [name,fn] of [['OVERVIEW',render],['AIRCRAFT BASELINE',baselineForm],['PERFORM INSPECTION',inspectionForm],['CALENDAR ITEMS',calendarForm],['SERVICE BULLETINS',sbForm],['MAINTENANCE HISTORY',history]]){
      const b=button(name,fn);b.setAttribute('aria-current',String(active===name));nav.append(b);
    }
    root.append(nav);
  }
  function getBaseline(){return loaded?.state?.baseline??null;}
  function total(){return totalMinutes(getBaseline(),loaded.summary,loaded.performanceGeneration);}
  function render(){
    heading();
    const baseline=getBaseline(),hours=total(),rows=schedule(hours,baseline,today());
    section(root,'AIRCRAFT STATUS');
    table(root,['ITEM','VALUE'],[
      ['TOTAL AIRFRAME TIME',displayHours(hours)+' H'],
      ['RECORDED F6 TIME',displayHours(loaded.summary.minutes)+' H'],
      ['AIRCRAFT BASELINE',displayHours(baseline?.offsetMinutes)+' H'],
      ['RECORDED FLIGHTS',String(loaded.summary.completed)]
    ],'amm-values');
    if(loaded.history?.some(x=>x.entry?.kind==='BASELINE'&&x.entry.note?.startsWith('AUTO ZERO BASELINE')))root.append(node('small','INITIAL CALENDAR CLOCKS USE VIRTUAL COMMISSIONING DATE · NOT A PHYSICAL INSPECTION RECORD'));
    if(hours===null)fail('BASELINE OR F6 RECONCILIATION REQUIRED');
    section(root,'SCHEDULED INSPECTIONS');
    const checks=table(root,['CHK','DUE H','REMAIN H','STATUS'],rows.map(row=>[row.check,displayHours(row.due),row.remaining===null?'UNKNOWN':(row.remaining<0?'-':'')+displayHours(Math.abs(row.remaining)),row.status]),'amm-checks');
    checks.querySelectorAll('tr').forEach((tr,i)=>{tr.dataset.check=rows[i].check;});
    section(root,'CALENDAR LIMITS');
    const c=rows.find(r=>r.check==='C');
    table(root,['ITEM','DUE DATE','STATUS'],[['CHECK C',c?.dateDue??'UNKNOWN',c?.calendarStatus??'UNKNOWN'],...calendarItems(baseline,today()).map(item=>[item.key==='altimeterStatic'?'ALTIMETER / STATIC':'TRANSPONDER',item.due??'UNKNOWN',item.status])],'amm-calendar');
    if(hours!==null&&dueChecks(rows).length)root.append(node('p','INSPECTION WINDOW OPEN OR OVERDUE'));
  }
  function formStart(title,active){heading(active);section(root,title);const fields=node('div');fields.className='amm-fields';root.append(fields);return fields;}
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
    working=true;const disabledBefore=buttonList.map(x=>x.disabled);buttonList.forEach(x=>x.disabled=true);
    try{
      const result=await request('append',{tail:selected,expectedRevision:snapshot.revision,snapshot:snapshot.snapshot,state,entry,id:crypto.randomUUID()});
      if(!result?.saved)throw Error('SAVE NOT CONFIRMED');
      onSaved();
      if(token!==seq)return;
      await load(selected,snapshot.tails);
    }catch(e){if(token===seq){working=false;buttonList.forEach((x,i)=>x.disabled=disabledBefore[i]);fail('SAVE FAILED · '+e.message+' · REFRESH BEFORE RETRY');}}
  }
  function baselineForm(){
    const b=getBaseline(),fields=formStart('AIRCRAFT BASELINE · RECONCILE EXISTING HISTORY','AIRCRAFT BASELINE');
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
    const fields=formStart('PERFORM VIRTUAL INSPECTION','PERFORM INSPECTION');
    const earliest=Math.min(...due.filter(r=>r.status!=='NOT DUE'&&r.status!=='UNKNOWN').map(r=>r.due));
    const choices=due.map(r=>({r,check:toggle('CHECK '+r.check,r.due===earliest||(r.check==='C'&&r.status==='NOT DUE'),['NOT SELECTED','SELECTED'])}));
    table(fields,['CHK','DUE H','STATUS','SELECT'],choices.map(({r,check})=>[r.check,displayHours(r.due),r.status,check]),'amm-selection');
    const details=node('div');details.className='amm-task-details';root.append(details);
    const draw=()=>{
      details.replaceChildren();
      const chosen=choices.filter(x=>x.check.checked).map(x=>x.r.check);
      // Calendar C is not a credit against an hourly milestone outside its window.
      const tasks=inspectionChecklist(chosen,{firstA:b.firstA!==false,sbModified:b.sbModified});
      section(details,'VIRTUAL INSPECTION CHECKLIST');
      const progress=node('p');
      const controls=tasks.map(item=>{const b=toggle(item.id+' · '+item.label);b.dataset.task=item.id;return b;});
      function updateProgress(){progress.textContent=controls.filter(b=>b.checked).length+' / '+controls.length+' ITEMS COMPLETE';}
      controls.forEach(b=>b.addEventListener('change',updateProgress));updateProgress();
      let zone=null,body;
      tasks.forEach((item,i)=>{
        if(item.zone!==zone){zone=item.zone;section(details,zone);body=table(details,['ID','INSPECTION ITEM','STATUS'],[],'amm-tasks');}
        addRow(body,[item.id,item.label,controls[i]]);
      });
      details.append(progress);
    };
    choices.forEach(x=>x.check.addEventListener('change',draw));draw();
    const notes=node('div');notes.className='amm-fields';root.append(notes);
    const note=field(notes,'OBSERVATIONS / DISCREPANCIES');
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
    const fields=formStart('CALENDAR ITEMS · VIRTUAL RECORD','CALENDAR ITEMS');
    const items=calendarItems(b,today());const choices=items.map(x=>({x,checkbox:toggle(x.key==='altimeterStatic'?'ALTIMETER / STATIC':'TRANSPONDER',false,['NOT SELECTED','COMPLETE'])}));
    table(fields,['ITEM','LAST DATE','DUE DATE','RECORD'],choices.map(({x,checkbox})=>[x.key==='altimeterStatic'?'ALTIMETER / STATIC':'TRANSPONDER',b[x.key]??'UNKNOWN',x.due??'UNKNOWN',checkbox]),'amm-calendar-record');
    controls(()=>{const selected=choices.filter(x=>x.checkbox.checked).map(x=>x.x.key);if(!selected.length){fail('SELECT COMPLETED ITEMS');return;}
      save({baseline:{...b,...Object.fromEntries(selected.map(k=>[k,today()]))}},{kind:'CALENDAR',actualMinutes:n,date:today(),items:selected,virtual:true});});
  }
  function sbForm(){
    const b=getBaseline();if(!b||total()===null){fail('RECONCILE BASELINE FIRST');return;}
    const fields=formStart('SB 53-3457 · MODIFICATION STATUS','SERVICE BULLETINS');
    table(fields,['REFERENCE','VALUE'],[['SERVICE BULLETIN','53-3457'],['TASK','K.12'],['IF NOT MODIFIED','100 H'],['IF MODIFIED','200 H']],'amm-values');
    const status=choice(fields,'COMPLIED? YES / NO / UNKNOWN',b.sbModified===true?'YES':b.sbModified===false?'NO':'UNKNOWN');
    const note=field(fields,'SOURCE / NOTE');
    controls(()=>{const s=status.value.trim().toUpperCase();if(!['YES','NO','UNKNOWN'].includes(s)||!note.value.trim()){fail('ENTER STATUS AND SOURCE');return;}
      save({baseline:{...b,sbModified:s==='YES'?true:s==='NO'?false:null}},{kind:'SB',date:today(),note:note.value.trim(),sb:'53-3457',status:s});});
  }
  function history(){
    heading('MAINTENANCE HISTORY');section(root,'MAINTENANCE HISTORY');
    const body=table(root,['DATE','RECORD','TIME H'],[],'amm-history');
    for(const item of loaded.history??[]){const e=item.entry??{};addRow(body,[e.date??'UNKNOWN',e.kind??'UNKNOWN',displayHours(e.actualMinutes)]);
      const detail=body.insertRow(),cell=detail.insertCell();cell.colSpan=3;
      cell.append(node('small',[ (e.checks??e.items??[]).join(' / '),e.note??''].filter(Boolean).join(' · ')));}
    if(!loaded.history?.length)addRow(body,['—','NO RECORDS','—']);
    actionRow(root,button('RETURN',render));
  }
  return {open,close};
}
