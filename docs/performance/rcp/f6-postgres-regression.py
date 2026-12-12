"""Real PostgreSQL regression, ONLY on the fresh disposable CI service.
Minimal auth schema/roles stub; no Supabase HTTP/JWT or production credentials.
"""
import concurrent.futures
import json
import os
from pathlib import Path
import subprocess
import time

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
# Supabase postgres default ACL for sequences in public, verified read-only.
# Reproduce only the observed anon/authenticated portion in the disposable stub;
# no production grants or service_role emulation.
run("alter default privileges for role postgres in schema public grant usage, select, update on sequences to anon, authenticated;")
# Apply the formal migration AFTER baseline fingerprint and legacy fixtures.
migration_dir=ROOT/"supabase/migrations"
formal_files=sorted(migration_dir.glob("*_f6_regime_mnop_partition.sql"))
assert len(formal_files)==1, "exactly one formal F6 migration required"
formal=formal_files[0]
candidate=ROOT/"docs/performance/rcp/f6-regime-migration-candidate.sql"
assert formal.read_bytes()==candidate.read_bytes(), "formal migration differs from validated candidate"
baseline_files=sorted(f for f in migration_dir.glob("*.sql") if f!=formal and not f.name.endswith("_f6_legacy_sequence_hardening.sql"))
assert len(baseline_files)==9 and formal.name>baseline_files[-1].name, "unexpected migration chain"
for f in baseline_files:
    run(file=f)
    print("Applied baseline",f.name,flush=True)

# Compare the reconstructed schema BEFORE installing the RCP research candidate.
# Fingerprints cover object definitions and selected effective privileges, not data.
audit_dir=ROOT/"docs/performance/rcp"
expected={row["kind"]:row for row in json.loads((audit_dir/"f6-live-catalog-20261212.json").read_text())["categories"]}
actual={}
for line in run(file=audit_dir/"f6-catalog-fingerprint.sql").splitlines():
    kind,count,fingerprint,objects=line.split("|",3)
    actual[kind]={"kind":kind,"count":int(count),"fingerprint":fingerprint,"objects":json.loads(objects)}
assert all(len(row["objects"])==row["count"] for row in expected.values()), "duplicate/truncated live catalog keys"
assert all(len(row["objects"])==row["count"] for row in actual.values()), "duplicate/truncated local catalog keys"
mismatches=[]
for kind in sorted(set(expected)|set(actual)):
    e,a=expected.get(kind,{}),actual.get(kind,{})
    if e==a:
        print("CATALOG MATCH",kind,a["count"],a["fingerprint"],flush=True)
    else:
        eo,ao=e.get("objects",{}),a.get("objects",{})
        keys=[k for k in sorted(set(eo)|set(ao)) if eo.get(k)!=ao.get(k)]
        print("CATALOG DIFFERENCE",kind,"expected",e.get("count"),"actual",a.get("count"),"objects",json.dumps(keys),flush=True)
        for k in keys: print("CATALOG OBJECT",k,eo.get(k),ao.get(k),flush=True)
        mismatches.append(kind)
if mismatches:
    raise AssertionError("Production baseline catalog mismatch: "+", ".join(mismatches))
print("CATALOG RECONCILIATION COMPLETE",len(actual),"categories",sum(x["count"] for x in actual.values()),"object/category entries",flush=True)

# Capture the exact baseline function and fingerprint, only in the disposable DB.
baseline_catalog=run(file=audit_dir/"f6-catalog-fingerprint.sql")
baseline_perf_definition=run("select pg_get_functiondef('public.starship_aircraft_performance(jsonb)'::regprocedure)")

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
run(file=formal)
print("FORMAL MIGRATION APPLIED",formal.name,flush=True)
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


