"""Real PostgreSQL regression, ONLY on the fresh disposable CI service.
Minimal auth schema/roles stub; no Supabase HTTP/JWT or production credentials.
"""
import concurrent.futures
import json
import os
from pathlib import Path
import subprocess

ROOT = Path(__file__).resolve().parents[3]
if os.environ.get("STARSHIP_DISPOSABLE_DB") != "1" or os.environ.get("PGPASSWORD") != "local-f6-ci-only":
    raise SystemExit("Refusing: disposable CI database only")
# Explicit local destination; discard arbitrary PG connection options from environment.
ENV = {k:v for k,v in os.environ.items() if not k.startswith("PG")}
ENV["PGPASSWORD"] = "local-f6-ci-only"
BASE = ["psql","-X","-h","127.0.0.1","-p","5432","-U","postgres","-d","starship_f6_test","-v","ON_ERROR_STOP=1","-Atq"]
def run(sql=None, file=None, error=None):
    cmd = BASE + (["-f", str(file)] if file else ["-c", sql])
    x = subprocess.run(cmd, env=ENV, text=True, capture_output=True, timeout=60)
    if error is not None:
        if x.returncode == 0 or error not in x.stderr:
            raise AssertionError(f"Expected {error}; got {x.stderr}")
        return None
    if x.returncode:
        raise RuntimeError(x.stderr)
    return x.stdout.strip()

def check(name, truth):
    if not truth:
        raise AssertionError(name)
    print("PASS",name,flush=True)

assert run("select current_database()") == "starship_f6_test"
assert run("select to_regnamespace('starship_private') is null and to_regnamespace('auth') is null") == "t", "database must be fresh"
run("""create role anon nologin; create role authenticated nologin;
create schema auth; create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
grant usage on schema auth to anon,authenticated;""")
for f in sorted((ROOT/"supabase/migrations").glob("*.sql")):
    run(file=f)
    print("Applied baseline",f.name,flush=True)

A,B,C = "a"*64,"b"*64,"c"*64
REC_A,REC_B = "d"*64,"e"*64
TAIL,OTHER="NDEMO","NTEST"
FLIGHT="123/KAAA/KBBB/"+TAIL
def rpc(fn, payload, error=None):
    body=json.dumps(payload,ensure_ascii=False).replace("'","''")
    result=run("set role anon; select public."+fn+"('"+body+"'::jsonb);",error=error)
    return json.loads(result) if error is None else None
def device(secret,action,error=None,**kw):
    return rpc("starship_logbook_device",dict(secret=secret,action=action,**kw),error)
def perf(secret,action,tail=TAIL,error=None,**kw):
    return rpc("starship_aircraft_performance",dict(secret=secret,action=action,tail=tail,**kw),error)
v2=dict(regime="MNOP",calibrationProtocol=2,performanceGeneration=0)
def point(secret, stage, utc, fuel, **kw):
    return perf(secret,"phase-set",flight=FLIGHT,stage=stage,point=dict(utc=utc,fuel=fuel,event=False),**kw)

