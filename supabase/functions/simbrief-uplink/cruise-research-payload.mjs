// Versioned nominal comparison payload; does not grant release approval.
export function createResearchPayload(raw, comparator){
 const num=v=>typeof v==="number"&&Number.isFinite(v)?v:typeof v==="string"&&/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(v.trim())&&Number.isFinite(Number(v))?Number(v):NaN;
 const unit=String(raw?.params?.units??"").toUpperCase(),factor=["KG","KGS"].includes(unit)?1/.45359237:["LB","LBS"].includes(unit)?1:NaN;
 const mass=k=>num(raw?.fuel?.[k])*factor;
 const min=mass("min_takeoff"),trip=mass("enroute_burn"),takeoff=mass("plan_takeoff"),optional=mass("extra_optional");
 const minimum=Number.isFinite(min)&&Number.isFinite(trip)&&Number.isFinite(takeoff)&&trip>0&&min>=trip&&min<=takeoff&&(!Number.isFinite(optional)||(optional>=0&&Math.abs(takeoff-min-optional)<=5))?min-trip:null;
 return {schemaVersion:1,basis:"NOMINAL_RESEARCH",rcpApproved:false,minimumArrivalFuelLb:minimum,byAntiIce:Object.fromEntries(["off","on"].map(antiIce=>[antiIce,Object.fromEntries(["economy","speed"].map(objective=>[objective,comparator.compare(raw,{minimumArrivalFuelLb:minimum,antiIce,objective})]))]))};
}