# Complementary cases use a separate synthetic book; never touch production.
D,E = "f"*64,"1"*64
REC_D = "2"*64
bookD=device(D,"create",recovery=REC_D)["book"]
check("additional test book and recovered peer",device(E,"recover",recovery=REC_D)["book"]==bookD and bookD not in (bookA,bookC))
point(D,"off","23:30",2500)
point(D,"toc","00:00",2200)
# v1 continues to write before the first full reset, without invented regime evidence.
legacy_after=perf(D,"save",id=id1,sample=legacy)
check("v1 post-migration sample preserved without explicit regime",len(legacy_after["rows"])==1 and "regime" not in legacy_after["rows"][0]["sample"])
check("v1 post-migration exact retry",perf(E,"save",id=id1,sample=legacy)["rows"]==legacy_after["rows"])
perf(E,"save",error="SAMPLE ID CONFLICT",id=id1,sample=dict(legacy,endFuel=1799))
check("v1 factor update visible to v2",perf(D,"factor",percent=1.1,revision=0)["factor"]==perf(E,"read",**v2)["factor"]==1.1)
revD=perf(D,"read")["revision"]
check("v1 factor reset compatible",perf(E,"factor-master-reset")["revision"]>revD and perf(D,"read",**v2)["factor"]==0)
for bad in (dict(confirmed,start="23:59"),dict(confirmed,end="00:30"),dict(confirmed,end="12:01"),dict(confirmed,start="invalid")):
    perf(D,"save",id=id2,sample=bad,error="CHECK CRUISE CHECKPOINT ORDER",**v2)
check("v2 UTC boundaries rejected without insert",len(perf(D,"read",**v2)["rows"])==1)
for bad in (dict(confirmed,endFuel=-1),dict(confirmed,endFuel=1750),dict(confirmed,endFuel=1800),dict(confirmed,startFuel=2201),dict(confirmed,startFuel="1750"),dict(confirmed,endFuel=None),{k:v for k,v in confirmed.items() if k!="startFuel"}):
    perf(D,"save",id=id2,sample=bad,error="CHECK CRUISE SAMPLE FOB",**v2)
check("v2 invalid FOB rejected without insert",len(perf(D,"read",**v2)["rows"])==1)
for bad in (dict(confirmed,basis="UNKNOWN"),dict(confirmed,profile="UNKNOWN"),dict(confirmed,tocUtc="00:00")):
    perf(D,"save",id=id2,sample=bad,error="CONFIRM ACTUAL STABLE MNOP INTERVAL",**v2)
perf(D,"save",id=id2,sample=confirmed,regime="MNOP",calibrationProtocol=3,error="INVALID CALIBRATION PROTOCOL")
check("v2 valid sample after rejects",len(perf(D,"save",id=id2,sample=confirmed,**v2)["rows"])==2)
# Seed synthetic pagination-only rows at equal timestamps, testing deterministic tie breaking.
# RPC write validation is tested above; privileged fixture setup does not stand in for RPC auth.
body=json.dumps(legacy).replace("'","''")
run(f"""insert into starship_private.performance_samples(book,tail,id,captured_at,sample)
select '{bookD}'::uuid,'{TAIL}',md5('page-sample-'||i)::uuid,'2020-01-01T00:00:00Z','{body}'::jsonb
from generate_series(1,102) i;
insert into starship_private.performance_flights(book,tail,flight,points,reference)
select '{bookD}'::uuid,'{TAIL}',(1000+i)::text||'/KAAA/KBBB/{TAIL}','{{}}'::jsonb,'{{}}'::jsonb
from generate_series(1,102) i;""")
def pages(secret,action,key,**kw):
    return [perf(secret,action,offset=n,**kw)[key] for n in (0,100,200)]
