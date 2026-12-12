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
