// Minimal numeric mission input; no pilot ID, flight identifiers, names, coordinates or raw OFP.
const fields=(object,keys)=>Object.fromEntries(keys.filter(k=>typeof object?.[k]==='number'||typeof object?.[k]==='string').map(k=>[k,object[k]]));
export function calibrationInput(raw){
  const fixes=Array.isArray(raw?.navlog)?raw.navlog:raw?.navlog?.fix;
  if(!Array.isArray(fixes)||fixes.length>1000)return null;
  const marker=(x,n)=>x?.ident===n&&x?.type==='ltlg';
  const toc=fixes.findIndex(x=>marker(x,'TOC')),tod=fixes.findLastIndex(x=>marker(x,'TOD'));
  if(toc<0||tod<=toc)return null;
  const scalar=(object,keys)=>Object.fromEntries(Object.entries(fields(object,keys)).filter(([,v])=>typeof v==='number'?Number.isFinite(v):/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(v.trim())));
  const unit=String(raw?.params?.units??'').toUpperCase();
  if(!['KG','KGS','LB','LBS'].includes(unit))return null;
  return {schema:'RCP_CALIBRATION_INPUT_V1',unit,
    weights:scalar(raw.weights,['est_zfw','est_tow','max_tow','max_ldw']),
    fuel:scalar(raw.fuel,['plan_takeoff','plan_ramp','taxi','plan_landing','enroute_burn','min_takeoff','extra_optional','max_tanks']),
    times:scalar(raw.times,['est_time_enroute']),
    legs:fixes.slice(toc,tod+1).map((x,i,list)=>({
      ...(i===0?{ident:'TOC',type:'ltlg'}:i===list.length-1?{ident:'TOD',type:'ltlg'}:{}),
      ...(['CLB','CRZ','DSC'].includes(x.stage)?{stage:x.stage}:{}),
      ...scalar(x,['altitude_feet','fuel_plan_onboard','distance','oat_isa_dev','track_true','wind_dir','wind_spd','time_leg'])
    }))
  };
}
