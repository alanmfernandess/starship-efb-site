// Offline research prototype for Black Square Starship simulation only.
// No imports from, modification of, or calibration against MNOP.
const ISA = [-30,-20,-10,0,10,20,30,37];
const W = [11000,12000,13000,14500];
const H = [0,2000,4000,6000,8000,10000,12000,14000,16000,18000,20000,22000,24000,26000,28000,29000,31000,33000,35000,37000,39000,41000];
const fields = ['torque_pct_per_engine','fuel_flow_lb_hr_per_engine','fuel_flow_lb_hr_total','ias_kt','tas_kt','ioat_c','oat_c'];
const key = (i,w,h)=>`${i}/${w}/${h}`;
function bracket(axis,x){
  if (!Number.isFinite(x)||x<axis[0]||x>axis.at(-1)) return null;
  if(axis.includes(x)) return [[x,1]];
  const j=axis.findIndex(v=>v>x), a=axis[j-1],b=axis[j], t=(x-a)/(b-a);
  return [[a,1-t],[b,t]];
}
export function createRcpPrototype(data){
  if (data?.rpm!==1600 || data?.points?.length!==628 || data?.screening?.flags?.length!==11) throw Error('Unexpected source manifest');
  const nodes=new Map();
  for(const p of data.points){
    const k=key(p.isa_delta_c,p.weight_lb,p.pressure_alt_ft);
    if(nodes.has(k)||!ISA.includes(p.isa_delta_c)||!W.includes(p.weight_lb)||!H.includes(p.pressure_alt_ft)||fields.some(f=>!Number.isFinite(p[f]))||p.fuel_flow_lb_hr_total!==2*p.fuel_flow_lb_hr_per_engine) throw Error(`Invalid node ${k}`);
    nodes.set(k,p);
  }
  const flagged=new Set(data.screening.flags.map(p=>key(p.isa_delta_c,p.weight_lb,p.pressure_alt_ft)));
  if(flagged.size!==11||[...flagged].some(k=>!nodes.has(k)))throw Error('Invalid quarantine');
  const unavailable=(reason,detail={})=>({status:'UNAVAILABLE',reason,...detail});
  return function evaluate({pressure_alt_ft:h,weight_lb:w,isa_delta_c:i,rpm=1600,anti_ice=false,ice_accumulation=false}={}){
    if(rpm!==1600||anti_ice!==false||ice_accumulation!==false)return unavailable('UNVALIDATED_CONFIGURATION');
    const a=bracket(ISA,i),b=bracket(W,w),c=bracket(H,h);
    if(!a||!b||!c)return unavailable('OUTSIDE_TABULATED_AXES');
    // Chart demonstrates a speed step at FL100. Do not blend branches in prototype.
    // Conservative across all ISA values pending regime-specific transition validation.
    if(h>10000&&h<12000)return unavailable('TRANSITION_UNRESOLVED');
    const corners=[];const missing=[],quarantined=[];
    for(const [iv,fi] of a)for(const [wv,fw] of b)for(const [hv,fh] of c){
      const k=key(iv,wv,hv),p=nodes.get(k);
      if(!p)missing.push(k);else if(flagged.has(k))quarantined.push(k);
      else corners.push({p,coefficient:fi*fw*fh,key:k});
    }
    if(missing.length||quarantined.length)return unavailable('UNSUPPORTED_CELL',{missing,quarantined});
    const result=Object.fromEntries(fields.map(f=>[f,corners.reduce((s,{p,coefficient})=>s+p[f]*coefficient,0)]));
    // Derive total from the identical per-engine flows, with no intermediate rounding.
    result.fuel_flow_lb_hr_total=2*result.fuel_flow_lb_hr_per_engine;
    return {status:'PROTOTYPE_ONLY',rpm:1600,pressure_alt_ft:h,weight_lb:w,isa_delta_c:i,...result,specific_range_nm_lb:result.tas_kt/result.fuel_flow_lb_hr_total,corners:corners.map(({key,coefficient})=>({key,coefficient}))};
  };
}
