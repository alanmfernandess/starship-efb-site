import { readTrace } from './takeoff-segment.js';
import { hasRunwayWindInputs, runwayWind } from './wind.js';

export const MAX_LANDING_WEIGHT_LB = 13680;
const valid = (x, a, b) => Number.isFinite(x) && x >= a && x <= b;
const mix = (a, b, f) => a + (b - a) * f;

// AFM 5-72: VREF is tabulated and the chart example rounds 107.62 to 108 KIAS.
const vrefTable = [[11000,107],[12000,111],[13000,115],[13680,118],[14900,121]];
export function landingVref(weightLb) {
  return valid(weightLb, 11000, 14900) ? readTrace(vrefTable, weightLb) : null;
}

// Chart ordinate coordinates from the 130 dpi renders of PDF pp. 235, 237–239.
// Each ambient trace is in [x pixel, y pixel], ordered from SL to 10,000 ft.
const distanceAmbient = [
  [[154,718],[400,680]], [[141,709],[385,669]], [[122,701],[370,657]],
  [[108,691],[357,645]], [[93,680],[342,630]], [[79,670],[326,616]],
];
const approachAmbient = [
  [[249,299],[395,320],[472,336],[497,354],[532,392],[566,424]],
  [[224,310],[382,334],[447,347],[480,370],[510,395],[548,437]],
  [[205,322],[360,344],[426,358],[456,381],[492,410],[528,449]],
  [[185,336],[337,357],[387,369],[430,393],[474,425],[507,464]],
  [[164,347],[306,366],[359,377],[410,405],[454,436],[487,476]],
  [[136,359],[263,376],[294,384],[350,413],[403,441],[467,490]],
];
const balkedAmbient = [
  [[240,355],[378,367],[477,380],[493,393],[516,430],[533,461]],
  [[221,362],[358,375],[452,390],[471,407],[495,442],[514,472]],
  [[205,368],[328,382],[422,398],[450,424],[477,458],[496,488]],
  [[187,378],[301,391],[390,406],[421,434],[450,466],[479,508]],
  [[172,388],[274,400],[357,411],[390,441],[424,474],[464,526]],
  [[153,396],[240,408],[309,418],[345,449],[390,492],[446,548]],
];

function ambient(traces, altitudeFt, oatC, xAtMinus40, xAt60) {
  if (!valid(altitudeFt, -2000, 10000) || !Number.isFinite(oatC)) return null;
  const altitude = Math.max(0, altitudeFt) / 2000;
  const a = traces[Math.floor(altitude)];
  const b = traces[Math.ceil(altitude)];
  const f = altitude % 1;
  const input = xAtMinus40 + (oatC + 40) * (xAt60 - xAtMinus40) / 100;
  const min = mix(a[0][0], b[0][0], f);
  const max = mix(a.at(-1)[0], b.at(-1)[0], f);
  if (input > max) return null;
  const x = Math.max(input, min);
  const sharedMin = Math.max(a[0][0], b[0][0]);
  const sharedMax = Math.min(a.at(-1)[0], b.at(-1)[0]);
  function onTrace(trace) {
    if (x < sharedMin) return mix(trace[0][0], sharedMin, (x - min) / (sharedMin - min));
    if (x > sharedMax) return mix(sharedMax, trace.at(-1)[0], (x - sharedMax) / (max - sharedMax));
    return x;
  }
  return mix(readTrace(a, onTrace(a)), readTrace(b, onTrace(b)), f);
}

function ambientWithReference(traces, altitudeFt, oatC, xMin, xMax, example) {
  const base = ambient(traces, altitudeFt, oatC, xMin, xMax);
  if (base === null) return null;
  const [referenceAltitude, ordinate] = example;
  const influence = (x, a, c, b) => x < a || x > b ? 0 : x <= c ? (x - a) / (c - a) : (b - x) / (b - c);
  // Reuse the arrow ordinate printed at 32 °C as a local interpolation
  // point, with zero effect at the surrounding altitude and OAT guides.
  const fraction = influence(oatC, 25, 32, 37) * influence(altitudeFt, 4000, referenceAltitude, 6000);
  return base + fraction * (ordinate - ambient(traces, referenceAltitude, 32, xMin, xMax));
}

// Transfer the fractional position between adjacent guides through each panel.
function project(y, guides, xs, setting) {
  if (y === null) return null;
  const pairs = guides.map(([ref, ...row]) => [ref, readTrace(xs.map((x, i) => [x, row[i]]), setting)]);
  return readTrace(pairs, y);
}

function projectWeight(y, guides, weightLb) {
  return project(y, guides.map(([ref, light, heavy]) => [ref, light, ref, heavy]),
    [11000, MAX_LANDING_WEIGHT_LB, 15000], weightLb);
}