p1=pages(D,"read","rows")
p2=pages(E,"read","rows",**v2)
ids=[row["id"] for page in p1 for row in page]
check("sample pagination 100/4/0, v1/v2 identical and no duplicates",list(map(len,p1))==[100,4,0] and p1==p2 and len(set(ids))==104)
check("sample timestamp tie-break stable",ids[2:]==sorted(ids[2:]))
f1=pages(D,"aircraft-flights","flights")
f2=pages(E,"aircraft-flights","flights",**v2)
flights=[row["flight"] for page in f1 for row in page]
check("flight pagination 100/3/0 and deterministic ordering",list(map(len,f1))==[100,3,0] and f1==f2 and flights==sorted(set(flights),reverse=True))
check("pagination scope isolated",perf(D,"read",tail=OTHER)["rows"]==[] and perf(C,"aircraft-flights")["flights"]==[])
perf(D,"read",offset=-1,error="INVALID PERFORMANCE REQUEST")
# Concurrent full reset confirmations from two linked devices: exactly one epoch transition.
def reset_contender(secret):
    try:
        return device(secret,"master-reset-all",generation=0)
    except RuntimeError as e:
        if "RESET CONFIRMATION STALE" not in str(e): raise
        return None
with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
    resets=list(pool.map(reset_contender,[D,E]))
check("concurrent full reset exactly one winner",sum(x is not None for x in resets)==1 and next(x for x in resets if x is not None)["performanceGeneration"]==1)
check("concurrent reset clears all pages and keeps other book",perf(D,"read")["rows"]==[] and perf(D,"aircraft-flights")["flights"]==[] and perf(C,"read")["factor"]==2.3)
for action,kw in (
    ("phase-set",dict(flight=FLIGHT,stage="off",point=dict(utc="23:30",fuel=2500))),
    ("phase-correct",dict(flight=FLIGHT,stage="off",point=dict(utc="23:30",fuel=2500))),
    ("save",dict(id=id3,sample=legacy)),
    ("factor",dict(percent=1,revision=0)),
    ("factor-master-reset",{}),
):
    perf(D,action,error="PERFORMANCE RESET RELOAD EFB",**kw)
    assert perf(E,action,**kw,**v2)["performanceReset"] is True
check("all five old writes rejected after epoch change",perf(D,"read")["rows"]==[] and perf(D,"read")["factor"]==0)
# A race between a write and unlink may linearize in either order. After unlink,
# neither device may write or read. Recovery with a new synthetic device verifies retained data.
def write_race():
    try:
        return perf(E,"factor",percent=0.7,revision=0,regime="MNOP",calibrationProtocol=2,performanceGeneration=1)
    except RuntimeError as e:
        if "DEVICE NOT LINKED" not in str(e) and "DEVICE REVOKED" not in str(e): raise
        return None
with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
    write_future=pool.submit(write_race)
    unlink_future=pool.submit(device,D,"master-unlink")
    written=write_future.result()
    unlinked=unlink_future.result()
perf(D,"read",error="DEVICE NOT LINKED")
perf(E,"factor",percent=1,revision=0,performanceGeneration=1,error="DEVICE NOT LINKED")
check("unlink race rejects subsequent writes and preserves linearized result",unlinked["unlinked"] is True and run(f"select count(*) from starship_private.performance_factors where book='{bookD}'::uuid")==("1" if written is not None else "0"))
check("unrelated book survives complementary races",perf(C,"read")["factor"]==2.3)
print("F6 complementary PostgreSQL regression complete",flush=True)

# Security and rollback rehearsal; retain previous 41 groups independently.
print("F6 SECURITY AND ROLLBACK REHEARSAL",flush=True)
def security_check(name,truth):
    if not truth: raise AssertionError(name)
    print("SECURITY PASS",name,flush=True)
def rollback_check(name,truth):
    if not truth: raise AssertionError(name)
    print("ROLLBACK PASS",name,flush=True)

# Role checks: direct table access denied, helpers not executable, RPC explicit.
for role in ("anon","authenticated"):
    run(f"set role {role}; select * from starship_private.books",error="permission denied")
    run(f"set role {role}; select * from starship_private.performance_samples",error="permission denied")
    security_check(role+" private schema and tables inaccessible",run(f"""select
      not has_schema_privilege('{role}','starship_private','USAGE')
      and not exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace
        where n.nspname='starship_private' and c.relkind='r'
        and has_table_privilege('{role}',c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN'))
      and not has_function_privilege('{role}','starship_private.perf_clock(text)','EXECUTE')
      and not has_function_privilege('{role}','starship_private.guard_legacy_logbook_reset()','EXECUTE')""")=="t")
    payload=json.dumps(dict(secret="0"*64,action="read",tail=TAIL,book=bookC))
    run(f"set role {role}; select public.starship_aircraft_performance('{payload}'::jsonb)",error="DEVICE NOT LINKED")
    security_check(role+" unlinked credential cannot read specified book",True)
