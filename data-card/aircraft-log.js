import { elapsedFrom } from './performance-phases.js';
import { isOperationalEvent } from './logbook-model.js';

export function aircraftTails(active,reports,remote) {
  return [...new Set([active,...reports.map(r=>r.tail),...remote].filter(t=>typeof t==='string'&&/^[A-Z0-9][A-Z0-9-]{0,15}$/.test(t)))].sort();
}

export function flightRecord(row,tail) {
  const [stamp,origin,destination,registration,...extra]=String(row?.flight??'').split('/');
  if(registration!==tail||extra.length||!/^\d{1,16}$/.test(stamp)||!/^[A-Z]{4}$/.test(origin)||!/^[A-Z]{4}$/.test(destination))return null;
  const date=new Date(Number(stamp)*1000);
  const points=row.points??{};
  const complete=!!points.off&&!!points.on;
  const elapsed=complete?elapsedFrom(points.off.utc,points.on.utc):NaN;
  const fuel=complete&&Number.isFinite(points.off.fuel)&&Number.isFinite(points.on.fuel)?points.off.fuel-points.on.fuel:NaN;
  const minutes=Number.isFinite(elapsed)&&elapsed>0&&elapsed<=720?elapsed:null;
  return {id:row.flight,route:origin+' / '+destination,ofpDate:Number.isFinite(date.getTime())?date.toISOString().slice(0,10):'—',
    points,complete,maintenanceEligible:row.f5Off!==false&&row.f5On!==false,minutes,fuel:Number.isFinite(fuel)&&fuel>=0?fuel:null};
}

export function aircraftSummary(tail,flights,reports) {
  const unique=new Map();
  for(const row of flights){const flight=flightRecord(row,tail);if(flight)unique.set(flight.id,flight);}
  const entries=[...unique.values()];
  const completed=entries.filter(f=>f.complete&&f.maintenanceEligible);
  const own=reports.filter(r=>r.tail===tail);
  return {entries,completed:completed.length,minutes:completed.reduce((n,f)=>n+(f.minutes??0),0),
    timed:completed.filter(f=>f.minutes!==null).length,
    fuel:completed.reduce((n,f)=>n+(f.fuel??0),0),fueled:completed.filter(f=>f.fuel!==null).length,
    reports:own.filter(r=>!isOperationalEvent(r)).length,open:own.filter(r=>!isOperationalEvent(r)&&r.status==='OPEN').length,events:own.filter(isOperationalEvent).length};
}
