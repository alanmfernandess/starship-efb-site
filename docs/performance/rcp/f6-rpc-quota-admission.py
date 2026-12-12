"""Disposable local stack only. No hosted credentials, no real records."""
import base64, concurrent.futures, json, os, pathlib, re, secrets, shlex, subprocess, time, urllib.error, urllib.parse, urllib.request, uuid
root=pathlib.Path(os.environ["GITHUB_WORKSPACE"])
assert os.environ.get("GITHUB_ACTIONS")=="true"
assert os.environ.get("GITHUB_REF")=="refs/heads/research/rcp-prototype"
assert pathlib.Path.cwd()==pathlib.Path(os.environ["RUNNER_TEMP"])/"starship-quota-admission"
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
def check(label,condition):
    assert condition,label
    print("ADMISSION PASS",label,flush=True)
def count(scope,book=None):
    if book is None:
        return psql("select admitted||':'||refused from starship_private.rpc_quota_experiment where scope='"+scope+"'")
    assert str(uuid.UUID(book))==book
    return psql("select admitted||':'||refused from starship_private.rpc_book_quota_experiment where scope='"+scope+"' and book='"+book+"'")
def expire_all():
    psql("update starship_private.rpc_quota_experiment set started_at=clock_timestamp()-interval '61 seconds'; update starship_private.rpc_book_quota_experiment set started_at=clock_timestamp()-interval '61 seconds'")
def expr(payload):
    encoded=base64.b64encode(json.dumps(payload,separators=(",",":")).encode()).decode()
    return "convert_from(decode('"+encoded+"','base64'),'UTF8')::jsonb"
def verify(token):
    if token is None: return None
    req=urllib.request.Request(api+"/auth/v1/user",headers={"apikey":anon,"Authorization":"Bearer "+token})
    with urllib.request.build_opener(urllib.request.ProxyHandler({})).open(req,timeout=15) as response:
        return str(uuid.UUID(json.load(response)["id"]))
def tx(statement,uid=None,timeout=False):
    # Each psql invocation is a separate local database transaction. No payload in argv.
    # Local superuser merely simulates a trusted connection; SET ROLE enforces test grants.
    if uid is not None: assert str(uuid.UUID(uid))==uid
    claims=json.dumps(dict(sub=uid,role="authenticated") if uid else dict(role="anon"))
    script="begin; set local role starship_gateway_experiment; set local \"request.jwt.claim.sub\" = '"+(uid or "")+"'; set local \"request.jwt.claims\" = '"+claims+"'; "
    if timeout: script+="set local statement_timeout='100ms'; select pg_sleep(1); "
    script+="select "+statement+"; commit;"
    out=subprocess.run(["psql","-X",db,"-Atq","-v","ON_ERROR_STOP=1","-v","VERBOSITY=verbose","-f","-"],input=script,text=True,capture_output=True,timeout=20)
    if out.returncode: return False,out.stderr
    return True,json.loads(out.stdout.strip())
def diagnostic(error):
    # Never print raw SQL, CONTEXT, payloads, keys, or server messages.
    m=re.search(r"ERROR:\s+([0-9A-Z]{5}):",error)
    state=m.group(1) if m else "unknown"
    category=next((name for fragment,name in (
        ("permission denied to set role","role-switch"),
        ("permission denied for schema","schema-access"),
        ("permission denied for function","function-access"),
        ("permission denied for table","table-access"),
        ("invalid input syntax","invalid-cast"),
        ("statement timeout","statement-timeout")
    ) if fragment in error.lower()),"other")
    return "SQLSTATE="+state+" category="+category
def admit(endpoint,payload):
    assert endpoint in ("logbook","performance")
    ok,value=tx("starship_private.rpc_admission_experiment("+expr(payload)+",'"+endpoint+"')")
    assert ok,"admission transaction failed: "+diagnostic(value)
    return value
def business(endpoint,payload,uid=None,timeout=False):
    assert endpoint in ("logbook","performance")
    name="starship_logbook_device" if endpoint=="logbook" else "starship_aircraft_performance"
    return tx("starship_private."+name+"("+expr(payload)+")",uid,timeout)
def gateway(endpoint,payload,token=None):
    # This harness simulates trusted gateway orchestration; it is not a network gateway.
    # Cap is illustrative, not a decision on production request limits.
    if len(json.dumps(payload).encode())>65536: return 413,{}
    try: uid=verify(token)
    except urllib.error.HTTPError: return 401,{}
    decision=admit(endpoint,payload)
    if not decision["allowed"]:
        assert 1<=decision["retryAfter"]<=60
        return 429,decision
    ok,value=business(endpoint,payload,uid)
    if not ok:
        # Only expected synthetic business rejections are allowed here.
        assert "DEVICE NOT LINKED" in value or "DEVICE REVOKED" in value, "business transaction failed: "+diagnostic(value)
    return (200,value) if ok else (400,{})
def f5(secret,action,token=None,**kw): return gateway("logbook",dict(secret=secret,action=action,**kw),token)
def f6(secret,**kw): return gateway("performance",dict(secret=secret,action="read",tail="NDEMO",**kw))
def ok(res):
    assert res[0]==200,res[0]
    return res[1]