security_check("RPCs restricted to explicit grants, fixed empty search path",run("""select count(*)=2 and bool_and(
    p.prosecdef and p.proconfig=array['search_path=""'] and not exists(
      select 1 from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
      where a.grantee=0 and a.privilege_type='EXECUTE'))
    from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.proname in ('starship_aircraft_performance','starship_logbook_device')""")=="t")
# Simulated identity is NOT JWT verification; real Auth/PostgREST remains a separate gate.
run("""create or replace function auth.uid() returns uuid language sql stable as $$
select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
insert into auth.users(id) values ('10000000-0000-4000-8000-000000000001'),('10000000-0000-4000-8000-000000000002');""")
u1,u2="10000000-0000-4000-8000-000000000001","10000000-0000-4000-8000-000000000002"
def legacy_session(uid,sql,error=None):
    return run(f"set role authenticated; set request.jwt.claim.sub = '{uid}'; "+sql,error=error)
def legacy_insert(uid,key):
    return legacy_session(uid,f"""insert into public.starship_logbook_changes(change_id,report_key,payload)
      values ('{key}','{key}',jsonb_build_object('key','{key}')) returning sequence""")
k1,k2,k3="20000000-0000-4000-8000-000000000001","20000000-0000-4000-8000-000000000002","20000000-0000-4000-8000-000000000003"
assert int(legacy_insert(u1,k1))>0
assert int(legacy_insert(u2,k2))>0
security_check("legacy RLS owner isolation",legacy_session(u1,"select count(*) from public.starship_logbook_changes")=="1" and legacy_session(u2,"select count(*) from public.starship_logbook_changes")=="1")
run("set role anon; select * from public.starship_logbook_changes",error="permission denied")
security_check("legacy anonymous direct read denied",True)
# Test proposed ACL tightening separately; restore exact known baseline grants afterward.
seq="public.starship_logbook_changes_sequence_seq"
run(f"revoke all on sequence {seq} from anon,authenticated")
try:
    for role in ("anon","authenticated"):
        security_check(role+" explicit sequence access removed",run(f"select not has_sequence_privilege('{role}','{seq}','USAGE,SELECT,UPDATE')")=="t")
        run(f"set role {role}; select nextval('{seq}')",error="permission denied")
        run(f"set role {role}; select last_value from {seq}",error="permission denied")
    security_check("identity insert and RETURNING sequence still work without direct ACL",int(legacy_insert(u1,k3))>0)
    security_check("legacy RLS still isolates after revoke",legacy_session(u1,"select count(*) from public.starship_logbook_changes")=="2" and legacy_session(u2,"select count(*) from public.starship_logbook_changes")=="1")
finally:
    run(f"grant usage,select,update on sequence {seq} to anon,authenticated")

# R4: exercise the private per-book fence while RCP remains physically blocked.
# Only disposable synthetic books; no public activation endpoint.
G,H="5"*64,"6"*64
bookG=device(G,"create",recovery="7"*64)["book"]
check("R4 two devices one fenced book",device(H,"recover",recovery="7"*64)["book"]==bookG)
point(G,"off","23:30",2500)
point(G,"toc","00:00",2200)
perf(G,"save",id=id1,sample=legacy)
initial=perf(G,"factor",percent=1,revision=0)
check("R4 fence defaults off",run(f"select not calibration_v2_required from starship_private.books where id='{bookG}'::uuid")=="t")
run(f"begin; select pg_advisory_xact_lock(hashtextextended('{bookG}'::text,0)); update starship_private.books set calibration_v2_required=true where id='{bookG}'::uuid; commit;")
for action,kw in [
    ("save",dict(id=id2,sample=legacy)),
    ("save",dict(id=id1,sample=legacy)),
    ("factor",dict(percent=2,revision=initial["revision"])),
    ("factor-master-reset",dict(revision=initial["revision"])),
]:
    perf(H,action,error="CALIBRATION UPGRADE REQUIRED",**kw)
