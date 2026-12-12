import raw from './data/rcp-raw.json' with { type: 'json' };
import policy from './data/rcp-validated.json' with { type: 'json' };
import {createRcpPrototype,createQualifiedRcpModel} from './rcp-model.mjs';
import {createCruiseComparator} from './cruise-comparator.mjs';
import {createResearchPayload} from './cruise-research-payload.mjs';
import {projectSimBriefCruise} from './cruise.mjs';

// The qualified model is constructed only from an explicitly approved manifest.
 // v1 stays unchanged while qualification is pending. A v2 result identifies
 // qualified nominal data, not approval of F6 persistence or operational use.
export function createRcpComparisonBuilder(chart, manifest) {
  let comparator=null, qualified=false;
  try {
    qualified=manifest.status==='APPROVED_FOR_RUNTIME';
    const model=qualified?createQualifiedRcpModel(chart,manifest):createRcpPrototype(chart,manifest);
    comparator=createCruiseComparator(model,projectSimBriefCruise);
  } catch { return ()=>null; }
  return function(ofp) {
    try {
      const payload=createResearchPayload(ofp,comparator);
      if(!qualified)return payload;
      const tail=String(ofp?.aircraft?.reg??'').trim().toUpperCase();
      const origin=String(ofp?.origin?.icao_code??'').toUpperCase();
      const destination=String(ofp?.destination?.icao_code??'').toUpperCase();
      const generated=Number(ofp?.params?.time_generated);
      if(!/^[A-Z0-9][A-Z0-9-]{0,15}$/.test(tail)||! /^[A-Z]{4}$/.test(origin)||
        !/^[A-Z]{4}$/.test(destination)||origin===destination||!Number.isFinite(generated)||generated<=0)return null;
      // The comparator's internal result/status vocabulary is shared with v1.
      // Remove only the inapplicable unqualified-data limitation from v2.
      for(const cases of Object.values(payload.byAntiIce))for(const result of Object.values(cases)){
        if(Array.isArray(result.limitations))result.limitations=result.limitations.filter(x=>x!=='RCP_NOT_APPROVED_FOR_RUNTIME');
      }
      return {...payload,schemaVersion:2,basis:'QUALIFIED_NOMINAL',rcpApproved:true,
        releaseVersion:manifest.releaseVersion,tail,flightId:[generated,origin,destination,tail].join('/')};
    } catch { return null; } // Never interrupt a valid MNOP uplink.
  };
}
export const buildRcpComparison=createRcpComparisonBuilder(raw,policy);
