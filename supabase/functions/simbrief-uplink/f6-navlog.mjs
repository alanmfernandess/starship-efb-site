// Additive F6 route input. No SimBrief planned fuel/burn fields are copied.
export function importF6Navlog(raw) {
  const fixes=Array.isArray(raw?.navlog)?raw.navlog:raw?.navlog?.fix;
  const schema='F6_NAVLOG_V1';
  const fail=reason=>({schema,status:'UNAVAILABLE',reason,points:[]});
  if(!Array.isArray(fixes)||!fixes.length||fixes.length>1000)return fail('OFP_NAVLOG_UNAVAILABLE');
  const str=v=>typeof v==='string'&&v.trim()?v.trim():null;
  const num=(v,min=-Infinity,max=Infinity)=>{
    const n=typeof v==='number'?v:typeof v==='string'&&/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(v.trim())?Number(v):NaN;
    return Number.isFinite(n)&&n>=min&&n<=max?n:null;
  };
  const points=[];
  for(let i=0;i<fixes.length;i++){
    const f=fixes[i],ident=str(f?.ident);
    if(!ident||ident.length>64)return fail('OFP_FIX_ID_UNAVAILABLE');
    points.push({sequence:i,ident,type:str(f.type),stage:str(f.stage),
      altitudeFt:num(f.altitude_feet),distanceNm:num(f.distance,0),
      isaDeviationC:num(f.oat_isa_dev),trackTrue:num(f.track_true,0,360),
      windFrom:num(f.wind_dir,0,360),windKt:num(f.wind_spd,0),
      timeLegSeconds:num(f.time_leg,0)});
  }
  return {schema,status:'AVAILABLE',points};
}
