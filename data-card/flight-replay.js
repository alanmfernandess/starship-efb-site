import { parseClock } from './perf-model.js';
import { elapsedFrom } from './performance-phases.js';
import { isOperationalEvent } from './logbook-model.js';

const stages = [["off","OFF TAKEOFF"],["toc","TOC"],["tod","TOD"],["on","ON LANDING"]];
const airborne = ["TAKEOFF","CLIMB","CRUISE","DESCENT","APPROACH","LANDING"];

// F6 records UTC time of day only. Alignment to OFF is provisional, not a recorded calendar timestamp.
export function buildFlightReplay(entry,tail,reports){
  if(typeof tail!=='string'||!/^[A-Z0-9][A-Z0-9-]{0,15}$/.test(tail)||typeof entry?.id!=='string'||entry.id.split('/').length!==4||entry.id.split('/')[3]!==tail)return null;
  const points=entry.points??{};
  const anchor=points.off?.utc;
  const validAnchor=Number.isFinite(parseClock(anchor));
  const checkpoints=stages.filter(([key])=>points[key]).map(([key,label])=>({
    kind:'POINT',key,label,time:points[key].utc??'—',fuel:points[key].fuel,event:!!points[key].event,
    elapsed:validAnchor?elapsedFrom(anchor,points[key].utc):NaN
  }));
  let previous=-1;
  const validSequence=validAnchor&&checkpoints.every(p=>{
    if(!Number.isFinite(p.elapsed)||p.elapsed<=previous||p.elapsed>720)return false;
    previous=p.elapsed;return true;
  });
  const end=validSequence?checkpoints.find(p=>p.key==='on')?.elapsed??720:null;
  const own=reports.filter(r=>r.tail===tail&&r.id===entry.id).map(r=>({
    kind:isOperationalEvent(r)?'EVENT':'FAILURE',key:r.key,label:isOperationalEvent(r)?r.eventCategory:r.failure,
    time:r.time,date:r.date,phase:r.phase,description:r.symptom??'',action:r.action??'',
    status:isOperationalEvent(r)?'RECORDED':r.status==='RESOLVED'?'CLOSED':r.status,
    elapsed:validSequence?elapsedFrom(anchor,r.time):NaN
  }));
  const preflight=[],postflight=[],unplaced=[],timeline=validSequence?[...checkpoints]:[];
  for(const r of own){
    if(r.phase==='PREFLIGHT')preflight.push(r);
    else if(r.phase==='POSTFLIGHT')postflight.push(r);
    else if(validSequence&&airborne.includes(r.phase)&&Number.isFinite(r.elapsed)&&r.elapsed<=end)timeline.push(r);
    else unplaced.push(r);
  }
  const byDate=(a,b)=>(String(a.date??'')+' '+String(a.time??'')).localeCompare(String(b.date??'')+' '+String(b.time??''))||String(a.key).localeCompare(String(b.key));
  timeline.sort((a,b)=>a.elapsed-b.elapsed||(a.kind==='POINT'?0:1)-(b.kind==='POINT'?0:1)||String(a.key).localeCompare(String(b.key)));
  return {preflight:preflight.sort(byDate),timeline,postflight:postflight.sort(byDate),unplaced:unplaced.sort(byDate),
    unorderedPoints:validSequence?[]:checkpoints,aligned:validSequence,complete:validSequence&&!!points.on};
}
