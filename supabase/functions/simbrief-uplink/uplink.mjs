import { parseSimBrief, UnsupportedAircraftError } from './simbrief.mjs';

const PILOT_ID = /^\d{1,12}$/;
const MAX_REQUEST_BYTES = 512;
const MAX_OFP_BYTES = 5_000_000;

async function readText(stream, maxBytes) {
  if (!stream) return '';
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let total = 0;
  let text = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return text + decoder.decode();
      total += value.byteLength;
      if (total > maxBytes) throw new RangeError('Payload too large');
      text += decoder.decode(value, { stream: true });
    }
  } finally {
    reader.releaseLock();
  }
}

const json = (data, status) => Response.json(data, {
  status,
  headers: { 'Cache-Control': 'no-store' },
});
const unavailable = status => json({ ok: false }, status);

export async function handleUplink(request, fallbackPilotId) {
  if (request.method !== 'POST') return unavailable(405);
  if (Number(request.headers.get('Content-Length')) > MAX_REQUEST_BYTES) return unavailable(413);

  let input;
  try {
    const body = await readText(request.body, MAX_REQUEST_BYTES);
    input = body ? JSON.parse(body) : {};
  } catch (error) {
    return unavailable(error instanceof RangeError ? 413 : 400);
  }
  if (!input || typeof input !== 'object' || Array.isArray(input)) return unavailable(400);
  const supplied = Object.hasOwn(input, 'pilotId');
  const pilotId = supplied ? input.pilotId : fallbackPilotId;
  if (typeof pilotId !== 'string' || !PILOT_ID.test(pilotId)) return unavailable(supplied ? 400 : 503);

  try {
    const url = new URL('https://www.simbrief.com/api/xml.fetcher.php');
    url.searchParams.set('userid', pilotId);
    url.searchParams.set('json', '1');
    const response = await fetch(url, {
      signal: AbortSignal.timeout(10_000),
      headers: { Accept: 'application/json' },
    });
    if (!response.ok || Number(response.headers.get('Content-Length')) > MAX_OFP_BYTES) {
      return unavailable(422);
    }
    const raw = await readText(response.body, MAX_OFP_BYTES);
    const ofp = JSON.parse(raw);
    const data = parseSimBrief(ofp);
    // MNOP response remains authoritative. RCP is additive and cannot fail the uplink.
    try {
      const { projectRcpSidecar } = await import('./rcp-entry.mjs');
      data.rcp = projectRcpSidecar(ofp);
    } catch {
      data.rcp = { schema:'RCP_OFFLINE_V1', basis:null,
        off:{status:'UNAVAILABLE',reason:'RCP_CALCULATION_FAILED'},
        on:{status:'UNAVAILABLE',reason:'UNVALIDATED_CONFIGURATION'} };
    }
    return json({ ok: true, data }, 200);
  } catch (error) {
    if (error instanceof UnsupportedAircraftError) {
      return json({ ok: false, code: 'STARSHIP_REQUIRED' }, 422);
    }
    return unavailable(422);
  }
}
