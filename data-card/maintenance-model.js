// Simulation only. Integer minutes are the authoritative unit. No real-aircraft release.
import { maintenanceCatalog } from './maintenance-catalog.js';
export const intervals = Object.freeze({A:100,B:200,C:600,D:2400});
export const firstDue = Object.freeze({A:100,B:200,C:600,D:4800});
export const toleranceMinutes = 600;
export const isMinutes = n => Number.isSafeInteger(n) && n>=0;
export function nextMilestone(check, lastNominal=0) {
  if(!Object.hasOwn(intervals,check)||!isMinutes(lastNominal)) throw Error('INVALID INSPECTION BASELINE');
  const first=firstDue[check]*60, period=intervals[check]*60;
  if(lastNominal===0)return first;
  if(lastNominal<first||(lastNominal-first)%period!==0)throw Error('INVALID INSPECTION MILESTONE');
  return lastNominal+period;
}
export function hourlyStatus(total, due) {
  if(!isMinutes(total)||!isMinutes(due))return 'UNKNOWN';
  if(total>due+toleranceMinutes)return 'OVERDUE';
  if(total>=due)return 'DUE';
  if(total>=due-toleranceMinutes)return 'WINDOW OPEN';
  return 'NOT DUE';
}
export function addMonths(date,months) {
  if(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isSafeInteger(months)||months<0)return null;
  const d=new Date(date+'T00:00:00Z');
  if(!Number.isFinite(+d)||d.toISOString().slice(0,10)!==date)return null;
  const day=d.getUTCDate();d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()+months);
  const end=new Date(+d);end.setUTCMonth(end.getUTCMonth()+1);end.setUTCDate(0);
  d.setUTCDate(Math.min(day,end.getUTCDate()));return d.toISOString().slice(0,10);
}
export function calendarStatus(date,due) {
  if(!addMonths(date,0)||!addMonths(due,0))return 'UNKNOWN';
  if(date>due)return 'OVERDUE';
  if(date===due)return 'DUE';
  return 'NOT DUE';
}
// Baseline uses an initialized or explicitly reconciled offset and generation.
export function totalMinutes(baseline, summary, generation) {
  if(!baseline||baseline.generation!==generation||!Number.isSafeInteger(baseline.offsetMinutes)
    ||!isMinutes(summary?.minutes)||!isMinutes(summary?.completed)||summary.timed!==summary.completed)return null;
  const n=baseline.offsetMinutes+summary.minutes;
  return isMinutes(n)?n:null;
}
// Earliest unresolved nominal milestone, not ceiling(current hours).
export function schedule(total, baseline, today) {
  return Object.keys(intervals).map(check=>{
    const last=baseline?.lastNominal?.[check];
    let due=null;
    try{if(last!==undefined&&last!==null)due=nextMilestone(check,last);}catch{}
    const dateDue=check==='C'?addMonths(baseline?.lastCDate,36):null;
    return {check,due,remaining:due===null||total===null?null:due-total,
      status:hourlyStatus(total,due),dateDue,calendarStatus:check==='C'?calendarStatus(today,dateDue):null};
  });
}
export function inspectionChecklist(checks,{firstA=false,sbModified=null}={}) {
  const selected=new Set(checks);
  return maintenanceCatalog.filter(item=>{
    if(item.conditional==='SB53-3457')return selected.has('B')||(selected.has('A')&&sbModified!==true);
    return item.checks.some(c=>selected.has(c))||(firstA&&selected.has('A')&&item.firstA);
  });
}
// An early or late inspection is logged at actual time, without sliding nominal due.
// One record can satisfy one explicitly named milestone of each class; missed milestones remain visible.
export function completeMilestones(lastNominal, completed) {
  const next={...lastNominal};
  for(const [check,nominal] of Object.entries(completed)){
    if(!Object.hasOwn(next,check)||next[check]===null||nextMilestone(check,next[check])!==nominal)throw Error('MILESTONE NOT NEXT');
    next[check]=nominal;
  }
  return next;
}

