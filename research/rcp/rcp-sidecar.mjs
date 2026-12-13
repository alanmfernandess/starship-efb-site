// Offline additive adapter, not deployed. No MNOP import, no persistence or network.
import {createRcpPrototype} from './rcp-model.mjs';
import {createRcpMission,comparisonBasis} from './rcp-mission.mjs';
export function createRcpSidecar(data) {
  const project=createRcpMission(createRcpPrototype(data));
  return raw=>{
    try {
      return {schema:'RCP_OFFLINE_V1',basis:comparisonBasis(raw),off:project(raw),on:{status:'UNAVAILABLE',reason:'UNVALIDATED_CONFIGURATION'}};
    } catch {
      return {schema:'RCP_OFFLINE_V1',basis:null,off:{status:'UNAVAILABLE',reason:'RCP_CALCULATION_FAILED'},on:{status:'UNAVAILABLE',reason:'UNVALIDATED_CONFIGURATION'}};
    }
  };
}