check("R4 legacy writes and retries leave existing rows and revisions intact",perf(G,"read")==initial)
perf(H,"factor",percent=2,revision=initial["revision"],regime="MNOP",calibrationProtocol=2,error="CALIBRATION UPGRADE REQUIRED")
perf(H,"factor",percent=2,**v2,error="REFRESH ACTIVE FACTOR")
perf(H,"factor-master-reset",**v2,error="REFRESH ACTIVE FACTOR")
accepted=perf(H,"save",id=id2,sample=confirmed,**v2)
check("R4 explicit v2 save and exact retry preserved",len(accepted["rows"])==2 and perf(G,"save",id=id2,sample=confirmed,**v2)==accepted)
perf(H,"save",id=id2,sample=dict(confirmed,endFuel=1499),**v2,error="SAMPLE ID CONFLICT")
new_factor=perf(H,"factor",percent=1.5,revision=initial["revision"],**v2)
check("R4 v2 factor and reset work under fence",perf(G,"factor-master-reset",revision=new_factor["revision"],**v2)["revision"]>new_factor["revision"])
perf(G,"read",regime="RCP",calibrationProtocol=2,error="RCP NOT QUALIFIED")
check("R4 other book remains compatible",perf(C,"read")["factor"]==2.3 and run(f"select not calibration_v2_required from starship_private.books where id='{bookC}'::uuid")=="t")
check("R4 legacy cannot toggle private fence",run("select not has_column_privilege('anon','starship_private.books','calibration_v2_required','UPDATE') and not has_column_privilege('authenticated','starship_private.books','calibration_v2_required','UPDATE')")=="t")
point(G,"tod","01:00",1400)
check("R4 legacy flight points remain shared and readable",len(perf(H,"aircraft-flights")["flights"])==1)
device(G,"master-reset-all",generation=0)
check("R4 full synthetic reset preserves fence",run(f"select calibration_v2_required from starship_private.books where id='{bookG}'::uuid")=="t")
perf(H,"factor",percent=1,revision=0,performanceGeneration=1,error="CALIBRATION UPGRADE REQUIRED")
# Rehearse rollback only with RCP blocked and fences explicitly deactivated.
run(f"begin; select pg_advisory_xact_lock(hashtextextended('{bookG}'::text,0)); update starship_private.books set calibration_v2_required=false where id='{bookG}'::uuid; commit;")
check("R4 rollback precondition no enabled fences",run("select not exists(select 1 from starship_private.books where calibration_v2_required)")=="t")

# R4 deterministic transition races: assert actual advisory-lock overlap,
# not just parallel submission. Both orders use real RPCs and private test DDL state.
point(G,"off","23:30",2500,performanceGeneration=1)
point(G,"toc","00:00",2200,performanceGeneration=1)
perf(G,"save",id=id1,sample=legacy,performanceGeneration=1)
race_initial=perf(G,"factor",percent=0.5,revision=0,performanceGeneration=1)
fence_sql=f"select pg_advisory_xact_lock(hashtextextended('{bookG}'::text,0)); update starship_private.books set calibration_v2_required=true where id='{bookG}'::uuid;"
def tagged_perf_sql(tag,action,**kw):
    body=json.dumps(dict(secret=H,tail=TAIL,action=action,performanceGeneration=1,**kw),ensure_ascii=False).replace("'","''")
    return f"set local application_name='{tag}'; set local role anon; select public.starship_aircraft_performance('{body}'::jsonb);"

