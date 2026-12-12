// Research only. Not imported by the EFB; does not authorize RCP or any database write.
export const LEGACY_BASIS = "BEECHCRAFT MNOP · 1600 RPM · EFB V1";
export const LEGACY_PROFILE = "BLACK SQUARE STARSHIP";
export const RCP_APPROVED = false;
const tailPattern = /^[A-Z0-9][A-Z0-9-]{0,15}$/;
const flightPattern = /^\d{1,16}\/[A-Z]{4}\/[A-Z]{4}\/[A-Z0-9][A-Z0-9-]{0,15}$/;
export function factorScope({book,tail,regime}) {
  if(typeof book!=='string'||!book.trim()||typeof tail!=='string'||!tailPattern.test(tail)
    ||!['MNOP','RCP'].includes(regime)) throw new Error('INVALID FACTOR SCOPE');
  return JSON.stringify([book,tail,regime]);
}
// Preserve existing MNOP basis, without claiming retrospective verification of actual regime.
export function classifySample(sample) {
  if(!sample||typeof sample!=='object'||sample.profile!==LEGACY_PROFILE) return 'UNCLASSIFIED';
  if(!Object.hasOwn(sample,'regime')) return sample.basis===LEGACY_BASIS?'LEGACY_MNOP':'UNCLASSIFIED';
  if(sample.regime==='MNOP'&&sample.basis===LEGACY_BASIS&&sample.regimeEvidence==='MANUAL_STABLE_INTERVAL') return 'CONFIRMED_MNOP';
  // RCP basis/version and qualification rules intentionally not defined yet.
  return 'UNCLASSIFIED';
}
export function checkNewSample({tail,flight,sample}) {
  if(typeof tail!=='string'||!tailPattern.test(tail)||typeof flight!=='string'||!flightPattern.test(flight)
    ||flight.split('/')[3]!==tail||sample?.tail!==tail||sample?.flight!==flight) return 'INVALID FLIGHT SCOPE';
  if(sample.regime==='RCP') return 'RCP NOT QUALIFIED';
  if(classifySample(sample)!=='CONFIRMED_MNOP'||sample.stable!==true||sample.rpm!==1600)
    return 'CONFIRM ACTUAL STABLE MNOP INTERVAL';
  return null; // existing UTC/FOB, torque, bounds, idempotency and generation checks still required
}
export function scopedSamples(rows,{book,tail,regime}) {
  factorScope({book,tail,regime});
  if(regime==='RCP') return [];
  // Input rows are book-scoped by trusted server; explicit book required in this offline adapter.
  return rows.filter(row=>row.book===book&&row.tail===tail&&row.sample?.tail===tail
    &&typeof row.sample.flight==='string'&&flightPattern.test(row.sample.flight)
    &&row.sample.flight.split('/')[3]===tail
    &&['LEGACY_MNOP','CONFIRMED_MNOP'].includes(classifySample(row.sample)));
}
export function factorFor(registry,scope) {
  const key=factorScope(scope);
  if(scope.regime==='RCP')return {status:'LOCKED',factor:null,revision:null};
  const data=registry.get(key);
  if(!data)return {status:'DEFAULT',factor:0,revision:0};
  if(!Number.isFinite(data.factor)||Math.abs(data.factor)>5||!Number.isSafeInteger(data.revision)||data.revision<0)
    throw new Error('INVALID FACTOR STATE');
  return {status:'ACTIVE',factor:data.factor,revision:data.revision};
}