// 5-72 weight panel read at 13,680 lb, 11,000 lb and 15,000 lb.
const distanceWeight = [
  [614.4,674,591],[641.1,693,617],[667.8,711.5,646],[692.1,731,676],[718.3,752,701.7],
];
// 5-72 slope panel. Positive numeric slope means uphill throughout the EFB.
const distanceSlope = [
  [593,504,555,593,620,640], [623,540,587,623,651,674], [653,570,618,653,678,704],
  [684,602,647,684,708,735], [716,634,677,716,741,764], [750,669,713,750,774,792],
];
// 5-72 wind panel. 50% headwind and 150% tailwind are already reflected in these guides.
const distanceWind = [
  [507,438,566],[553,491,608],[601,540,650],[650,592,691],
  [696,642,736],[744,694,781],[791,749,825],
];
const antiSkidGuides = [
  [480,372],[519,417],[556,464],[594,512],[633,561],[673,612],
  [711,662],[749,710],[788,758],[826,808],
];

export function landingDistance({ oatC, altitudeFt, weightLb, slopePct, headwindKt, antiSkid }) {
  if (!valid(weightLb, 11000, 14900) || !valid(slopePct, -2, 2) || !valid(headwindKt, -10, 30)
      || !['on','off'].includes(antiSkid)) return null;
  let y = ambientWithReference(distanceAmbient, altitudeFt, oatC, 63, 431, [4502, 663]);
  y = projectWeight(y, distanceWeight, weightLb);
  if (Math.abs(slopePct) > 1e-9) y = project(y, distanceSlope, [-2,-1,0,1,2], slopePct);
  if (Math.abs(headwindKt) > 1e-9) {
    // Insert the reference coordinate at calm wind between the two independent wind families.
    y = project(y, distanceWind.map(([ref, tail, head]) => [ref, tail, ref, head]), [-10,0,30], headwindKt);
  }
  if (antiSkid === 'off' && y !== null) y = readTrace(antiSkidGuides, y);
  return valid(y, 310, 876) ? 1000 + (876 - y) * 4500 / 566 : null;
}

// 5-68: fitted isotherms, ordinate at x=504 and slope dy/dx. Use the
// manufacturer's structural cap when the intersection lies to its right.
const weightIsotherms = [
  [15,303,.890],[20,364,.930],[25,428,.890],[30,499,.850],
  [35,579,.818],[40,667,.794],[45,763,.746],[50,869,.738],
];
export function landingWeightLimit({ oatC, gearAltitudeFt, antiIce }) {
  if (!valid(gearAltitudeFt, -2000, 10000) || !Number.isFinite(oatC) || !['on','off'].includes(antiIce)) return null;
  const altitude = Math.max(0, gearAltitudeFt);
  if (oatC > Math.min(50, 52 - altitude * .0019812)) return null;
  const y = 917 - altitude * .065;
  const weights = weightIsotherms.map(([temp, intercept, slope]) => {
    const x = 504 + (y - intercept) / slope;
    return [temp, 11000 + (x - 100) * 4000 / 472];
  });
  const raw = readTrace(weights, Math.max(15, oatC));
  if (raw === null || raw < 11000) return null;
  return Math.min(MAX_LANDING_WEIGHT_LB, raw) - (antiIce === 'on' ? 800 : 0);
}

// 5-70 and 5-71: measured pairs [ordinate at 13,680 lb, at 11,000 lb, at 15,000 lb].
// The guide ending at the bottom of the graph is omitted where a projection
// would require following it beyond that edge.
const approachWeight = [
  [287,159,331],[315,195,355],[342,230,379],[368,266,404],
  [396,301,429],[423,336,453],[451,370,479],[477,403,503],
];
const balkedWeight = [
  [348,222,399],[377,250,425],[406,281,452],[434,313,480],
  [462,344,507],[490,377,536],[519,410,563],[545,442,589],
];
const balkedGradient = [[217,35],[239,30],[283,25],[346,20],[427,15],[520,10],[623,5]];

function climbOrdinate(traces, guides, altitudeFt, oatC, weightLb, xMin, xMax, ordinate) {
  if (!valid(weightLb, 11000, 14900)) return null;
  const y = ambientWithReference(traces, altitudeFt, oatC, xMin, xMax, [5500, ordinate]);
  return projectWeight(y, guides, weightLb);
}