check("eleven local migrations",psql("select count(*) from supabase_migrations.schema_migrations")=="11")
subprocess.run(["psql","-X",db,"-v","ON_ERROR_STOP=1","-f",str(root/"docs/performance/rcp/f6-rpc-quota-admission.sql")],check=True)
time.sleep(3)
check("fixture connection has explicit SET permission",psql("select pg_has_role(current_user,'starship_gateway_experiment','SET')")=="t")
switched,proof=tx("jsonb_build_object('role',current_user,'uid',nullif(current_setting('request.jwt.claim.sub',true),''))")
assert switched,"restricted role probe failed: "+diagnostic(proof)
check("restricted role active with empty anonymous claim",proof=={"role":"starship_gateway_experiment","uid":None})
a,b,c,d,r1,r2=[secrets.token_hex(32) for _ in range(6)]
email=uuid.uuid4().hex+"@example.com"; password=secrets.token_urlsafe(24)
u=http("/auth/v1/admin/users",dict(email=email,password=password,email_confirm=True),key=admin)
assert u[0] in (200,201)
token=ok(http("/auth/v1/token?grant_type=password",dict(email=email,password=password)))["access_token"]
book1=ok(f5(a,"create",token,legacy=True,recovery=r1))["book"]
check("verified Auth UID reaches original legacy business function",psql("select count(*) from starship_private.books where legacy_owner='"+str(uuid.UUID(u[1]["id"]))+"'")=="1")
check("verified second device linked to same book",ok(f5(b,"recover",recovery=r1))["book"]==book1)
book2=ok(f5(c,"create",recovery=r2))["book"]
check("independent book and known identity",book2!=book1 and count("unlinked-access")=="3:0")
for bearer in (None,token,admin):
    key=admin if bearer==admin else anon
    for name,p in (("starship_logbook_device",dict(secret=a,action="status")),("starship_aircraft_performance",dict(secret=a,action="read",tail="NDEMO")),("rpc_admission_experiment",dict(p=dict(secret=a,action="status"),endpoint="logbook"))):
        assert http("/rest/v1/rpc/"+name,{"p":p} if name!="rpc_admission_experiment" else p,key=key,token=bearer)[0] in (401,403,404)
check("direct Data API calls cannot reach admission or business",True)
check("private functions denied to API roles and restricted gateway granted",psql("""select bool_and(not has_function_privilege(role,fn,'execute')) from unnest(array['anon','authenticated','service_role']) role cross join unnest(array['starship_private.starship_logbook_device(jsonb)','starship_private.starship_aircraft_performance(jsonb)','starship_private.rpc_admission_experiment(jsonb,text)']) fn""")=="t" and psql("select has_function_privilege('starship_gateway_experiment','starship_private.rpc_admission_experiment(jsonb,text)','execute') and not has_table_privilege('starship_gateway_experiment','starship_private.books','select')")=="t")
check("forged JWT refused before business",f5(d,"create",token="invalid.jwt.signature",legacy=True,recovery=secrets.token_hex(32))[0]==401 and count("unlinked-access")=="3:0")
check("illustrative body cap before DB admission",f5(a,"status",oversized="x"*70000)[0]==413 and count("aggregate-logbook")=="0:0")
check("valid linked credentials retain existing v1/v2 semantics",ok(f6(a))==ok(f6(b,regime="MNOP",calibrationProtocol=2)))
expire_all()
# Distinct transaction: expected business error, invalid cast and SQL cancellation must not undo admission.
p=dict(secret=a,action="read",tail="NDEMO",regime="RCP",calibrationProtocol=2)
assert admit("performance",p)["allowed"]
success,error=business("performance",p)
check("expected business rollback leaves admission committed",not success and "RCP NOT QUALIFIED" in error and count("performance",book1)=="1:0" and count("aggregate-performance")=="1:0")
p=dict(secret=a,action="read",tail="NDEMO",offset="invalid")
assert admit("performance",p)["allowed"]
success,error=business("performance",p)
check("unexpected SQL error leaves admission committed",not success and "invalid input syntax" in error and count("performance",book1)=="2:0")
p=dict(secret=a,action="read",tail="NDEMO")
assert admit("performance",p)["allowed"]
success,error=business("performance",p,timeout=True)
check("statement cancellation in separate transaction leaves admission committed",not success and "statement timeout" in error and count("performance",book1)=="3:0" and count("aggregate-performance")=="3:0")
expire_all()
# Twenty requests over two independent books, no more than 12 admitted globally.
with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
    outcomes=list(pool.map(lambda i:f6(a if i%2 else c),range(20)))
check("aggregate cap exact across concurrent independent books",sum(x[0]==200 for x in outcomes)==12 and sum(x[0]==429 for x in outcomes)==8 and count("aggregate-performance").split(":")[0]=="12")
check("book cap also enforced",all(int(count("performance",book).split(":")[0])<=8 for book in (book1,book2)))
check("aggregate F6 saturation leaves F5 status and sync available",ok(f5(a,"status"))["book"]==book1 and ok(f5(c,"sync",cursor=0,changes=[]))["rows"]==[])
# Invalid keys may not consume the verified-book aggregate budget.
expire_all()
for i in range(6):
    assert f6(secrets.token_hex(32),book=book1)[0]==(400 if i<4 else 429)
check("unknown credential flood isolated from aggregate book budget",count("unlinked-other")=="4:2" and ok(f6(a))["rows"]==[] and count("aggregate-performance")=="1:0")
check("no experimental migration registered",psql("select count(*) from supabase_migrations.schema_migrations")=="11")
print("ADMISSION EXPERIMENT COMPLETE",flush=True)
