export function metarBody(report, airportIcao) {
  if (typeof report !== 'string' || typeof airportIcao !== 'string') return null;
  const tokens = report.toUpperCase().trim().split(/\s+/);
  if (tokens[0] === 'METAR' || tokens[0] === 'SPECI') tokens.shift();
  if (tokens[0] !== airportIcao.toUpperCase()) return null;
  const remarks = tokens.indexOf('RMK');
  return remarks < 0 ? tokens : tokens.slice(0, remarks);
}

export function steadyMetarWind(tokens) {
  const pattern = /^(\d{3}|VRB)(\d{2,3})(G\d{2,3})?KT$/;
  const match = tokens?.find(token => pattern.test(token))?.match(pattern);
  // The runway input represents one sustained speed. Gusts still require explicit entry.
  if (!match || match[3]) return null;
  return { from: match[1] === 'VRB' ? 'VRB' : Number(match[1]), speedKt: Number(match[2]) };
}