export function landingClimb({ gearExtensionOatC, gearExtensionAltitudeFt, gearRetractionOatC, gearRetractionAltitudeFt, weightLb, antiIce, oeiNormalIce = false }) {
  if (!['on','off'].includes(antiIce)) return { oeiGradient: null, balkedRate: null, balkedGradient: null };
  const approachY = climbOrdinate(approachAmbient, approachWeight, gearRetractionAltitudeFt, gearRetractionOatC, weightLb, 128, 603, 423);
  const balkedY = climbOrdinate(balkedAmbient, balkedWeight, gearExtensionAltitudeFt, gearExtensionOatC, weightLb, 135, 573, 452.5);
  // AFM 5-70, notes 1–2: normal ice with anti-ice ON costs 4.0 pp total, not 4.8.
  // No chart correction is supplied for accumulated ice with anti-ice OFF.
  const icePenalty = oeiNormalIce === true ? (antiIce === 'on' ? 4 : null)
    : oeiNormalIce === false ? (antiIce === 'on' ? .8 : 0) : null;
  const oeiGradient = icePenalty !== null && valid(approachY, 159, 503)
    ? (503 - approachY) * 13 / 344 - icePenalty : null;
  if (!valid(balkedY, 216, 589)) return { oeiGradient, balkedRate: null, balkedGradient: null };
  const ratePerPixel = 2500 / 372;
  const adjustedY = balkedY + (antiIce === 'on' ? 100 / ratePerPixel : 0);
  const balkedRate = 3500 - (adjustedY - 216) * ratePerPixel;
  return { oeiGradient, balkedRate, balkedGradient: readTrace(balkedGradient, adjustedY) };
}

// FAA AC 91-79B, Table 3-1 (p. 3-3), turboprop row. AFM 5-72 includes
// propeller drag from ground fine after touchdown. The factors include 15%.
const landingDistanceFactors = new Map([
  ['5-grooved', 1.92], ['5-smooth', 2.00], ['4', 2.20], ['3', 2.40], ['2', 2.70], ['1', 2.90],
]);

export function analyzeLanding(input) {
  const { oatC, altitudeFt, weightLb, gearExtensionAltitudeFt, gearExtensionOatC, slopePct, windKt, windFrom,
    runwayHeading, ldaFt, antiIce, antiSkid, surface, runway, rwycc } = input;
  const windReady = hasRunwayWindInputs(windKt, windFrom, runwayHeading);
  let wind = null;
  if (windReady) {
    try { wind = runwayWind(windKt, windFrom, runwayHeading); } catch (error) {
      if (!(error instanceof RangeError)) throw error;
    }
  }
  const slopeAndWeatherReady = windReady && [oatC, altitudeFt, weightLb, slopePct].every(Number.isFinite);
  const nonDry = surface === 'wet' || surface === 'contaminated';
  const factor = nonDry ? landingDistanceFactors.get(rwycc) : undefined;
  // The generic estimate models normal braking. The AFM's anti-skid OFF
  // correction is a dry-runway result (AFM 4-29–4-30 and 5-72).
  const distanceIssue = !nonDry ? null
    : rwycc === '0' ? 'nil'
    : factor === undefined ? 'rwycc'
    : antiSkid !== 'on' ? 'anti-skid' : null;
  const canReadDryChart = surface === 'dry' || (nonDry && distanceIssue === null);
  const dryDistance = canReadDryChart && wind ? landingDistance({ ...input, headwindKt: wind.along }) : null;
  const distance = dryDistance === null ? null : dryDistance * (factor ?? 1);
  const hasLda = Number.isFinite(ldaFt) && ldaFt > 0 && /^(0[1-9]|[12]\d|3[0-6])[LRC]?$/.test(runway);
  const margin = distance !== null && hasLda ? ldaFt - distance : null;
  const limit = landingWeightLimit({ oatC: gearExtensionOatC, gearAltitudeFt: gearExtensionAltitudeFt, antiIce });
  const climb = landingClimb(input);
  const weightState = weightLb > MAX_LANDING_WEIGHT_LB || (limit !== null && weightLb > limit) ? 'fails'
    : ![weightLb, gearExtensionAltitudeFt, gearExtensionOatC].every(Number.isFinite) ? 'waiting'
      : limit === null || weightLb < 11000 ? 'outside' : 'meets';
  const surfaceSupported = surface === 'dry' || surface === 'unknown' || nonDry;
  const outside = !surfaceSupported || distanceIssue === 'nil' || distanceIssue === 'anti-skid'
    || (canReadDryChart && slopeAndWeatherReady && distance === null);
  const distanceState = outside ? 'outside' : margin === null ? 'waiting' : margin < 0 ? 'fails' : 'meets';
  return { vref: landingVref(weightLb), distance, margin, limit, climb, wind, weightState, distanceState, distanceIssue };
}
