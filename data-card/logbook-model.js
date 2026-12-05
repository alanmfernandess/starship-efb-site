const reportId = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
export function validLogbookReport(report) {
  return reportId.test(report?.key ?? '') && ['id','tail','route','failure','phase','date','time','status']
    .every(key => typeof report[key] === 'string')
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
