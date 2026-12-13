// Additive adapter. No MNOP import, no persistence or network.
import {createRcpPrototype} from './rcp-model.mjs';
import {createRcpMission,comparisonBasis} from './rcp-mission.mjs';
import {calibrationInput} from './rcp-calibration-input.mjs';
export function createRcpSidecar(data) {
  const project=createRcpMission(createRcpPrototype(data));
  const unavailable=()=>({status:'UNAVAILABLE',reason:'RCP_CALCULATION_FAILED'});
  const safeProject=(raw,antiIce)=>{
    try{return project(raw,{antiIce});}catch{return unavailable();}
  };
  return raw=>{
    try {
      return {schema:'RCP_OFFLINE_V1',basis:comparisonBasis(raw),off:safeProject(raw,'off'),on:safeProject(raw,'on'),calibrationInput:calibrationInput(raw)};
    } catch {
      return {schema:'RCP_OFFLINE_V1',basis:null,off:unavailable(),on:unavailable()};
    }
  };
}
