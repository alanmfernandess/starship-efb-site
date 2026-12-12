#!/usr/bin/env python3
"""Stage only the experimental site; never edit the normal EFB tree."""
import json
import re
import shutil
import sys
from pathlib import Path

source = Path(__file__).resolve().parents[1]
target = Path(sys.argv[1]).resolve()
assert not target.exists(), "Refusing to overwrite an existing deployment directory"
shutil.copytree(source / "data-card", target)
for name in ("service-worker.js", "app.webmanifest"):
    (target / name).unlink()
engine = target / "rcp-engine"
engine.mkdir()
raw = source / "supabase/functions/simbrief-uplink"
for name in ("simbrief", "metar", "cruise", "rcp-uplink", "rcp-model", "cruise-comparator", "cruise-research-payload"):
    code = (raw / (name + ".mjs")).read_text()
    code = code.replace(".mjs'", ".js'").replace('.mjs"', '.js"')
    if name == "rcp-uplink":
        for identifier, filename in (("raw", "rcp-raw"), ("policy", "rcp-validated")):
            old = "import " + identifier + " from './data/" + filename + ".json' with { type: 'json' };"
            assert code.count(old) == 1
            code = code.replace(old, "import " + identifier + " from './" + filename + ".js';")
            # Original data bytes retained inside the JS module; no numeric conversion.
            (engine / (filename + ".js")).write_text("export default " + (raw / "data" / (filename + ".json")).read_text() + ";\n")
    (engine / (name + ".js")).write_text(code)
# MNOP table import from cruise.mjs; preserve existing source.
shutil.copytree(raw / "data", engine / "data", ignore=shutil.ignore_patterns("*.json"))
for p in (engine / "data").rglob("*.mjs"):
    p.rename(p.with_suffix(".js"))
def change(file, old, new):
    p = target / file
    s = p.read_text()
    assert s.count(old) == 1, (file, old)
    p.write_text(s.replace(old, new))
# A distinct static entry point, only at the dedicated experimental URL.
app = target / "app.js"
s = app.read_text()
start = s.index("// This branch is simulator-only.")
end = s.index("const $ = id", start)
s = s[:start] + "import { staticUplink } from './rcp-static-uplink.js';\n" + s[end:]
start = s.index("    const endpoint = '/api/test-uplink';")
end = s.index("    if (payload.code", start)
s = s[:start] + """    const response = await staticUplink(pilotIdField.value, $('rcp-ofp-file').files[0]);
    const payload = await response.json();
""" + s[end:]
s = s.replace("uplinkStatus.textContent = 'UPLINK FAILED';", "uplinkStatus.textContent = 'UPLINK FAILED · CHECK SIMBRIEF / IMPORT JSON';")
app.write_text(s)
change("index.html", "<head>", """<head>
  <meta name="robots" content="noindex,nofollow">
  <meta name="referrer" content="no-referrer">
  <meta http-equiv="Content-Security-Policy" content="default-src 'self'; connect-src https://www.simbrief.com; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; media-src 'self' blob:; worker-src 'none'; object-src 'none'; form-action 'none'; base-uri 'none'">""")
change("index.html", 'data-endpoint="/api/test-uplink" ', "")
change("index.html", '<output id="uplink-status"', '<label class="footnote">OFP JSON <input id="rcp-ofp-file" type="file" accept=".json,application/json"></label>\n          <output id="uplink-status"')
change("index.html", "SIM TEST · F5/F6 OFF", "SIM TEST · F5/F6 OFF · NO PILOT ID = DEMO")
# Reuse synthetic fixture exactly as in the validated local runner.
runner = (source / "scripts/rcp-simulator.mjs").read_text()
fixture = runner[runner.index("const fixture="):runner.index("function json(res")]
uplink = """import {parseSimBrief,UnsupportedAircraftError} from './rcp-engine/simbrief.js';
""" + fixture + """
// No credentials, backend, private storage or persistence. A selected local JSON file
// takes precedence; otherwise the explicit Pilot ID is sent only to SimBrief.
export async function staticUplink(pilotId,file){
 try{
  let raw;
  if(file){
   if(file.size>5000000)throw Error('OFP too large');
   raw=JSON.parse(await file.text());
  }else if(pilotId){
   if(!/^\\d{1,12}$/.test(pilotId))throw Error('Invalid pilot ID');
   const url=new URL('https://www.simbrief.com/api/xml.fetcher.php');
   url.searchParams.set('userid',pilotId);url.searchParams.set('json','1');
   const response=await fetch(url,{credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(10000)});
   if(!response.ok||Number(response.headers.get('Content-Length'))>5000000)throw Error('OFP unavailable');
   const reader=response.body.getReader(),decoder=new TextDecoder();let bytes=0,text='';
   try{for(;;){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>5000000)throw Error('OFP too large');text+=decoder.decode(value,{stream:true});}text+=decoder.decode();}
   finally{reader.releaseLock();}
   raw=JSON.parse(text);
  }else raw=fixture();
  return Response.json({ok:true,data:parseSimBrief(raw)});
 }catch(error){return Response.json({ok:false,...(error instanceof UnsupportedAircraftError?{code:'STARSHIP_REQUIRED'}:{})},{status:422});}
}
"""
(target / "rcp-static-uplink.js").write_text(uplink)
# Stamp only experimental modules for immutable, coherent loading.
import subprocess
version = subprocess.check_output(["git","-C",str(source),"rev-parse","--short=12","HEAD"],text=True).strip()
pattern = re.compile(r"""(\b(?:from|import)\s+)(['"])(\.\.?/[^'"\r\n]+\.js)\2""")
for p in target.rglob("*.js"):
    p.write_text(pattern.sub(rf'\g<1>\g<2>\g<3>?v={version}\g<2>', p.read_text()))
change("index.html", 'src="./app.js"', f'src="./app.js?v={version}"')
change("index.html", 'href="./app.css"', f'href="./app.css?v={version}"')
print("Staged RCP simulator", version, target)
