import { handleUplink } from './uplink.mjs';

const efbOrigin = 'https://alanmfernandess.github.io';
const corsHeaders = {
  'Access-Control-Allow-Origin': efbOrigin,
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type',
  'Cache-Control': 'no-store',
  Vary: 'Origin',
};

Deno.serve(async request => {
  if (request.headers.get('Origin') !== efbOrigin) {
    return Response.json({ ok: false }, { status: 403, headers: { 'Cache-Control': 'no-store' } });
  }
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders });
  const response = await handleUplink(request);
  for (const [header, value] of Object.entries(corsHeaders)) response.headers.set(header, value);
  return response;
});
