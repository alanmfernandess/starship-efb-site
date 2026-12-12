"""Disposable local stack only. No hosted credentials, no real records."""
import concurrent.futures, json, os, pathlib, secrets, shlex, subprocess, time, urllib.error, urllib.parse, urllib.request, uuid
root=pathlib.Path(os.environ["GITHUB_WORKSPACE"])
assert os.environ.get("GITHUB_ACTIONS")=="true"
assert os.environ.get("GITHUB_REF")=="refs/heads/research/rcp-prototype"
assert pathlib.Path.cwd()==pathlib.Path(os.environ["RUNNER_TEMP"])/"starship-quota-identity"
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
def http(path,payload,key=anon,token=None,extra=None):
    req=urllib.request.Request(api.rstrip("/")+path,data=json.dumps(payload).encode(),headers={"apikey":key,"Authorization":"Bearer "+(token or key),"Content-Type":"application/json",**(extra or {})},method="POST")
    try:
        with urllib.request.build_opener(urllib.request.ProxyHandler({})).open(req,timeout=20) as r: return r.status,json.loads(r.read()),r.headers
    except urllib.error.HTTPError as e: return e.code,json.loads(e.read()),e.headers
def rpc(name,p,token=None): return http("/rest/v1/rpc/"+name,{"p":p},token=token)
def f5(secret,action,token=None,**kw): return rpc("starship_logbook_device",dict(secret=secret,action=action,**kw),token)
def f6(secret,token=None,**kw): return rpc("starship_aircraft_performance",dict(secret=secret,action="read",tail="NDEMO",**kw),token)
def check(label,condition):
    assert condition,label
    print("QUOTA PASS",label,flush=True)
def counts(scope,book=None):
    if book is None:
        return psql("select admitted||':'||refused from starship_private.rpc_quota_experiment where scope='"+scope+"'")
    assert str(uuid.UUID(book))==book
    return psql("select admitted||':'||refused from starship_private.rpc_book_quota_experiment where scope='"+scope+"' and book='"+book+"'")
def reset(scope,book=None):
    if book is None:
        psql("update starship_private.rpc_quota_experiment set started_at=clock_timestamp()-interval '61 seconds' where scope='"+scope+"'")
    else:
        assert str(uuid.UUID(book))==book
        psql("update starship_private.rpc_book_quota_experiment set started_at=clock_timestamp()-interval '61 seconds' where scope='"+scope+"' and book='"+book+"'")
def ok(res): assert res[0]==200,res[0]; return res[1]
def reject(res,status,message):
    assert res[0]==status and message in res[1].get("message",""),(res[0],message)
    if status==429: assert 1<=int(res[2]["Retry-After"])<=60