bookA=device(A,"create",recovery=REC_A)["book"]
check("two devices one private book",device(B,"recover",recovery=REC_A)["book"]==bookA)
bookC=device(C,"create",recovery=REC_B)["book"]
check("independent book",bookC!=bookA)
point(A,"off","23:30",2500)
point(A,"toc","00:00",2200)
basis="BEECHCRAFT MNOP · 1600 RPM · EFB V1"
legacy=dict(tail=TAIL,flight=FLIGHT,basis=basis,profile="BLACK SQUARE STARSHIP",start="00:05",end="00:25",startFuel=2100,endFuel=1800,rpm=1600,stable=True)
confirmed=dict(legacy,regime="MNOP",regimeEvidence="MANUAL_STABLE_INTERVAL",start="00:30",end="00:50",startFuel=1750,endFuel=1500)
id1="00000000-0000-4000-8000-000000000001"
id2="00000000-0000-4000-8000-000000000002"
id3="00000000-0000-4000-8000-000000000003"
before=perf(A,"save",id=id1,sample=legacy)
factor=perf(A,"factor",percent=1.2,revision=0)
rev=factor["revision"]
perf(A,"factor",tail=OTHER,percent=-1.1,revision=0)
perf(C,"factor",percent=2.3,revision=0)
run(file=ROOT/"docs/performance/rcp/f6-regime-migration-candidate.sql")
after=perf(B,"read",**v2)
check("legacy sample JSON unchanged",after["rows"]==before["rows"])
check("existing factor and revision preserved",after["factor"]==1.2 and after["revision"]==rev)
check("legacy read compatible",perf(A,"read")==after)
check("private schema inaccessible",run("select not has_schema_privilege('anon','starship_private','USAGE') and not has_table_privilege('anon','starship_private.performance_samples','SELECT')")=="t")
check("anon can use existing RPC",run("select has_function_privilege('anon','public.starship_aircraft_performance(jsonb)','EXECUTE')")=="t")
check("other tail and book isolated",perf(B,"read",tail=OTHER)["factor"]==-1.1 and perf(C,"read")["factor"]==2.3 and perf(C,"read")["rows"]==[])
perf(A,"read",error="RCP NOT QUALIFIED",regime="RCP",calibrationProtocol=2)
perf(A,"factor",error="RCP NOT QUALIFIED",regime="RCP",percent=1,revision=rev)
perf(A,"factor-master-reset",error="RCP NOT QUALIFIED",regime="RCP")
perf(A,"save",error="RCP NOT QUALIFIED",id=id2,sample=dict(confirmed,regime="RCP"),**v2)
perf(A,"save",error="CONFIRM ACTUAL STABLE MNOP INTERVAL",id=id2,sample=dict(confirmed,regimeEvidence="F2_SELECTION"),**v2)
perf(A,"save",error="CONFIRM ACTUAL STABLE MNOP INTERVAL",id=id2,sample=dict(confirmed,rpm=1800),**v2)
perf(A,"save",error="CONFIRM ACTUAL STABLE MNOP INTERVAL",id=id2,sample=dict(confirmed,stable=False),**v2)
perf(A,"save",error="CONFIRM CALIBRATION REGIME",id=id2,sample=confirmed,calibrationProtocol=2)
perf(A,"save",error="INVALID SAMPLE TAIL",id=id2,sample=dict(confirmed,tail=OTHER),**v2)
perf(A,"save",error="INVALID FLIGHT ID",id=id2,sample=dict(confirmed,flight="123/KAAA/KBBB/"+OTHER),**v2)
print("PASS RCP and invalid metadata/tail/flight rejected",flush=True)
fresh=perf(A,"save",id=id2,sample=confirmed,**v2)
check("new sample plus legacy",len(fresh["rows"])==2)
check("exact retry across devices",perf(B,"save",id=id2,sample=confirmed,**v2)["rows"]==fresh["rows"])
perf(B,"save",error="SAMPLE ID CONFLICT",id=id2,sample=dict(confirmed,endFuel=1499),**v2)
print("PASS conflicting sample ID rejected",flush=True)
perf(A,"phase-correct",error="CORRECTION CONFLICTS WITH CRUISE SAMPLE UTC",flight=FLIGHT,stage="toc",point=dict(utc="00:10",fuel=2200),expected=dict(utc="00:00",fuel=2200,event=False))
perf(A,"phase-set",error="TOD PRECEDES LAST CRUISE SAMPLE",flight=FLIGHT,stage="tod",point=dict(utc="00:40",fuel=1400,event=False))
point(A,"tod","01:00",1400)
point(A,"on","01:15",1300)
check("F5 single flight points",len(perf(B,"aircraft-flights")["flights"])==1)
check("retry after TOD",len(perf(B,"save",id=id2,sample=confirmed,**v2)["rows"])==2)
perf(A,"save",error="CRUISE CLOSED BY TOD",id=id3,sample=confirmed,**v2)
perf(B,"factor-master-reset",error="REFRESH ACTIVE FACTOR",revision=rev-1,**v2)
# Competing requests from two devices; only one may commit at the captured revision.
def contender(secret,value):
    try:
        return perf(secret,"factor",percent=value,revision=rev,**v2)
    except RuntimeError as e:
        if "REFRESH ACTIVE FACTOR" not in str(e): raise
        return None
with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
    results=list(pool.map(lambda pair: contender(*pair),[(A,1.5),(B,1.7)]))
check("one winner for competing factor writes",sum(x is not None for x in results)==1)
newrev=perf(A,"read")["revision"]
reset=perf(B,"factor-master-reset",revision=newrev,**v2)
check("scoped reset keeps samples and advances revision",reset["factor"]==0 and reset["revision"]>newrev and len(reset["rows"])==2)
perf(A,"factor",error="REFRESH ACTIVE FACTOR",percent=1,revision=newrev,**v2)
check("reset leaves other book/tail factors",perf(A,"read",tail=OTHER)["factor"]==-1.1 and perf(C,"read")["factor"]==2.3)
r=device(A,"master-reset",generation=0)
check("F5 only reset preserves F6",r["performanceGeneration"]==0 and len(perf(A,"read")["rows"])==2)
r=device(A,"master-reset-all",generation=1)
check("full reset increments performance generation",r["performanceGeneration"]==1)
check("full reset clears all A tail history/factors",perf(A,"read")["rows"]==[] and perf(B,"read",tail=OTHER)["factor"]==0 and perf(A,"aircraft-flights")["flights"]==[])
check("full reset preserves other book",perf(C,"read")["factor"]==2.3)
check("stale write rejected by epoch",perf(B,"factor",percent=1,revision=0,**v2)["performanceReset"] is True)
check("new generation write accepted",perf(B,"factor",percent=0.5,revision=0,regime="MNOP",calibrationProtocol=2,performanceGeneration=1)["factor"]==0.5)
device(A,"master-unlink")
perf(B,"read",error="DEVICE NOT LINKED")
check("revoked devices rejected and other book retained",perf(C,"read")["factor"]==2.3)
print("F6 PostgreSQL regression complete",flush=True)
