const reportId = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
export const eventCategories = ["WEATHER","OPERATIONAL","ATC","PERFORMANCE","SYSTEM","MAINTENANCE","OBSERVATION"];
export const eventPhases = ["PREFLIGHT","TAXI","TAKEOFF","CLIMB","CRUISE","DESCENT","APPROACH","LANDING","POSTFLIGHT"];

export function isOperationalEvent(record){return record?.recordType==='EVENT';}

export function validEventFields(record){
  if(!eventCategories.includes(record.eventCategory)||!eventPhases.includes(record.phase)
    ||!/^\d{4}-\d{2}-\d{2}$/.test(record.date??'')||!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(record.time??'')
    ||typeof record.symptom!=='string'||!record.symptom.trim()||record.symptom.length>240
    ||typeof record.action!=='string'||record.action.length>240)return false;
  const date=new Date(record.date+'T00:00:00Z');
  return Number.isFinite(date.getTime())&&date.toISOString().slice(0,10)===record.date;
}

export function eventFlightValid(record){
  return typeof record.tail==='string'&&/^[A-Z0-9][A-Z0-9-]{0,15}$/.test(record.tail)
    &&typeof record.id==='string'&&/^\d{1,16}\/[A-Z]{4}\/[A-Z]{4}\/[A-Z0-9][A-Z0-9-]{0,15}$/.test(record.id)
    &&record.id.split('/')[3]===record.tail;
}

export function operationalEventRecord(flight,fields,key){
  const record={key,id:flight.id,tail:flight.tail,route:flight.route,recordType:'EVENT',
    eventCategory:fields.eventCategory,phase:fields.phase,date:fields.date,time:fields.time,
    symptom:fields.symptom.trim(),action:fields.action.trim(),status:'RESOLVED',failure:'EVENT · '+fields.eventCategory};
  if(!eventFlightValid(record)||!validEventFields(record))throw new Error('CHECK EVENT DATA');
  return record;
}

export function validLogbookReport(report) {
  return reportId.test(report?.key ?? '') && ['id','tail','route','failure','phase','date','time','status']
    .every(key => typeof report[key] === 'string')
    && (!isOperationalEvent(report) || (eventFlightValid(report) && validEventFields(report) && report.status==='RESOLVED' && report.failure==='EVENT · '+report.eventCategory))
    && (!report.timeline || (Array.isArray(report.timeline) && report.timeline.every(event =>
      ['id','at','kind','note'].every(key => typeof event?.[key] === 'string'))));
}

export function mergeLogbookReports(local, incoming) {
  const records = new Map(local.map(record => [record.key, record]));
  for (const report of incoming) {
    if (!validLogbookReport(report)) continue;
    const existing = records.get(report.key);
    const newer = !existing || (report.updatedAt ?? '') >= (existing.updatedAt ?? '') ? report : existing;
    const timeline = [...new Map([...(existing?.timeline ?? []), ...(report.timeline ?? [])]
      .map(event => [event.id, event])).values()].sort((a,b)=>a.at.localeCompare(b.at) || a.id.localeCompare(b.id));
    records.set(report.key, { ...newer, timeline });
  }
  return [...records.values()].sort((a,b) => (b.date+' '+b.time).localeCompare(a.date+' '+a.time));
}

export function appendLogEvent(report, kind, note = '') {
  const at = new Date().toISOString();
  return { ...report, updatedAt:at,
    timeline:[...(report.timeline ?? []), { id:crypto.randomUUID(), at, kind, note }] };
}