check("eleven local migrations",psql("select count(*) from supabase_migrations.schema_migrations")=="11")
subprocess.run(["psql","-X",db,"-v","ON_ERROR_STOP=1","-f",str(root/"docs/performance/rcp/f6-rpc-quota-identity.sql")],check=True)
time.sleep(3)
check("private quota tables and functions are inaccessible",psql("""select bool_and(not has_function_privilege(role,fn,'execute')) from unnest(array['anon','authenticated','service_role']) role cross join unnest(array['starship_private.starship_logbook_device(jsonb)','starship_private.starship_aircraft_performance(jsonb)','starship_private.rpc_quota_dispatch_experiment(jsonb,text)']) fn""")=="t" and psql("""select bool_and(not has_table_privilege(role,rel,'select') and not has_table_privilege(role,rel,'update')) from unnest(array['anon','authenticated','service_role']) role cross join unnest(array['starship_private.rpc_quota_experiment','starship_private.rpc_book_quota_experiment']) rel""")=="t")
a,b,c,d,r1,r2=[secrets.token_hex(32) for _ in range(6)]
email=uuid.uuid4().hex+"@example.com"; password=secrets.token_urlsafe(24)
u=http("/auth/v1/admin/users",dict(email=email,password=password,email_confirm=True),key=admin)
assert u[0] in (200,201)
token=ok(http("/auth/v1/token?grant_type=password",dict(email=email,password=password)))["access_token"]
book1=ok(f5(a,"create",token,legacy=True,recovery=r1))["book"]
check("real Auth legacy identity retained",psql("select count(*) from starship_private.books where legacy_owner is not null")=="1")
check("second credential verifies to same book",ok(f5(b,"recover",recovery=r1))["book"]==book1)
book2=ok(f5(c,"create",recovery=r2))["book"]
check("independent books and access pool",book1!=book2 and counts("unlinked-access")=="3:0")
reject(f5(d,"recover",recovery=secrets.token_hex(32)),400,"INVALID RECOVERY KEY")
reject(f5(d,"recover",recovery=r2),429,"TRY AGAIN LATER")
check("failed recovery and refusal persist",counts("unlinked-access")=="4:1")
check("linked users not blocked by anonymous access saturation",ok(f5(a,"status"))["book"]==book1 and ok(f5(c,"status"))["book"]==book2 and ok(f5(a,"generate"))["code"])
# Arbitrary identifiers or proxy headers must not create rows or charge the target book.
for i in range(6):
    fake=dict(secret=secrets.token_hex(32),action="read",tail="NDEMO",book=book1,device=str(uuid.uuid4()))
    res=http("/rest/v1/rpc/starship_aircraft_performance",{"p":fake},extra={"X-Forwarded-For":"192.0.2."+str(i+1)})
    reject(res,400 if i<4 else 429,"DEVICE NOT LINKED" if i<4 else "TRY AGAIN LATER")
check("rotating keys and spoofed headers confined to fixed unlinked pool",counts("unlinked-other")=="4:2" and counts("performance",book1)=="" and psql("select count(*) from starship_private.rpc_quota_experiment")=="2")
# Two real credentials in a book share the same budget.
with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
    outcomes=list(pool.map(lambda i:f6(a if i%2 else b),range(12)))
check("concurrent same-book quota is atomic across devices",sum(x[0]==200 for x in outcomes)==8 and sum(x[0]==429 for x in outcomes)==4 and counts("performance",book1)=="8:4")
for x in outcomes:
    if x[0]==429: reject(x,429,"TRY AGAIN LATER")
check("independent book remains usable when first is exhausted",ok(f6(c))["rows"]==[] and counts("performance",book2)=="1:0")
reject(f6(a,book=book2),429,"TRY AGAIN LATER")
check("claimed book cannot override verified principal",counts("performance",book1)=="8:5" and counts("performance",book2)=="1:0")
check("F5 status and sync retain separate quota",ok(f5(a,"status"))["book"]==book1 and ok(f5(b,"sync",cursor=0,changes=[]))["rows"]==[])
reset("performance",book1)
reject(f6(a,regime="RCP",calibrationProtocol=2),400,"RCP NOT QUALIFIED")
check("expired book window and RCP gate",counts("performance",book1)=="1:0" and ok(f6(a))==ok(f6(b,regime="MNOP",calibrationProtocol=2)))
# Revocation is re-evaluated at ingress, not cached as a trusted identity.
ok(f5(a,"master-unlink"))
reset("unlinked-other")
reject(f6(b),400,"DEVICE NOT LINKED")
check("revoked credential charged to unlinked pool not former book",counts("unlinked-other")=="1:0" and counts("performance",book1)=="3:0")
reset("unlinked-access")
check("recovery after expiry grants fresh real credential",ok(f5(d,"recover",recovery=r2))["book"]==book2 and counts("unlinked-access")=="1:0")
check("quota cardinality limited to three scopes per existing book",int(psql("select count(*) from starship_private.rpc_book_quota_experiment"))<=3*int(psql("select count(*) from starship_private.books")))
check("experiment not registered in migration history",psql("select count(*) from supabase_migrations.schema_migrations")=="11")
print("IDENTITY QUOTA EXPERIMENT COMPLETE",flush=True)
