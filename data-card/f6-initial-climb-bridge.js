// F6 planning-only initial climb bridge; nominal AFM/cruise evaluators untouched.
// Only enabled after an eligible experimental first-fix anchor. OFP stages
// select hypothetical planning profiles, never attest to actual flown profiles.
import {classifyF6Leg,createF6LegProjector,LEVEL_OFF_CRUISE_PROFILE} from './f6-leg-performance.js';
import {CLIMB_CHART_PROFILE} from './f6-phase-charts.js';
import {experimentalClimbBurn} from './f6-initial-climb-time.js';
const finite=Number.isFinite;
const gapReasons=new Set(['CLIMB_LOW_ALTITUDE_UNRESOLVED','CLIMB_WEIGHT_GUIDES_OCCLUDED',
  'CLIMB_AMBIENT_TRACE_UNAVAILABLE','CLIMB_WEIGHT_TRACE_UNAVAILABLE','CLIMB_RULER_OUTSIDE_DIGITIZED_DOMAIN']);
const stage=p=>String(p?.stage??'').toUpperCase();
export function createInitialClimbBridge({points,anchor,zeroFuelWeightLb,...options}){
  const nominal=createF6LegProjector({zeroFuelWeightLb,...options});
  if(anchor.experimental!==true||options.antiIce!=='off')return nominal;
  // Stop at the first non-initial-climb leg, or the original TOC marker.
  // The time coordinate counts ascending legs only, not level-off time.
  const eligible=new Map();
  let elapsed=anchor.timeSeconds;
  for(let i=1;i<points.length;i++){
    const from=points[i-1],to=points[i],phase=classifyF6Leg(from,to);
    if(stage(from)!=='CLB'||!['CLIMB','CLIMB_LEVEL_OFF'].includes(phase))break;
    if(!finite(from.altitudeFt)||!finite(to.altitudeFt)||from.altitudeFt<0||to.altitudeFt>30000||
      !finite(to.distanceNm)||to.distanceNm<=0||!finite(to.timeLegSeconds)||to.timeLegSeconds<=0||
      !finite(from.isaDeviationC)||!finite(to.isaDeviationC))break;
    const end=elapsed+(phase==='CLIMB'?to.timeLegSeconds:0);
    if(end>1200)break; // proposed research screen: <=20 min ascending time
    eligible.set(i,{phase,fromSeconds:elapsed,toSeconds:end});
    elapsed=end;
    if(to.type==='ltlg'&&to.ident==='TOC')break;
  }
  const planned=createF6LegProjector({zeroFuelWeightLb,...options,
    climbProfileForLeg:leg=>options.climbProfileForLeg?.(leg)??(eligible.get(leg.to.sequence)?.phase==='CLIMB'?CLIMB_CHART_PROFILE:null),
    levelOffProfileForLeg:leg=>options.levelOffProfileForLeg?.(leg)??(eligible.get(leg.to.sequence)?.phase==='CLIMB_LEVEL_OFF'?LEVEL_OFF_CRUISE_PROFILE:null)});
  return leg=>{
    const e=eligible.get(leg.to.sequence);
    if(!e)return nominal(leg);
    const weight=zeroFuelWeightLb+leg.startFuelLb;
    if(!finite(weight)||weight<11000||weight>14900)return nominal(leg);
    const r=planned(leg);
    if(r.status==='AVAILABLE')return {...r,experimental:true,planningAssumption:'INITIAL_CLIMB_PROFILE_ASSUMED'};
    // Never replace an unsupported cruise/RCP point, missing input, or
    // out-of-domain mass/temperature with the time surrogate.
    if(e.phase!=='CLIMB'||!gapReasons.has(r.reason))return r;
    const x=experimentalClimbBurn({...e,profile:CLIMB_CHART_PROFILE,timeSource:'OFP_PLANNED_TIME',zeroOriginAssumed:true});
    if(x.status!=='RESEARCH_ONLY')return r;
    return {...x,phase:e.phase,experimental:true,planningAssumption:'INITIAL_CLIMB_TIME_SURROGATE',nominalReason:r.reason};
  };
}
