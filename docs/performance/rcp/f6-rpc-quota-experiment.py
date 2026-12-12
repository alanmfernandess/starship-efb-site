"""Disposable local stack only. No hosted credentials, no real records."""
import concurrent.futures, json, os, pathlib, secrets, shlex, subprocess, time, urllib.error, urllib.parse, urllib.request, uuid
root=pathlib.Path(os.environ["GITHUB_WORKSPACE"])
assert os.environ.get("GITHUB_ACTIONS")=="true"
assert os.environ.get("GITHUB_REF")=="refs/heads/research/rcp-prototype"
assert pathlib.Path.cwd()==pathlib.Path(os.environ["RUNNER_TEMP"])/"starship-quota"
assert not any(os.environ.get(k) for k in ("SUPABASE_ACCESS_TOKEN","SUPABASE_DB_PASSWORD","SUPABASE_PROJECT_ID"))
cfg={}
for line in subprocess.check_output(["supabase","status","--output","env"],text=True).splitlines():
    if "=" in line:
        k,v=line.split("=",1)
        if k in ("API_URL","DB_URL","ANON_KEY","SERVICE_ROLE_KEY"): cfg[k]=shlex.split(v)[0]
api,db,anon,admin=[cfg[k] for k in ("API_URL","DB_URL","ANON_KEY","SERVICE_ROLE_KEY")]
for url in (api,db): assert urllib.parse.urlsplit(url).hostname in ("localhost","127.0.0.1")
def psql(s):
    return subprocess.check_output(["psql","-X",db,"-Atq","-v","ON_ERROR_STOP=1","-c",s],text=True).strip()
def http(path,payload,key=anon,token=None):
    req=urllib.request.Request(api.rstrip("/")+path,data=json.dumps(payload).encode(),headers={"apikey":key,"Authorization":"Bearer "+(token or key),"Content-Type":"application/json"},method="POST")
    try:
        with urllib.request.build_opener(urllib.request.ProxyHandler({})).open(req,timeout=20) as r: return r.status,json.loads(r.read()),r.headers
    except urllib.error.HTTPError as e: return e.code,json.loads(e.read()),e.headers
def rpc(name,p,token=None): return http("/rest/v1/rpc/"+name,{"p":p},token=token)
def f5(secret,action,token=None,**kw): return rpc("starship_logbook_device",dict(secret=secret,action=action,**kw),token)
def f6(secret,token=None,**kw): return rpc("starship_aircraft_performance",dict(secret=secret,action="read",tail="NDEMO",**kw),token)
def check(label,condition):
    assert condition,label
    print("QUOTA PASS",label,flush=True)
def counts(scope):
    return psql("select admitted||':'||refused from starship_private.rpc_quota_experiment where scope='"+scope+"'")
def reset(scope):
    psql("update starship_private.rpc_quota_experiment set started_at=clock_timestamp()-interval '61 seconds' where scope='"+scope+"'")
def ok(res): assert res[0]==200,res[0]; return res[1]
def reject(res,status,message):
    assert res[0]==status and message in res[1].get("message",""),(res[0],message)
    if status==429: assert 1<=int(res[2]["Retry-After"])<=60
check("eleven historical/formal local migrations",psql("select count(*) from supabase_migrations.schema_migrations")=="11")
subprocess.run(["psql","-X",db,"-v","ON_ERROR_STOP=1","-f",str(root/"docs/performance/rcp/f6-rpc-quota-experiment.sql")],check=True)
time.sleep(3)
check("private implementation and quota are inaccessible to public roles",psql("""select bool_and(not has_function_privilege(role,fn,'execute')) from unnest(array['anon','authenticated','service_role']) role cross join unnest(array['starship_private.starship_logbook_device(jsonb)','starship_private.starship_aircraft_performance(jsonb)','starship_private.rpc_quota_dispatch_experiment(jsonb,text)']) fn""")=="t" and psql("select not has_table_privilege('anon','starship_private.rpc_quota_experiment','select') and not has_table_privilege('authenticated','starship_private.rpc_quota_experiment','update')")=="t")
a,b,c,recovery=[secrets.token_hex(32) for _ in range(4)]
email=uuid.uuid4().hex+"@example.com"; password=secrets.token_urlsafe(24)
u=http("/auth/v1/admin/users",dict(email=email,password=password,email_confirm=True),key=admin)
assert u[0] in (200,201)
session=ok(http("/auth/v1/token?grant_type=password",dict(email=email,password=password)))
token=session["access_token"]
book=ok(f5(a,"create",token,legacy=True,recovery=recovery))["book"]
check("legacy Auth identity remains available",psql("select count(*) from starship_private.books where legacy_owner is not null")=="1")
check("second device recovers with same book",ok(f5(b,"recover",recovery=recovery))["book"]==book)
for _ in range(2): reject(f5(c,"recover",recovery=secrets.token_hex(32)),400,"INVALID RECOVERY KEY")
check("business rejection admission persists",counts("access")=="4:0")
reject(f5(c,"create",recovery=secrets.token_hex(32)),429,"TRY AGAIN LATER")
check("429 persists and prevents create",counts("access")=="4:1" and psql("select count(*) from starship_private.books")=="1")
check("status and sync unaffected by exhausted access class",ok(f5(a,"status"))["book"]==book and ok(f5(a,"sync",cursor=0,changes=[]))["rows"]==[])
reset("access")
check("expired window admits again",ok(f5(c,"create",recovery=secrets.token_hex(32)))["book"]!=book and counts("access")=="1:0")
reset("performance")
# Concurrent requests use different books or secrets; a shared cap must remain atomic.
with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
    outcomes=list(pool.map(lambda i:f6(a if i%2 else b),range(12)))
check("concurrent admission exact cap",sum(x[0]==200 for x in outcomes)==8 and sum(x[0]==429 for x in outcomes)==4 and counts("performance")=="8:4")
for x in outcomes:
    if x[0]==429: reject(x,429,"TRY AGAIN LATER")
reset("performance")
reject(f6(a,regime="RCP",calibrationProtocol=2),400,"RCP NOT QUALIFIED")
reject(f6(secrets.token_hex(32)),400,"DEVICE NOT LINKED")
check("RCP gate and authorization preserved; errors counted",counts("performance")=="2:0")
check("v1/v2 compatibility and new window",ok(f6(a))==ok(f6(b,regime="MNOP",calibrationProtocol=2)))
check("no experimental migration registered",psql("select count(*) from supabase_migrations.schema_migrations")=="11")
print("QUOTA EXPERIMENT COMPLETE",flush=True)
