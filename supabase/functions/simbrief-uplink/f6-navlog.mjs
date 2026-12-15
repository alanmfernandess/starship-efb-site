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

// Only the explicitly declared planning boundary is imported; no per-leg or
// waypoint fuel estimates. The departure airport at zero leg distance/time
// in the departure stage denotes the planned start, never an observed OFF.
function declaredTakeoff(raw,main,origin){
  const decimal=v=>typeof v==='number'?v:typeof v==='string'&&/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(v.trim())?Number(v):NaN;
  const fuel=decimal(raw?.fuel?.plan_takeoff),tow=decimal(raw?.weights?.est_tow);
  const unit=String(raw?.params?.units??'').toUpperCase();
  if(main.status!=='AVAILABLE'||!Number.isFinite(fuel)||fuel<=0||!Number.isFinite(tow)||tow<=0||
    !['LB','LBS','KG','KGS'].includes(unit))return undefined;
  const first=main.points[0];
  const confirmedTakeoffPoint=Boolean(origin&&first.ident===origin&&
    ['APT','AIRPORT'].includes(String(first.type??'').toUpperCase())&&
    String(first.stage??'').toUpperCase()==='CLB'&&first.distanceNm===0&&first.timeLegSeconds===0);
  const elevation=decimal(raw?.origin?.elevation);
  return {source:'OFP_DECLARED_TAKEOFF',fuel,unit,origin,confirmedTakeoffPoint,
    originElevationFt:Number.isFinite(elevation)?elevation:null,
    takeoffWeightLb:['KG','KGS'].includes(unit)?tow/0.45359237:tow};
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
  const takeoff=declaredTakeoff(raw,main,origin);
  const readElevation=e=>typeof e==='number'?e:typeof e==='string'&&/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(e.trim())?Number(e):NaN;
  const elevation=readElevation(raw?.destination?.elevation),alternateElevation=readElevation(raw?.alternate?.elevation);
  return {schema:'F6_ROUTES_V1',main:{...main,routeKind:'MAIN',origin,destination,
    ...(Number.isFinite(elevation)?{destinationElevationFt:elevation}:{}),...(takeoff?{declaredTakeoff:takeoff}:{})},
    alternate:{...alternate,routeKind:'ALTERNATE',origin:destination,destination:alternateDestination,
      ...(Number.isFinite(alternateElevation)?{destinationElevationFt:alternateElevation}:{})}};
}