def await_lock(holder_tag,waiter_tags=()):
    # Each observation is a fresh PostgreSQL connection and snapshot.
    # Match lock identity, not merely a generic waiting backend.
    deadline=time.monotonic()+10
    names=",".join("'"+tag+"'" for tag in waiter_tags)
    while time.monotonic()<deadline:
        holder=f"""select l.* from pg_locks l join pg_stat_activity a on a.pid=l.pid
          where a.application_name='{holder_tag}' and l.locktype='advisory' and l.granted"""
        if waiter_tags:
            observed=run(f"""with h as ({holder})
                select count(distinct a.application_name) from h join pg_locks l
                  on l.locktype=h.locktype and l.database is not distinct from h.database
                  and l.classid=h.classid and l.objid=h.objid and l.objsubid=h.objsubid
                join pg_stat_activity a on a.pid=l.pid
                where not l.granted and a.application_name in ({names})""")
            if observed==str(len(waiter_tags)):
                return
        elif run(f"select count(*) from ({holder}) h")=="1":
            return
        time.sleep(0.05)
    raise AssertionError("R4 required overlapping advisory locks not observed: "+holder_tag)

def held_transaction(tag,sql,contenders):
    proc=subprocess.Popen(BASE,env=ENV,text=True,stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.PIPE)
    pool=concurrent.futures.ThreadPoolExecutor(max_workers=len(contenders))
    try:
        proc.stdin.write(f"begin; set local application_name='{tag}'; "+sql+"\n")
        proc.stdin.flush()
        await_lock(tag)
        futures=[pool.submit(run,statement,error=expected) for _,statement,expected in contenders]
        await_lock(tag,[name for name,_,_ in contenders])
        stdout,stderr=proc.communicate(input="commit;\n",timeout=15)
        if proc.returncode:
            raise RuntimeError(stderr)
        return [f.result(timeout=20) for f in futures]
    finally:
        if proc.poll() is None:
            proc.kill()
            proc.communicate(timeout=10)
        pool.shutdown(wait=True,cancel_futures=True)

# Transition first: each real legacy writer is observed waiting on the book lock,
# and must see the newly committed fence rather than the old unlocked state.
legacy_contenders=[
    ("r4_save_wait",tagged_perf_sql("r4_save_wait","save",id=id2,sample=confirmed),"CALIBRATION UPGRADE REQUIRED"),
    ("r4_factor_wait",tagged_perf_sql("r4_factor_wait","factor",percent=1.5,revision=race_initial["revision"]),"CALIBRATION UPGRADE REQUIRED"),
    ("r4_reset_wait",tagged_perf_sql("r4_reset_wait","factor-master-reset",revision=race_initial["revision"]),"CALIBRATION UPGRADE REQUIRED"),
]
held_transaction("r4_transition_first",fence_sql,legacy_contenders)
check("R4 transition first blocks three overlapping legacy writers",perf(G,"read")==race_initial)
# In the reverse order the writer holds the lock until its RPC commits;
# the transition may not discard or overwrite that accepted revision.
run(f"begin; select pg_advisory_xact_lock(hashtextextended('{bookG}'::text,0)); update starship_private.books set calibration_v2_required=false where id='{bookG}'::uuid; commit;")
held_transaction("r4_writer_first",tagged_perf_sql("r4_writer_first","factor",percent=1.5,revision=race_initial["revision"]),
    [("r4_transition_wait","set local application_name='r4_transition_wait'; "+fence_sql,None)])
race_final=perf(G,"read")
check("R4 writer first commits revision before transition",race_final["factor"]==1.5 and race_final["revision"]>race_initial["revision"] and race_final["rows"]==race_initial["rows"])
perf(H,"factor-master-reset",revision=race_final["revision"],performanceGeneration=1,error="CALIBRATION UPGRADE REQUIRED")
check("R4 fence active after writer-first transition",perf(G,"read")==race_final)
perf(H,"factor",percent=2,revision=race_final["revision"],calibrationProtocol=2,regime="MNOP",performanceGeneration=1)
check("R4 explicit compatible writer remains available after race",perf(G,"read")["factor"]==2 and perf(C,"read")["factor"]==2.3)
run(f"begin; select pg_advisory_xact_lock(hashtextextended('{bookG}'::text,0)); update starship_private.books set calibration_v2_required=false where id='{bookG}'::uuid; commit;")
check("R4 concurrent transition rehearsal leaves rollback precondition",run("select not exists(select 1 from starship_private.books where calibration_v2_required)")=="t")

