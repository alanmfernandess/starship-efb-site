// RCP release gate remains hard-locked until source and F6 approval.
export function cruiseComparisonView({basePlan=null,research=null,antiIce="off",objective="economy",hasRoute=false}={}){
 const finite=Number.isFinite;
 const value=(r,k)=>finite(r?.[k])?r[k]:null;
 const minimum=finite(basePlan?.minimumArrivalFuelLb)&&basePlan.minimumArrivalFuelLb>=0?basePlan.minimumArrivalFuelLb:null;
 const fallback=basePlan?{regime:"MNOP",status:"RESEARCH_ESTIMATE",levelBurnLb:value(basePlan,"cruiseBurnLb"),arrivalFuelLb:value(basePlan,"arrivalFuelLb"),enrouteSeconds:value(basePlan,"enrouteSeconds"),reserveMarginLb:minimum===null||!finite(basePlan.arrivalFuelLb)?null:basePlan.arrivalFuelLb-minimum}:null;
 const absent=regime=>({regime,status:"NOT_EVALUATED"});
 const source=research?.schemaVersion===1&&research.basis==="NOMINAL_RESEARCH"&&research.rcpApproved===false?research.byAntiIce?.[antiIce]?.[objective]:null;
 const validMinimum=source?.minimumArrivalFuelLb===null||(finite(source?.minimumArrivalFuelLb)&&source.minimumArrivalFuelLb>=0);
 const rows=source?.results;
 const validRow=r=>r&&["MNOP","RCP"].includes(r.regime)&&(r.status==="NOT_EVALUATED"||(r.status==="RESEARCH_ESTIMATE"&&finite(r.levelBurnLb)&&r.levelBurnLb>=0&&finite(r.arrivalFuelLb)&&Number.isSafeInteger(r.enrouteSeconds)&&r.enrouteSeconds>0));
 const usable=hasRoute&&source?.status==="RESEARCH_COMPARISON"&&source.objective===objective&&validMinimum&&Array.isArray(rows)&&rows.length===2&&rows.every(validRow)&&new Set(rows.map(r=>r.regime)).size===2&&(minimum===null||source.minimumArrivalFuelLb!==null&&Math.abs(source.minimumArrivalFuelLb-minimum)<=1e-6);
 const min=usable?source.minimumArrivalFuelLb:minimum;
 const normalized=(regime)=>{const r=usable?rows.find(r=>r.regime===regime):regime==="MNOP"?fallback:null;if(!r||r.status!=="RESEARCH_ESTIMATE")return {...absent(regime),reason:r?.reason??(regime==="RCP"?"RCP_DATA_NOT_APPROVED":"NO_DATA")};const complete=finite(r.levelBurnLb)&&r.levelBurnLb>=0&&finite(r.arrivalFuelLb)&&Number.isSafeInteger(r.enrouteSeconds)&&r.enrouteSeconds>0;return {regime,status:complete?"RESEARCH_ESTIMATE":"NOT_EVALUATED",levelBurnLb:value(r,"levelBurnLb"),arrivalFuelLb:value(r,"arrivalFuelLb"),enrouteSeconds:value(r,"enrouteSeconds"),reserveMarginLb:min===null||!finite(r.arrivalFuelLb)?null:r.arrivalFuelLb-min,eligibility:!complete?"NOT_EVALUATED":r.arrivalFuelLb<0?"FUEL_SHORTFALL":min===null?"MINIMUM_UNKNOWN":r.arrivalFuelLb<min?"BELOW_INPUT_MINIMUM":"MEETS_INPUT_MINIMUM"}};
 const modes=hasRoute?[normalized("MNOP"),normalized("RCP")]:[absent("MNOP"),absent("RCP")];
 const eligible=modes.filter(r=>r.eligibility==="MEETS_INPUT_MINIMUM");
 let message=!hasRoute?"IMPORT STARSHIP OFP":!usable?"RCP DATA NOT APPROVED":min===null?"OFP MINIMUM UNKNOWN":!eligible.length?"NO ELIGIBLE ESTIMATE":"";
 let researchPreference=null;
 if(usable&&min!==null&&eligible.length===1){researchPreference=eligible[0].regime;message="ONLY ELIGIBLE ESTIMATE · "+researchPreference;}
 if(usable&&eligible.length===2){const d=objective==="speed"?eligible[0].enrouteSeconds-eligible[1].enrouteSeconds:eligible[1].arrivalFuelLb-eligible[0].arrivalFuelLb;if(Math.abs(d)<=1)message="RESEARCH TIE";else{researchPreference=d>0?"RCP":"MNOP";message="RESEARCH "+(objective==="speed"?"SPEED":"ECONOMY")+" · "+researchPreference;}}
 const delta=usable&&modes.every(r=>r.status==="RESEARCH_ESTIMATE")?{fuelLb:modes[1].arrivalFuelLb-modes[0].arrivalFuelLb,seconds:modes[1].enrouteSeconds-modes[0].enrouteSeconds}:null;
 // Hard gate: neither a payload nor a research preference authorizes RCP selection.
 return {activeMode:"MNOP",rcpSelectable:false,suggestedMode:null,researchPreference,modes,message,minimumArrivalFuelLb:min,delta,researchAvailable:!!usable};
}

