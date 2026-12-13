import data from './rcp-raw.json' with { type:'json' };
import { createRcpSidecar } from './rcp-sidecar.mjs';
export const projectRcpSidecar = createRcpSidecar(data);
