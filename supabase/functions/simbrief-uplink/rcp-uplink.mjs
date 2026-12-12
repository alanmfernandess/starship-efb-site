import raw from './data/rcp-raw.json' with { type: 'json' };
import policy from './data/rcp-validated.json' with { type: 'json' };
import {createRcpPrototype,createQualifiedRcpModel} from './rcp-model.mjs';
import {createCruiseComparator} from './cruise-comparator.mjs';
import {createResearchPayload} from './cruise-research-payload.mjs';
import {projectSimBriefCruise} from './cruise.mjs';

// v17 candidate: no private OFP or raw chart is returned. An error in the
// additional comparison must not abort a valid legacy uplink. The manifest
// remains unapproved; the qualified constructor is independently fail-closed.
let comparator=null;
try {
  const model=policy.status==='APPROVED_FOR_RUNTIME'
    ? createQualifiedRcpModel(raw,policy) : createRcpPrototype(raw,policy);
  comparator=createCruiseComparator(model,projectSimBriefCruise);
} catch { /* RCP unavailable; preserve the existing MNOP uplink. */ }
export function buildRcpComparison(ofp){
  if(!comparator)return null;
  try{
    // Do not convert an unapproved calculation to an approved release payload.
    // Explicit release/selection and F6 capability are separate acceptance gates.
    return createResearchPayload(ofp,comparator);
  }catch{return null;}
}
