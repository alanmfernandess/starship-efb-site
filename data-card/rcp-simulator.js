// Explicit simulator-only adapter; never authorizes qualified runtime or changes the research payload.
export function experimentalRcpPlan({comparison,research,antiIce,objective}={}){
 const fail=reason=>({plan:null,reason});
 if(!comparison?.researchAvailable)return fail("RCP DATA UNAVAILABLE");
 const summary=comparison.modes?.find(r=>r.regime==="RCP");
 const source=research?.byAntiIce?.[antiIce]?.[objective];
 const row=source?.results?.find(r=>r.regime==="RCP");
 if(summary?.status!=="RESEARCH_ESTIMATE")return fail(summary?.reason??"RCP NOT EVALUATED");
 if(summary.eligibility!=="MEETS_INPUT_MINIMUM")return fail(summary.eligibility??"OFP MINIMUM UNKNOWN");
 const avg=a=>a&&["gs","fuelFlow","tas","torque","isa"].every(k=>Number.isFinite(a[k]))&&a.gs>0&&a.tas>0&&a.fuelFlow>0&&a.torque>=0;
 if(!row||!avg(row.average)||!Array.isArray(row.levels)||!row.levels.length||
 !row.levels.every(l=>Number.isFinite(l.altitudeFt)&&avg(l.average))||
 !row.levels.some(l=>l.altitudeFt===row.primaryLevelFt))return fail("RCP CARD DATA INCOMPLETE");
 return {reason:null,plan:{regime:"RCP",propellerRpm:1600,average:row.average,levels:row.levels,
 primaryLevelFt:row.primaryLevelFt,arrivalFuelLb:summary.arrivalFuelLb,
 enrouteSeconds:summary.enrouteSeconds,cruiseBurnLb:summary.levelBurnLb,
 minimumArrivalFuelLb:comparison.minimumArrivalFuelLb,vsPlanLb:summary.reserveMarginLb,
 suggestedBlockFuelLb:null}};
}
