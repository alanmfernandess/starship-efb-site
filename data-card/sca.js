// Starship simulator only. One step between acknowledged MAIN AFOB and the
// original TOD. No mutation of OFP, F6, PERF, selected regime or planned level.
import {classifyF6Leg,createF6LegProjector} from './f6-leg-performance.js';
import {climbChart,descentChart,CLIMB_CHART_PROFILE} from './f6-phase-charts.js';
import {FACTOR_LIMIT} from './perf-model.js';
import {supportsStep} from './sca-history.js';

export const SCA_VERSION='SCA_1';
const finite=Number.isFinite;
const positive=x=>finite(x)&&x>0;
const requireData=(ok,reason)=>{if(!ok)throw Error(reason);};
const unavailable=reason=>({status:'UNAVAILABLE',reason,recommendation:null});
const oat=(ft,delta)=>Math.max(-56.5,15-0.0065*ft*0.3048)+delta;
const validWind=p=>finite(p?.windFrom)&&p.windFrom>=0&&p.windFrom<=360&&finite(p.windKt)&&p.windKt>=0;
const validWx=p=>validWind(p)&&finite(p.isaDeviationC);
export const SCA_PROFILE=CLIMB_CHART_PROFILE+'+VMO_MINUS_25_CLEAN';
const available=x=>{requireData(x.status==='AVAILABLE',x.reason);return x;};
function transition(chart,alongTrackKt){
  // Equivalent mean along-track ground correction, not an upper-level wind.
  requireData(finite(alongTrackKt)&&Math.abs(alongTrackKt)<chart.distanceNm*60/chart.timeMinutes,'TRANSITION_WIND_REQUIRED');
  const distanceNm=chart.distanceNm+alongTrackKt*chart.timeMinutes/60;
  requireData([distanceNm,chart.burnLb,chart.timeMinutes].every(positive),'INVALID_TRANSITION');
  return {...chart,distanceNm};
}

// For fixed level and wind, dW/dx=-k*flow(W)/GS(W). Integrating the
// nominal projector over k*dx and dividing elapsed time by k applies the
// selected regime's flow factor at every mass evaluation, not to final burn.
function cruise(project,from,to,startFuelLb,regime,k){
  const result=available(project({from,to:{...to,distanceNm:to.distanceNm*k},startFuelLb,regime}));
  requireData(result.phase==='CRUISE'&&positive(result.timeMinutes)&&positive(result.burnLb),'INVALID_CRUISE');
  return {burnLb:result.burnLb,timeMinutes:result.timeMinutes/k};
}

