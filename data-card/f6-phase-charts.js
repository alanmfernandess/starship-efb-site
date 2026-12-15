// F6 only. Digitized owner-provided Starship charts, 2026-12-14.
// Coordinates are in normalized image pixels; see docs/performance/f6-phase-charts.md.
// No rounding before subtraction, no extrapolation, no SimBrief fuel fields.
const inRange=(x,a,b)=>Number.isFinite(x)&&x>=a&&x<=b;
const interpolate=(pairs,x)=>{
  if(!inRange(x,pairs[0][0],pairs.at(-1)[0]))return null;
  const i=pairs.findIndex(p=>p[0]>=x);
  if(pairs[i][0]===x)return pairs[i][1];
  const [a,u]=pairs[i-1],[b,v]=pairs[i];
  return u+(v-u)*(x-a)/(b-a);
};
const fail=reason=>({status:'UNAVAILABLE',reason,burnLb:null});
const differences=(a,b)=>({
  timeMinutes:a.timeMinutes-b.timeMinutes,burnLb:a.burnLb-b.burnLb,distanceNm:a.distanceNm-b.distanceNm
});

// Descent image rotated clockwise, normalized to 992 x 1520.
// The two straight trace segments meet at 5,000 ft.
const descentAltitudeX=[[0,168],[5000,326],[41000,914]];
const descentFuelX=[[168,0],[190,10],[212,20],[234,30],[256,40],[277,50],[300,60],[324,70],[348,80],[373,90],[398,100],[425,110],[451,120],[478,130],[507,140],[538,150],[569,160],[600,170],[633,180],[668,190],[711,200],[758,210],[815,220],[894,230]];
const descentDistanceX=[[168,0],[265,10],[349,20],[427,30],[500,40],[569,50],[634,60],[696,70],[760,80],[823,90],[885,100],[949,110]];
function descentCumulative(altitudeFt){
  // Conservative overlap of the curve and both readable scales; do not extend fuel ruler.
  if(!inRange(altitudeFt,0,39000))return null;
  const x=interpolate(descentAltitudeX,altitudeFt);
  return {timeMinutes:(x-168)*25/(958-168),burnLb:interpolate(descentFuelX,x),distanceNm:interpolate(descentDistanceX,x)};
}
export function descentChart({fromAltitudeFt,toAltitudeFt,profile}={}){
  if(profile!=='VMO_MINUS_25_CLEAN')return fail('DESCENT_PROFILE_UNCONFIRMED');
  if(!inRange(fromAltitudeFt,0,39000)||!inRange(toAltitudeFt,0,39000)||fromAltitudeFt<=toAltitudeFt)return fail('DESCENT_OUTSIDE_DIGITIZED_DOMAIN');
  const result=differences(descentCumulative(fromAltitudeFt),descentCumulative(toAltitudeFt));
  return {status:'AVAILABLE',basis:'DESCENT_CHART_2000_FPM_VMO_MINUS_25_V1',...result};
}

// Partial, deliberately restricted transcription of climb nomogram.
// Not a complete phase model; only exact FL260 and interpolation between 4000/8000 ft.
// These traces are NOT enabled for F6 planning until full digitization and review.
const climbLowAmbient=[
  [4000,[[20,716],[30,715]]],
  [8000,[[20,693],[30,686]]]
];
const climb26Ambient=[[-25,574],[-20,562],[-15,548]];
// Independent horizontal fuel/distance rulers, not linear functions of time.
const climbFuelX=[[915,0],[953,100],[1004,200],[1062,300],[1129,400],[1215,500],[1316,600],[1422,700]];
const climbDistanceX=[[915,0],[975,20],[1028,40],[1078,60],[1126,80],[1170,100],[1214,120],[1255,140],[1297,160],[1339,180],[1377,200],[1417,220],[1454,240]];
// 13,000 lb guide near the printed example; dense arrows obscure the low end.
// Restrict the ordinate domain to the read interval.
const climb13000Y=[[548,1059],[562,1048],[600,1018],[660,974],[708,936],[737,915]];
function climbAmbientY(altitudeFt,oatC){
  if(altitudeFt===26000)return interpolate(climb26Ambient,oatC);
  if(!inRange(altitudeFt,4000,8000))return null;
  const a=interpolate(climbLowAmbient[0][1],oatC),b=interpolate(climbLowAmbient[1][1],oatC);
  return a===null||b===null?null:a+(b-a)*(altitudeFt-4000)/4000;
}
function climbCumulative(altitudeFt,oatC){
  const y=climbAmbientY(altitudeFt,oatC);
  if(y===null)return null;
  const x=interpolate(climb13000Y,y);
  if(x===null)return null;
  return {timeMinutes:(x-915)*60/(1434-915),burnLb:interpolate(climbFuelX,x),distanceNm:interpolate(climbDistanceX,x)};
}
export function readPartialClimbChart({fromAltitudeFt,toAltitudeFt,fromOatC,toOatC,initialClimbWeightLb,antiIce='off'}={}){
  if(initialClimbWeightLb!==13000||!['off','on'].includes(antiIce)||!Number.isFinite(fromOatC)||!Number.isFinite(toOatC)||!Number.isFinite(fromAltitudeFt)||!Number.isFinite(toAltitudeFt)||fromAltitudeFt>=toAltitudeFt)return fail('CLIMB_PARTIAL_DOMAIN');
  const correction=antiIce==='on'?10:0;
  const a=climbCumulative(toAltitudeFt,toOatC+correction),b=climbCumulative(fromAltitudeFt,fromOatC+correction);
  if(!a||!b)return fail('CLIMB_PARTIAL_DOMAIN');
  const result=differences(a,b);
  if(Object.values(result).some(x=>!Number.isFinite(x)||x<0))return fail('CLIMB_TRACE_INCONSISTENT');
  // The 110 lb note is separate from airborne fuel, not a per-leg addition.
  return {status:'PARTIAL_RESEARCH_ONLY',basis:'CLIMB_CHART_PARTIAL_13000_LB',...result,startTaxiTakeoffAllowanceLb:110};
}

// Compatible with createFuelBaseline / forecastFuel; caller must explicitly establish
// a planned clean descent at the chart profile, not just infer it from a DSC marker.
export function createDescentLegProjector({profileForLeg,otherwise=()=>fail('PHASE_MODEL_UNAVAILABLE')}={}){
  if(typeof profileForLeg!=='function'||typeof otherwise!=='function')throw TypeError('PROFILE RESOLVER REQUIRED');
  return leg=>{
    if(leg.to?.stage!=='DSC')return otherwise(leg);
    return descentChart({fromAltitudeFt:leg.from?.altitudeFt,toAltitudeFt:leg.to?.altitudeFt,profile:profileForLeg(leg)});
  };
}
