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

// Independent route groups, following the verified OFP top-level navlog and
// alternate_navlog containers. No fuel estimates or synthetic joining legs.
export function importF6Routes(raw){
  const main=importF6Navlog(raw);
  const unavailable=reason=>({schema:'F6_NAVLOG_V1',status:'UNAVAILABLE',reason,points:[]});
  const icao=v=>typeof v==='string'&&/^[A-Z]{4}$/.test(v.trim().toUpperCase())?v.trim().toUpperCase():null;
  const origin=icao(raw?.origin?.icao_code),destination=icao(raw?.destination?.icao_code),alternateDestination=icao(raw?.alternate?.icao_code);
  let alternate=unavailable('OFP_ALTERNATE_NAVLOG_UNAVAILABLE');
  if(alternateDestination&&destination&&alternateDestination!==destination){
    const result=importF6Navlog({navlog:raw?.alternate_navlog});
    if(result.status==='AVAILABLE'){
      const last=result.points.at(-1);
      alternate=last.ident===alternateDestination&&['APT','AIRPORT'].includes(last.type?.toUpperCase())
        ?result:unavailable('OFP_ALTERNATE_ENDPOINT_MISMATCH');
    }else alternate=unavailable(result.reason==='OFP_NAVLOG_UNAVAILABLE'?'OFP_ALTERNATE_NAVLOG_UNAVAILABLE':result.reason);
  }else if(raw?.alternate_navlog)alternate=unavailable('OFP_ALTERNATE_DESTINATION_UNAVAILABLE');
  return {schema:'F6_ROUTES_V1',main:{...main,routeKind:'MAIN',origin,destination},
    alternate:{...alternate,routeKind:'ALTERNATE',origin:destination,destination:alternateDestination}};
}