function compare(s,model){
  const {points,anchor,regime,basis,weather,levels}=s;
  const {zfw,minimum,limits}=basis??{};
  const a=anchor?.sequence,end=points?.findIndex((p,i)=>i>a&&p?.ident==='TOD'&&p.type==='ltlg');
  requireData(Array.isArray(points)&&Number.isInteger(a)&&a>=0&&end>a&&points[a]?.stage==='CRZ'&&
    positive(anchor.fuelLb)&&Number.isSafeInteger(anchor.revision)&&anchor.revision>0&&positive(zfw)&&positive(minimum)&&positive(s.afterTodLb)&&
    positive(limits?.maxLanding)&&positive(limits?.tankCapacity)&&anchor.fuelLb<=limits.tankCapacity&&
    zfw+anchor.fuelLb<=limits.maxTakeoff&&positive(limits.maxTakeoff),'ANCHOR_OR_LIMITS');
  requireData(['MNOP','RCP'].includes(regime)&&s.antiIce==='off'&&s.iceAccumulation===false&&
    finite(s.factorPct)&&Math.abs(s.factorPct)<=FACTOR_LIMIT,'CONFIGURATION_OR_FACTOR');
  requireData(typeof s.flightId==='string'&&s.flightId&&weather?.flightId===s.flightId&&
    typeof weather.source==='string'&&weather.source.trim()&&Array.isArray(weather.legs)&&
    s.pressureLevelsConfirmed===true&&weather.anchorRevision===anchor.revision&&
    Number.isSafeInteger(weather.validFrom)&&Number.isSafeInteger(weather.validUntil)&&
    Number.isSafeInteger(s.asOf)&&weather.validFrom<=s.asOf&&s.asOf<weather.validUntil,'LEVEL_WEATHER_REQUIRED');
  requireData(s.profile===SCA_PROFILE&&s.cleanUninterruptedConfirmed===true,'STEP_PROFILE_REQUIRED');
  requireData(finite(s.maxDelayMinutes)&&s.maxDelayMinutes>=0,'DELAY_LIMIT_REQUIRED');
  requireData(validWx(points[a])&&points[a].sequence===a,'CURRENT_FIX_WEATHER_REQUIRED');
  const base=points[a].altitudeFt;
  requireData(Array.isArray(levels)&&levels.length>0&&levels.length<=16&&new Set(levels).size===levels.length&&
    levels.every(h=>Number.isInteger(h)&&h>base&&h<=39000)&&Number.isInteger(base)&&base>=5000,'INVALID_LEVELS');
  requireData(points.slice(a+1,end+1).every(p=>p?.altitudeFt===base),'MAIN_CRUISE_REQUIRED');
  const project=createF6LegProjector({zeroFuelWeightLb:zfw,antiIce:'off'});
  const candidates=[],rejected=[];
  const rows=new Map();
  requireData(points[a].sequence===a&&weather.legs.length===levels.length*(end-a),'LEVEL_WEATHER_REQUIRED');
  for(const w of weather.legs){
    requireData(w&&Number.isInteger(w.sequence)&&levels.includes(w.altitudeFt)&&w.sequence>a&&w.sequence<=end,'WEATHER_SCOPE');
    const key=w.sequence+'/'+w.altitudeFt;
    requireData(!rows.has(key),'DUPLICATE_WEATHER');rows.set(key,w);
  }
  for(let i=a+1;i<=end;i++){
    const p=points[i];
    requireData(positive(p.distanceNm)&&p.distanceNm<=2000,'LEG_DOMAIN');
    requireData(p.sequence===i&&finite(p.trackTrue)&&p.trackTrue>=0&&p.trackTrue<=360&&classifyF6Leg(points[i-1],p)==='CRUISE'&&validWx(p),'MAIN_CRUISE_REQUIRED');
    for(const h of levels)requireData(validWx(rows.get(i+'/'+h)),'LEVEL_WEATHER_REQUIRED');
  }
  function fly(k,step=null,correct=false){
    let fuel=anchor.fuelLb,minutes=0,verticalLb=0,guardLb=0,timeGuardMinutes=0;
    const debit=(lb,time)=>{fuel-=lb;minutes+=time;requireData(positive(lb)&&positive(time)&&positive(fuel)&&positive(minutes)&&finite(minutes),'FUEL_OR_TIME');};
    for(let i=a+1;i<=end;i++){
      const p=points[i],high=step&&i>step.sequence;
      if(!high){const leg=cruise(project,points[i-1],p,fuel,regime,k);debit(leg.burnLb,leg.timeMinutes);continue;}
      const h=step.altitudeFt,w=rows.get(i+'/'+h);
      let dx=p.distanceNm,down=null;
      function vertical(phase,leg){
        const m=correct?model?.[phase]:null;
        if(m){
          requireData(m.regime===regime&&m.tail===s.flightId.split('/').at(-1)&&supportsStep(m,{base,h,weight:zfw+fuel,isa:w.isaDeviationC}),'OUTSIDE_CALIBRATION');
          guardLb+=m.guardLb;timeGuardMinutes+=m.timeGuardMinutes;
        }
        const lb=leg.burnLb*(m?.ratio??1);
        debit(lb,leg.timeMinutes);verticalLb+=lb;
      }
      if(i===step.sequence+1){
        const up=transition(available(climbChart({fromAltitudeFt:base,toAltitudeFt:h,fromOatC:oat(base,p.isaDeviationC),
          toOatC:oat(h,w.isaDeviationC),initialClimbWeightLb:zfw+fuel,antiIce:'off',profile:CLIMB_CHART_PROFILE})),w.climbAlongKt);
        dx-=up.distanceNm;vertical('STEP_CLIMB',up);
      }
      if(i===end){
        down=transition(available(descentChart({fromAltitudeFt:h,toAltitudeFt:base,profile:'VMO_MINUS_25_CLEAN'})),w.descentAlongKt);
        dx-=down.distanceNm;
      }
      requireData(positive(dx),'INSUFFICIENT_DISTANCE');
      const leg=cruise(project,{...points[i-1],altitudeFt:h},{...p,altitudeFt:h,isaDeviationC:w.isaDeviationC,
        windKt:w.windKt,windFrom:w.windFrom,distanceNm:dx},fuel,regime,k);
      debit(leg.burnLb,leg.timeMinutes);
      if(down)vertical('STEP_DESCENT',down);
    }
    requireData(s.asOf+minutes*60000<=weather.validUntil,'WEATHER_EXPIRES_BEFORE_TOD');
    const arrivalLb=fuel-s.afterTodLb;
    return {burnLb:anchor.fuelLb-fuel,minutes,arrivalLb,verticalLb,guardLb,timeGuardMinutes,
      feasible:arrivalLb>=minimum&&zfw+arrivalLb<=limits.maxLanding};
  }
  const k=1+s.factorPct/100,nominal=fly(1),hold=k===1?nominal:fly(k);
  requireData(hold.feasible&&nominal.feasible,'HOLD_LIMITS');
  for(const altitudeFt of levels)for(let sequence=a;sequence<end;sequence++){
    const step={sequence,ident:points[sequence].ident,altitudeFt};
    try{
      const raw=fly(1,step),adjusted=k===1&&!model?raw:fly(k,step,true);
      requireData(raw.feasible&&adjusted.feasible,'ARRIVAL_LIMITS');
      candidates.push({...step,raw,adjusted,nominalSavingLb:nominal.burnLb-raw.burnLb,
        savingLb:hold.burnLb-adjusted.burnLb,deltaMinutes:adjusted.minutes-hold.minutes});
    }catch(e){rejected.push({...step,reason:e.message});}
  }
  const report={experimental:true,version:SCA_VERSION,regime,flightId:s.flightId,anchor,base,hold,nominal,candidates,rejected,
    factorPct:s.factorPct,weatherSource:weather.source,recommendation:null,status:'BLOCKED'};
  const block=reason=>({...report,reason});
  if(!candidates.length)return block('NO_SUPPORTED_STEP');
  if(rejected.length)return block('INCOMPLETE_COMPARISON');
  const best=key=>candidates.reduce((x,y)=>y[key]>x[key]?y:x);
  const winner=best('savingLb');
  if(best('nominalSavingLb')!==winner||(winner.savingLb>0)!==(winner.nominalSavingLb>0))return block('FACTOR_DISAGREEMENT');
  // No production evidence is bundled. Only a separately reviewed validation
  // envelope for this exact calculation may unlock the advisory.
  const v=s.validation;
  if(!v||v.version!==SCA_VERSION||v.flightId!==s.flightId||v.anchorRevision!==anchor.revision||
    v.regime!==regime||v.weatherSource!==weather.source||v.profile!==s.profile||
    v.reviewed!==true||!v.evidenceId?.trim()||
    !positive(v.errorLb)||!positive(v.timeErrorMinutes)||
    v.levels?.length!==levels.length||!levels.every(h=>v.levels.includes(h)))return block('VALIDATION_REQUIRED');
  const margin=v.errorLb+winner.adjusted.guardLb;
  if(winner.savingLb<=margin||winner.nominalSavingLb<=margin||
     candidates.some(c=>c!==winner&&(winner.savingLb-c.savingLb<=margin+c.adjusted.guardLb||
       winner.nominalSavingLb-c.nominalSavingLb<=margin)))return block('NO_ROBUST_ADVANTAGE');
  if(Math.max(winner.deltaMinutes,winner.raw.minutes-nominal.minutes)+v.timeErrorMinutes+winner.adjusted.timeGuardMinutes>s.maxDelayMinutes||
    [hold,nominal,winner.raw,winner.adjusted].some(x=>x.arrivalLb-margin<minimum||zfw+x.arrivalLb+margin>limits.maxLanding))
    return block('TIME_OR_RESERVE_MARGIN');
  return {...report,status:'ADVISORY',recommendation:{...winner,marginLb:margin,evidenceId:v.evidenceId}};
}

export function evaluateSca(scenario,model=null){
  try{return compare(scenario,model);}catch(e){return unavailable(e.message);}
}
