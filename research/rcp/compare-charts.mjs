import {readFileSync,writeFileSync} from 'node:fs';
import {createRcpPrototype} from './rcp-model.mjs';
const d=JSON.parse(readFileSync(new URL('./rcp-raw.json',import.meta.url)));const model=createRcpPrototype(d);
// Manual visual centerline reads from resized copies of the original images.
// Pixel coordinates rounded to whole pixels; approximate, not metrological calibration.
const speed={image_size_px:[987,1536],axes:{x0:156,x1:947,v0:240,v1:350,y0:1444,y1:255,h0:0,h1:40000},weight_lb:12500,points:[]};
for(const [h,y,xs] of [[5000,1295,[198,300,393]],[15000,998,[516,596,488]],[20000,849,[630,712,480]],[25000,702,[752,760,437]],[30000,553,[881,719,286]],[35000,405,[null,632,null]]]){
 for(const [j,isa] of [-30,0,37].entries()){
  if(xs[j]===null)continue;
  const x=xs[j],tas=240+(x-156)*110/(947-156);const r=model({pressure_alt_ft:h,weight_lb:12500,isa_delta_c:isa});
  speed.points.push({pressure_alt_ft:h,isa_delta_c:isa,x_px:x,y_px:y,chart_tas_kt:+tas.toFixed(2),model_status:r.status,model_tas_kt:r.tas_kt??null,residual_kt:r.tas_kt===undefined?null:+(r.tas_kt-tas).toFixed(2)});
 }
}
speed.transition_at_10000ft=[{isa_delta_c:-30,lower_x:322,upper_x:408},{isa_delta_c:0,lower_x:438,upper_x:486},{isa_delta_c:37,lower_x:459,upper_x:459}].map(p=>({...p,lower_tas_kt:+(240+(p.lower_x-156)*110/791).toFixed(1),upper_tas_kt:+(240+(p.upper_x-156)*110/791).toFixed(1)}));
const residuals=speed.points.filter(p=>p.residual_kt!==null).map(p=>p.residual_kt);speed.summary={samples:speed.points.length,comparable:residuals.length,max_abs_residual_kt:Math.max(...residuals.map(Math.abs)),rmse_kt:+Math.sqrt(residuals.reduce((s,r)=>s+r*r,0)/residuals.length).toFixed(2)};
const range={image_size_px:[1553,992],axes:{x0:158,x1:1478,r0:0,r1:1600,y0:907,y1:242,h0:0,h1:35000},fuel_load_lb:[1500,2000,2500,3000,3752],points:[],conditions:{ramp_weight_lb:15010,isa_delta_c:0,wind_kt:0,rpm:1600,reserve_min_at_maximum_range_power:45}};
for(const [h,y,xs] of [[0,907,[280,373,465,557,697]],[10000,717,[324,440,551,674,841]],[20000,526,[370,506,645,786,998]],[29000,356,[421,599,780,956,1225]],[35000,242,[433,648,860,1080,1400]]]){
 for(const [j,f] of range.fuel_load_lb.entries())range.points.push({pressure_alt_ft:h,fuel_lb:f,x_px:xs[j],y_px:y,range_nm:+((xs[j]-158)*1600/1320).toFixed(1),exceeds_zfw_at_stated_ramp_weight:f<2410});
}
const low=range.points.find(p=>p.pressure_alt_ft===29000&&p.fuel_lb===3000),high=range.points.find(p=>p.pressure_alt_ft===29000&&p.fuel_lb===3752);const estimate=low.range_nm+(high.range_nm-low.range_nm)*200/752;
range.example={pressure_alt_ft:29000,fuel_lb:3200,printed_range_nm:1055,interpolated_chart_range_nm:+estimate.toFixed(1),residual_nm:+(estimate-1055).toFixed(1),note:'Chart interpolation only, NOT a prediction of the RCP cruise engine. Full mission includes other phases and reserve.'};
const out={status:'approximate_manual_samples_not_full_digitization',speed,range};writeFileSync(new URL('./chart-samples.json',import.meta.url),JSON.stringify(out,null,2)+'\n');console.log(JSON.stringify({speed:speed.summary,range:range.example,points:speed.points},null,2));