/**
 * F2 adapter for the qualified SimBrief envelope. A qualified dataset is
 * necessary but insufficient: F6 must report a current compatible book,
 * flight and model release. No caller can use research as an active plan.
 * The comparison helper is reused internally for nominal/minimum checks;
 * the v2 envelope is never relabeled as research in the interface.
 */
export function qualifiedRcpView({basePlan=null,payload=null,antiIce='off',objective='economy',
  hasRoute=false,tail=null,flightId=null,capability=null,context=null}={}){
  const fail=(reason,comparison=null)=>({plan:null,reason,comparison,qualified:false,selectable:false});
  if(!hasRoute||payload?.schemaVersion!==2||payload.basis!=='QUALIFIED_NOMINAL'||payload.rcpApproved!==true||
    typeof payload.releaseVersion!=='string'||!payload.releaseVersion.trim()||
    !tail||!flightId||payload.tail!==tail||payload.flightId!==flightId)return fail('RCP DATA NOT APPROVED');
  const source=payload.byAntiIce?.[antiIce]?.[objective];
  const min=payload.minimumArrivalFuelLb;
  if(min!==null&&(!Number.isFinite(min)||min<0))return fail('INVALID RCP MINIMUM');
  if(!source||source.minimumArrivalFuelLb!==min||
    (Number.isFinite(basePlan?.minimumArrivalFuelLb)&&Math.abs(basePlan.minimumArrivalFuelLb-min)>1e-6)||
    (Number.isFinite(basePlan?.minimumArrivalFuelLb)&&min===null))return fail('RCP MINIMUM MISMATCH');
  const comparison=cruiseComparisonView({basePlan,research:{...payload,schemaVersion:1,basis:'NOMINAL_RESEARCH',rcpApproved:false},
    antiIce,objective,hasRoute});
  if(!comparison.researchAvailable)return fail('RCP PROJECTION INVALID');
  const blocked=reason=>({...fail(reason,comparison),qualified:true});
  const summary=comparison.modes.find(r=>r.regime==='RCP');
  if(summary?.status!=='RESEARCH_ESTIMATE')return blocked(summary?.reason??'RCP NOT EVALUATED');
  if(summary.eligibility!=='MEETS_INPUT_MINIMUM')return blocked(summary.eligibility??'OFP MINIMUM UNKNOWN');
  const row=source.results.find(r=>r.regime==='RCP');
  // Reuse the nominal card adapter's checks, with a nonempty, finite set of levels.
  const avg=a=>a&&['gs','fuelFlow','tas','torque','isa'].every(k=>Number.isFinite(a[k]))&&
    a.gs>0&&a.tas>0&&a.fuelFlow>0&&a.torque>=0;
  if(!row||!avg(row.average)||!Array.isArray(row.levels)||!row.levels.length||
    !row.levels.every(l=>Number.isFinite(l.altitudeFt)&&l.altitudeFt>=0&&l.altitudeFt<=41000&&avg(l.average))||
    !row.levels.some(l=>l.altitudeFt===row.primaryLevelFt))return blocked('RCP CARD DATA INCOMPLETE');
  if(!Number.isSafeInteger(row.levelSeconds)||row.levelSeconds<=0||
    !Number.isSafeInteger(source.plan?.transitionSeconds)||source.plan.transitionSeconds<0||
    !Number.isFinite(source.plan?.transitionBurnLb)||source.plan.transitionBurnLb<0)
    return blocked('RCP PHASE REFERENCE INCOMPLETE');
  if(capability?.status!=='READY'||capability.calibrationProtocol!==2||
    capability.tail!==tail||capability.flightId!==flightId||capability.releaseVersion!==payload.releaseVersion||
    typeof context?.book!=='string'||!context.book||capability.book!==context.book||
    !Number.isSafeInteger(context.generation)||context.generation<0||capability.generation!==context.generation)
    return blocked('F6 RCP NOT READY');
  return {qualified:true,selectable:true,reason:null,comparison,plan:{regime:'RCP',propellerRpm:1600,
    average:row.average,levels:row.levels,primaryLevelFt:row.primaryLevelFt,
    arrivalFuelLb:summary.arrivalFuelLb,enrouteSeconds:summary.enrouteSeconds,cruiseBurnLb:summary.levelBurnLb,
    minimumArrivalFuelLb:comparison.minimumArrivalFuelLb,vsPlanLb:summary.reserveMarginLb,
    suggestedBlockFuelLb:null,releaseVersion:payload.releaseVersion,
    phaseCruise:{seconds:row.levelSeconds+source.plan.transitionSeconds,
      fuel:row.levelBurnLb+source.plan.transitionBurnLb}}};
}