export function calendarItems(baseline,today) {
  return ['altimeterStatic','transponder'].map(key=>{
    const due=addMonths(baseline?.[key],24);
    return {key,due,status:calendarStatus(today,due)};
  });
}
export function dueChecks(rows) {
  return rows.filter(r=>['WINDOW OPEN','DUE','OVERDUE'].includes(r.status)||
    (r.check==='C'&&['DUE','OVERDUE'].includes(r.calendarStatus)));
}
export function parseHours(value) {
  if(typeof value!=='string'||!/^\d{1,7}:([0-5]\d)$/.test(value.trim()))return null;
  const [h,m]=value.trim().split(':').map(Number);
  return h*60+m;
}
export function displayHours(minutes) {
  return isMinutes(minutes)?Math.floor(minutes/60)+':'+String(minutes%60).padStart(2,'0'):'UNKNOWN';
}

export function validateConcurrent(rows,selected,lastNominal) {
  const selectedChecks=new Set(selected.map(r=>r.check));
  const selectedHourly=selected.filter(r=>r.status!=='NOT DUE'&&r.status!=='UNKNOWN');
  for(const row of selectedHourly){
    for(const lower of Object.keys(intervals).slice(0,Object.keys(intervals).indexOf(row.check))){
      const pending=rows.find(r=>r.check===lower);
      if(lastNominal[lower]===null||lastNominal[lower]===undefined||!pending||pending.due===null)
        throw Error('ESTABLISH INSPECTION BASELINE');
      if(pending.due<row.due)throw Error('RECORD EARLIER '+lower+' MILESTONE FIRST');
      if(pending.due===row.due&&!selectedChecks.has(lower))throw Error('CONCURRENT '+lower+' CHECK REQUIRED');
    }
  }
  return true;
}
export function maintenanceAttention(data,today) {
  const b=data?.state?.baseline;
  if(!b)return 'MAINTENANCE HISTORY INCOMPLETE';
  const n=totalMinutes(b,data.summary,data.performanceGeneration);
  if(n===null)return 'MAINTENANCE BASELINE RECONCILIATION REQUIRED';
  const rows=schedule(n,b,today),calendar=calendarItems(b,today);
  if(rows.some(r=>r.status==='OVERDUE'||r.calendarStatus==='OVERDUE')||calendar.some(r=>r.status==='OVERDUE'))return 'MAINTENANCE OVERDUE';
  if(dueChecks(rows).length||calendar.some(r=>r.status==='DUE'))return 'MAINTENANCE DUE';
  if(rows.some(r=>r.status==='UNKNOWN'||r.calendarStatus==='UNKNOWN')||calendar.some(r=>r.status==='UNKNOWN'))return 'MAINTENANCE HISTORY INCOMPLETE';
  return '';
}

// Virtual fleet commissioning: no imported pre-EFB hours and no completed letter checks.
// Calendar clocks start at the explicit virtual initialization date, not a recorded physical inspection.
export function defaultBaselineRecord(record, date) {
  if(record?.revision!==0||record.state!=null||!isMinutes(record.performanceGeneration)
    ||!isMinutes(record.summary?.minutes)||!isMinutes(record.summary?.completed)
    ||record.summary.timed!==record.summary.completed||!addMonths(date,0))return null;
  return {state:{baseline:{generation:record.performanceGeneration,offsetMinutes:0,
    lastNominal:{A:0,B:0,C:0,D:0},lastCDate:date,altimeterStatic:date,transponder:date,firstA:true,sbModified:null}},
    entry:{kind:'BASELINE',actualMinutes:record.summary.minutes,date,
    note:'AUTO ZERO BASELINE · VIRTUAL COMMISSIONING DATE FOR CALENDAR ITEMS · NO INSPECTIONS LOGGED'}};
}
// Uses existing revision/snapshot checks; concurrent devices cannot overwrite each other.
export async function readMaintenanceWithDefault(call,action,values,date,newId) {
  const record=await call(action,values);
  if(!['read','status'].includes(action)||!values?.tail)return record;
  const initial=defaultBaselineRecord(record,date);
  if(!initial)return record;
  try{
    const result=await call('append',{tail:values.tail,expectedRevision:record.revision,
      snapshot:record.snapshot,...initial,id:newId()});
    if(!result?.saved)throw Error('SAVE NOT CONFIRMED');
  }catch(error){
    // An ambiguous response or racing initialization may already have committed.
    const current=await call(action,values);
    if(current?.revision>0&&current.state?.baseline)return current;
    throw error;
  }
  const current=await call(action,values);
  if(!current?.state?.baseline)throw Error('MAINTENANCE RELOAD REQUIRED');
  return current;
}