# Rollback rehearsal with new v2 data, legacy rows, factors and reset tombstones.
F="3"*64
bookF=device(F,"create",recovery="4"*64)["book"]
point(F,"off","23:30",2500)
point(F,"toc","00:00",2200)
perf(F,"save",id=id1,sample=legacy)
perf(F,"save",id=id2,sample=confirmed,**v2)
first=perf(F,"factor",percent=1.25,revision=0,**v2)
reset=perf(F,"factor-master-reset",revision=first["revision"],**v2)
perf(F,"factor",tail=OTHER,percent=0.5,revision=0,**v2)
# Compare full synthetic row sets (including JSON) excluding only physical regime columns.
tables=("books","changes","devices","pairings","performance_factors","performance_factor_resets","performance_flights","performance_samples")
def data_snapshot():
    return {t:run(f"""select coalesce(jsonb_agg(j order by j::text),'[]'::jsonb)
        from (select to_jsonb(x)-'regime'-'calibration_v2_required' j from starship_private.{t} x) a""") for t in tables}
before_rollback=data_snapshot()
expected_read=perf(F,"read",**v2)
rollback_check("precondition: only MNOP physical partition exists",run("""select
    not exists(select 1 from starship_private.performance_factors where regime is distinct from 'MNOP')
    and not exists(select 1 from starship_private.performance_factor_resets where regime is distinct from 'MNOP')
    and not exists(select 1 from starship_private.performance_samples where regime is distinct from 'MNOP')""")=="t")
# No production rollback file: inverse generated from the exact reconstructed baseline.
# All mutations are transactional; quiescence required in a real deployment.
inverse=baseline_perf_definition.rstrip(";")+";\n"+"""
drop index starship_private.performance_factors_regime_revision_idx;
drop index starship_private.performance_samples_regime_history_idx;
alter table starship_private.performance_factor_resets drop constraint performance_factor_resets_pkey;
alter table starship_private.performance_factor_resets drop column regime;
alter table starship_private.performance_factor_resets add primary key (book,tail);
alter table starship_private.performance_factors drop column regime;
alter table starship_private.performance_samples drop column regime;
alter table starship_private.books drop column calibration_v2_required;
"""
# Exercise an intentional late failure and confirm DDL/data atomicity.
run("begin; "+inverse+" select 1/0; commit;",error="division by zero")
rollback_check("failed inverse is atomic",data_snapshot()==before_rollback and perf(F,"read",**v2)==expected_read)
run("begin; "+inverse+" commit;")
rollback_check("inverse restores all 13 baseline catalog fingerprints",run(file=audit_dir/"f6-catalog-fingerprint.sql")==baseline_catalog)
rollback_check("all synthetic application row sets preserved",data_snapshot()==before_rollback)
rollback_check("legacy read after inverse preserves confirmed JSON and reset revision",perf(F,"read")==expected_read and perf(F,"read")["revision"]==reset["revision"])
# Do not operate v2 clients with downgraded backend: old RPC lacks protocol gates.
# Reapply formal SQL only in disposable DB to demonstrate recovery.
run(file=formal)
rollback_check("formal migration reapplies after inverse and preserves rows",data_snapshot()==before_rollback and perf(F,"read",**v2)==expected_read)
perf(F,"read",error="RCP NOT QUALIFIED",regime="RCP",calibrationProtocol=2)
rollback_check("RCP remains blocked after recovery",True)
print("F6 SECURITY AND ROLLBACK REHEARSAL COMPLETE",flush=True)

