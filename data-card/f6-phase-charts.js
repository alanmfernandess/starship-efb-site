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

// V2: manual scan readings, checked visually and against dark-pixel runs.
// Original 2012x1334, normalized 1496x992; crops left (40,205)-(820,738)
// enlarged to 1170x800, right (910,205)-(1437,738) enlarged to 1054x1066.
// Low origin guides are occluded; no extension beyond digitized support.
const climbAltitudeTraces=[
  [4000,[[550,768],[650,768],[750,765],[850,765],[895,767],[945,766],[970,764],[995,758],[1020,754]]],
  [8000,[[480,736],[550,735],[650,735],[750,733],[820,732],[870,730],[895,728],[920,723],[945,715],[970,702]]],
  [12000,[[410,704],[470,701],[520,701],[570,701],[620,700],[670,699],[720,700],[770,698],[795,696],[820,692],[845,685],[870,673],[895,658],[920,638]]],
  [16000,[[345,671],[420,671],[470,671],[520,669],[570,666],[620,666],[670,664],[695,663],[720,659],[745,655],[770,646],[795,631],[820,615],[845,590],[855,575]]],
  [18000,[[315,656],[370,656],[420,655],[470,654],[520,652],[570,651],[620,647],[645,645],[670,642],[695,636],[720,627],[745,617],[770,600],[795,574],[820,547]]],
  [20000,[[285,640],[320,638],[370,636],[420,635],[470,635],[520,635],[570,628],[620,624],[645,617],[670,610],[695,599],[720,583],[745,565],[770,533],[795,495]]],
  [22000,[[255,625],[320,623],[370,622],[420,618],[445,617],[520,610],[570,604],[595,598],[620,591],[645,581],[670,567],[695,548],[720,518],[745,485],[765,448]]],
  [24000,[[225,608],[270,606],[320,605],[370,600],[420,598],[445,593],[470,590],[520,582],[570,570],[595,560],[620,547],[645,533],[670,508],[695,472],[720,427],[734,398]]],
  [26000,[[190,593],[220,589],[270,587],[320,584],[370,580],[420,572],[445,569],[470,562],[520,548],[570,527],[595,511],[620,487],[645,454],[670,412],[695,354],[702,334]]],
  [28000,[[160,576],[220,569],[270,566],[320,561],[370,552],[420,539],[445,531],[470,521],[520,500],[570,455],[595,420],[620,381],[645,337],[670,287],[695,229]]],
  [29000,[[145,565],[220,556],[270,551],[320,544],[370,535],[420,517],[445,509],[470,497],[520,467],[570,403],[595,358],[620,308],[645,246],[670,181],[680,146]]],
  [31000,[[115,546],[170,538],[220,531],[270,523],[320,511],[370,491],[420,466],[445,452],[470,432],[520,371],[570,250],[595,154],[620,35]]],
  [33000,[[85,525],[120,514],[170,505],[220,495],[270,482],[320,476],[370,430],[420,396],[445,370],[470,323],[520,188],[550,82],[565,10]]],
  [35000,[[55,500],[120,477],[170,466],[220,453],[270,428],[320,390],[370,345],[420,279],[445,198],[470,80],[483,10]]],
  [37000,[[35,479],[120,441],[170,417],[220,390],[270,356],[320,299],[370,177],[400,55],[412,10]]],
  [39000,[[35,442],[120,389],[170,354],[220,319],[270,243],[300,135],[320,62],[327,10]]],
  [41000,[[35,376],[100,337],[120,322],[170,260],[200,190],[220,116],[242,10]]]
];
const climbMassGuides=[
  [11000,[[10,604],[100,554],[200,498],[300,440],[400,384],[500,327],[600,271],[650,242],[690,220],[735,195],[800,159],[850,130],[880,113]]],
  [12000,[[10,1010],[50,900],[100,808],[150,741],[200,681],[250,624],[300,573],[350,525],[400,478],[450,432],[500,393],[550,352],[600,314],[650,278],[690,250],[735,219],[800,175],[850,141],[880,120]]],
  [13000,[[316,1037],[350,842],[400,650],[450,539],[500,474],[550,415],[600,365],[650,319],[690,285],[735,250],[800,197],[850,157],[880,134]]],
  [14000,[[390,1036],[400,980],[450,773],[500,628],[550,520],[600,442],[650,376],[690,331],[735,285],[800,222],[850,178],[880,151]]],
  [14900,[[470,1038],[500,860],[550,650],[600,530],[650,445],[690,391],[735,340],[800,265],[850,211],[880,183]]]
];
export const CLIMB_CHART_PROFILE='ITT_800_1600_RPM';
export const CLIMB_CHART_BASIS='CLIMB_NOMOGRAM_DIRECT_V2';
export const CLIMB_START_TAXI_TAKEOFF_LB=110;
function interpolateGuides(guides,key,coordinate){
  if(!inRange(key,guides[0][0],guides.at(-1)[0]))return null;
  const i=guides.findIndex(p=>p[0]>=key);
  if(guides[i][0]===key)return interpolate(guides[i][1],coordinate);
  const [a,p]=guides[i-1],[b,q]=guides[i];
  const u=interpolate(p,coordinate),v=interpolate(q,coordinate);
  return u===null||v===null?null:u+(v-u)*(key-a)/(b-a);
}
export function climbCumulativeDirect({altitudeFt,oatC,initialClimbWeightLb,antiIce,profile}={}){
  if(profile!==CLIMB_CHART_PROFILE||!['on','off'].includes(antiIce))return fail('CLIMB_PROFILE_UNCONFIRMED');
  if(!inRange(altitudeFt,0,41000)||!inRange(initialClimbWeightLb,11000,14900)||!Number.isFinite(oatC))return fail('CLIMB_OUTSIDE_DIGITIZED_DOMAIN');
  const correctedOat=oatC+(antiIce==='on'?10:0);
  if(!inRange(correctedOat,-90,60))return fail('CLIMB_OAT_OUTSIDE_CHART');
  if(altitudeFt===0)return {status:'AVAILABLE',basis:CLIMB_CHART_BASIS,timeMinutes:0,burnLb:0,distanceNm:0};
  if(altitudeFt<4000)return fail('CLIMB_LOW_ALTITUDE_UNRESOLVED');
  const leftX=(correctedOat+90)*(819-40)*1.5/150;
  const leftY=interpolateGuides(climbAltitudeTraces,altitudeFt,leftX);
  if(leftY===null)return fail('CLIMB_AMBIENT_TRACE_UNAVAILABLE');
  const rightY=leftY*4/3;
  if(rightY>880)return fail('CLIMB_WEIGHT_GUIDES_OCCLUDED');
  const rightX=interpolateGuides(climbMassGuides,initialClimbWeightLb,rightY);
  if(rightX===null)return fail('CLIMB_WEIGHT_TRACE_UNAVAILABLE');
  const x=910+rightX/2;
  const burnLb=interpolate(climbFuelX,x),distanceNm=interpolate(climbDistanceX,x);
  if(burnLb===null||distanceNm===null||!inRange(x,915,1434))return fail('CLIMB_RULER_OUTSIDE_DIGITIZED_DOMAIN');
  return {status:'AVAILABLE',basis:CLIMB_CHART_BASIS,timeMinutes:(x-915)*60/519,burnLb,distanceNm};
}
export function climbChart({fromAltitudeFt,toAltitudeFt,fromOatC,toOatC,initialClimbWeightLb,antiIce,profile}={}){
  if(!Number.isFinite(fromAltitudeFt)||!Number.isFinite(toAltitudeFt)||toAltitudeFt<=fromAltitudeFt)return fail('CLIMB_ALTITUDE_ORDER');
  // Use the same phase-start weight for both cumulative readings.
  const common={initialClimbWeightLb,antiIce,profile};
  const start=climbCumulativeDirect({...common,altitudeFt:fromAltitudeFt,oatC:fromOatC});
  if(start.status!=='AVAILABLE')return start;
  const end=climbCumulativeDirect({...common,altitudeFt:toAltitudeFt,oatC:toOatC});
  if(end.status!=='AVAILABLE')return end;
  const result=differences(end,start);
  if(Object.values(result).some(x=>!Number.isFinite(x)||x<=0))return fail('CLIMB_TRACE_INCONSISTENT');
  return {status:'AVAILABLE',basis:CLIMB_CHART_BASIS,...result};
}
// Explicit caller-supplied context; no implicit phase start or live UI integration.
export function createClimbLegProjector({contextForLeg,otherwise=()=>fail('PHASE_MODEL_UNAVAILABLE')}={}){
  if(typeof contextForLeg!=='function'||typeof otherwise!=='function')throw TypeError('CLIMB CONTEXT RESOLVER REQUIRED');
  return leg=>{
    if(leg.to?.stage!=='CLB')return otherwise(leg);
    const context=contextForLeg(leg);
    if(!context)return fail('CLIMB_ANCHOR_UNAVAILABLE');
    return climbChart({...context,fromAltitudeFt:leg.from?.altitudeFt,toAltitudeFt:leg.to?.altitudeFt});
  };
}
