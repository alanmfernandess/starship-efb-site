import { compareCruiseBasis } from './rcp-mission.js';
import { calibratedRcp } from './rcp-calibrated-projection.js';
const available = p => p?.status === 'PROTOTYPE_ONLY';
const reason = value => typeof value === 'string' ? value.replaceAll('_',' ') : 'DATA UNAVAILABLE';
export function cruiseComparison(route, basePlan, plan, antiIce, rcpFactor) {
  const side = route?.rcp;
  const valid = side?.schema === 'RCP_OFFLINE_V1';
  const nominal = valid ? side[antiIce] : {status:'UNAVAILABLE',reason:route?'RCP UPLINK UNAVAILABLE':'IMPORT STARSHIP OFP'};
  const rcp = valid ? calibratedRcp(side,rcpFactor,antiIce) : nominal;
  const basis = valid ? side.basis : null;
  let comparison = route ? compareCruiseBasis(basis,basePlan,rcp,plan) : null;
  if(route&&antiIce==='off'&&rcpFactor&&available(rcp)){
    const before=compareCruiseBasis(basis,basePlan,nominal,basePlan);
    const current=compareCruiseBasis(basis,plan,rcp,plan);
    comparison=before?.recommended!==current?.recommended
      ? {...current,status:'NO_RECOMMENDATION',recommended:undefined,reason:'PERF_FACTOR_CHANGES_DECISION'}
      : current;
  }
  return {rcp,basis,comparison};
}
export function createRcpView({$,units,format,plannedLevel,flightDuration,onSelectRcp,refresh}) {
  let selected='MNOP', key=null, route=null;
  const put=(id,value)=>{ $(id).textContent=value; };
  const weight=(value,digits=0,rounding='round')=>format(units.display(value,'weight'),digits,rounding);
  const mass=(value,digits=1)=>Number.isFinite(value)?weight(value,digits)+' '+units.label('weight'):'—';
  const signed=(value,digits=1)=>Number.isFinite(value)?(value>0?'+':'')+mass(value,digits):'—';
  const torque=value=>Number.isFinite(value)?format(value,1)+'%':'—';
  const select=name=>{
    if(name===selected||!route)return;
    if(name==='RCP'&&!onSelectRcp()){
      put('rcp-selection-note','FINISH OR DISCARD THE F6 SAMPLE FIRST');
      return;
    }
    selected=name;
    put('rcp-selection-note','');
    refresh();
  };
  $('select-mnop').addEventListener('click',()=>select('MNOP'));
  $('select-rcp').addEventListener('click',()=>select('RCP'));
  function render({route:current,basePlan,plan,factor,antiIce,rcpFactor}) {
    route=current;
    const nextKey=route?.key??null;
    if(key!==nextKey){key=nextKey;selected='MNOP';put('rcp-selection-note','');}
    const active=selected==='RCP';
    $('select-mnop').setAttribute('aria-pressed',String(!active));
    $('select-rcp').setAttribute('aria-pressed',String(active));
    $('select-rcp').disabled=!route;
    $('mnop-cruise-data').hidden=active;
    $('mnop-cruise-meta').hidden=active;
    $('rcp-cruise-data').hidden=!active;
    $('rcp-cruise-meta').hidden=!active;
    if(active)$('cruise-detail').hidden=true;
    put('rcp-selected',selected);
    const {rcp,basis,comparison}=cruiseComparison(route,basePlan,plan,antiIce,rcpFactor);
    const p=available(rcp)?rcp:null;
    const avg=p?.average;
    put('rcp-rpm',p?'1600 RPM':'—');
    put('rcp-level',Number.isFinite(p?.primaryLevelFt)?plannedLevel(p.primaryLevelFt):'—');
    put('rcp-tas',format(avg?.tas));
    put('rcp-gs',format(avg?.gs));
    put('rcp-isa',Number.isFinite(avg?.isa)?(avg.isa>=.5?'+':'')+format(avg.isa):'—');
    put('rcp-torque',torque(avg?.torque));
    put('rcp-flow',weight(avg?.fuelFlow,0,'ceil'));
    put('rcp-factor',antiIce==='off'&&Number.isFinite(rcpFactor)&&p?format(rcpFactor,1)+'%':'N/A');
    put('rcp-arrival',weight(p?.arrivalFuelLb,0,'floor'));
    put('rcp-margin-label',Number.isFinite(p?.minimumArrivalFuelLb)?'VS OFP MIN':'VS PLAN');
    put('rcp-margin',Number.isFinite(p?.vsPlanLb)?(units.display(p.vsPlanLb,'weight')>=1?'+':'')+weight(p.vsPlanLb,0,'floor'):'—');
    put('rcp-block',weight(p?.suggestedBlockFuelLb,0,'ceil'));
    put('rcp-time',flightDuration(p?.enrouteSeconds));
    const l=basis?.limits;
    const exceeds=!!(p&&l&&(l.block>l.tankCapacity||basis.tow>l.maxTakeoff||basis.zfw+p.arrivalFuelLb>l.maxLanding));
    const status=!active?'':!p?'RCP PROJECTION UNAVAILABLE · '+reason(rcp?.reason):
      exceeds?'RCP WEIGHT OR FUEL LIMIT EXCEEDED':Number.isFinite(p.minimumArrivalFuelLb)&&p.vsPlanLb<0?'RCP BELOW OFP MIN':
      p.minimumArrivalFuelLb==null?'OFP MINIMUM UNAVAILABLE':'RCP ESTIMATE AVAILABLE';
    put('rcp-status',status);
    put('rcp-warning',active&&p&&!Number.isFinite(p.suggestedBlockFuelLb)?'RCP BLOCK FUEL UNAVAILABLE':'');
    $('rcp-status').dataset.state=active&&(!p||exceeds||p?.vsPlanLb<0)?'bad':'';
    const levels=Array.isArray(p?.levels)?p.levels:[];
    $('rcp-detail').hidden=!active||levels.length<2;
    const rows=$('rcp-levels');rows.replaceChildren();
    if(active)for(const level of levels){
      const tr=rows.insertRow(),v=level.average;
      for(const value of [plannedLevel(level.altitudeFt),torque(v.torque),mass(v.fuelFlow,0)+'/h',format(v.tas)+' kt',format(v.gs)+' kt',format(v.isa)+' °C'])tr.insertCell().textContent=value;
    }
    for(const [name,proj] of [['mnop',plan],['rcp',p]]){
      put('compare-'+name+'-time',flightDuration(proj?.enrouteSeconds));
      put('compare-'+name+'-trip',mass(Number.isFinite(basis?.takeoff)&&Number.isFinite(proj?.arrivalFuelLb)?basis.takeoff-proj.arrivalFuelLb:NaN));
      put('compare-'+name+'-arrival',mass(proj?.arrivalFuelLb));
      put('compare-'+name+'-margin',signed(Number.isFinite(basis?.minimum)&&Number.isFinite(proj?.arrivalFuelLb)?proj.arrivalFuelLb-basis.minimum:NaN));
    }
    put('rcp-comparison-basis','SAME OFP · MNOP FACTOR '+format(factor,1)+'% · RCP '+(antiIce==='off'&&Number.isFinite(rcpFactor)&&p?'FACTOR '+format(rcpFactor,1)+'%':'NOMINAL / PRELIMINARY'));
    put('rcp-recommendation',!route?'IMPORT STARSHIP OFP':comparison?.recommended?'RECOMMENDED: '+comparison.recommended:'NO RECOMMENDATION');
    // RCP minus MNOP, before display rounding. Never subtract a missing projection.
    const diff=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)?a-b:NaN;
    const trip=Number.isFinite(basis?.takeoff)?diff(plan?.arrivalFuelLb,p?.arrivalFuelLb):NaN;
    const arrival=diff(p?.arrivalFuelLb,plan?.arrivalFuelLb);
    const time=diff(p?.enrouteSeconds,plan?.enrouteSeconds);
    put('compare-delta-time',Number.isFinite(time)?(time<0?'−':'+')+Math.round(Math.abs(time)/60)+' MIN':'—');
    put('compare-delta-trip',signed(trip));
    put('compare-delta-arrival',signed(arrival));
    put('compare-delta-margin',Number.isFinite(basis?.minimum)?signed(arrival):'—');
    const delta=Number.isFinite(comparison?.deltaFuelLb)&&Number.isFinite(comparison?.deltaTimeSeconds)
      ?'RCP − MNOP: '+signed(comparison.deltaFuelLb)+' FUEL · '+(comparison.deltaTimeSeconds>=0?'+':'−')+Math.round(Math.abs(comparison.deltaTimeSeconds)/60)+' MIN':'';
    put('rcp-comparison-reason',!route?'':[
      !p?'RCP: '+reason(rcp?.reason):'',
      comparison?.recommended?'':reason(comparison?.reason),
      delta
    ].filter(Boolean).join(' · '));
  }
  return {render};
}