# RCP observation candidate, after the original migration/rollback assertions.
run(file=audit_dir/"f6-rcp-observation-release-candidate.sql")
I="8"*64
bookI=device(I,"create",recovery="9"*64)["book"]
assert bookI not in {bookA,bookC,bookD,bookF,bookG}, "RCP fixture must be a fresh isolated book"
flightI="987/KAAA/KBBB/"+TAIL
release="SYNTHETIC_TEST_ONLY"
rcp=dict(regime="RCP",calibrationProtocol=2,performanceGeneration=0,releaseVersion=release)
perf(I,"rcp-capability",flight=flightI,error="RCP NOT QUALIFIED",**rcp)
run(f"begin; select pg_advisory_xact_lock(hashtextextended('{bookI}'::text,0)); update starship_private.books set calibration_v2_required=true,rcp_release_version='{release}' where id='{bookI}'::uuid; commit;")
cap=perf(I,"rcp-capability",flight=flightI,**rcp)
check("RCP capability is authenticated and scoped",cap["book"]==bookI and cap["flightId"]==flightI and cap["status"]=="READY")
perf(C,"rcp-capability",flight=flightI,error="RCP NOT QUALIFIED",**rcp)
perf(I,"rcp-capability",flight=flightI,error="RCP NOT QUALIFIED",**{**rcp,"releaseVersion":"OLD"})
reference=dict(cruiseMode="RCP",releaseVersion=release,cruise=dict(seconds=3600,fuel=900))
for stage,utc,fob in [("off","10:00",2600),("toc","10:20",2400)]:
    perf(I,"phase-set",flight=flightI,stage=stage,point=dict(utc=utc,fuel=fob),reference=reference,includeReference=True,**v2)
check("RCP planned reference persisted once per flight",perf(I,"phase-read",flight=flightI,includeReference=True)["reference"]==reference)
retry=perf(I,"phase-set",flight=flightI,stage="off",point=dict(utc="10:00",fuel=2600),reference=dict(cruiseMode="MNOP"),includeReference=True,**v2)
check("Lost OFF acknowledgement returns original RCP reference",retry["reference"]==reference)
obs=dict(tail=TAIL,flight=flightI,regime="RCP",basis="BEECHCRAFT RCP · 1600 RPM · MEASURED ONLY",profile="BLACK SQUARE STARSHIP",
         releaseVersion=release,regimeEvidence="MANUAL_STABLE_INTERVAL",stable=True,rpm=1600,start="10:25",end="10:55",
         startFuel=2350,endFuel=1950,zfw=11500,level=220,isa=0,torque=80,antiIce="off",actual=400,minutes=30)
res=perf(I,"save",id=id1,sample=obs,**rcp)
check("RCP observations do not receive MNOP factor",res["factor"] is None and res["revision"] is None and len(res["rows"])==1)
check("RCP excluded from legacy MNOP history",perf(I,"read")["rows"]==[])
check("exact RCP retry is idempotent",perf(I,"save",id=id1,sample=obs,**rcp)["rows"]==res["rows"])
perf(I,"save",id=id1,sample={**obs,"torque":81},error="SAMPLE ID CONFLICT",**rcp)
perf(I,"save",id=id2,sample=obs,error="OVERLAPPING CRUISE SAMPLE",**rcp)
perf(I,"factor",percent=1,revision=0,error="RCP NOT QUALIFIED",**rcp)
perf(I,"save",id=id2,sample={**obs,"factor":0},error="CONFIRM ACTUAL STABLE RCP INTERVAL",**rcp)
perf(I,"phase-set",flight=flightI,stage="tod",point=dict(utc="10:50",fuel=1900),error="TOD PRECEDES LAST CRUISE SAMPLE")
perf(I,"phase-set",flight=flightI,stage="tod",point=dict(utc="11:00",fuel=1900),reference=dict(cruiseMode="MNOP"),**v2)
check("TOD does not overwrite RCP planned reference",perf(I,"phase-read",flight=flightI,includeReference=True)["reference"]==reference)
print("RCP OBSERVATION CANDIDATE PASS",flush=True)
