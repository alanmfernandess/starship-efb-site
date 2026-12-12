"""Gate A initial real HTTP integration; disposable CI only."""
import base64, re, json, os, pathlib, secrets, shlex, subprocess, time, urllib.error, urllib.parse, urllib.request, uuid, socket
from f6_rpc_commit_fault import CommitFaultProxy
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
root = pathlib.Path(os.environ["GITHUB_WORKSPACE"])
assert os.environ.get("GITHUB_ACTIONS") == "true"
assert os.environ.get("GITHUB_REF") == "refs/heads/research/rcp-prototype"
assert pathlib.Path.cwd() == pathlib.Path(os.environ["RUNNER_TEMP"])/"starship-rpc-gateway"
assert not any(os.environ.get(k) for k in ("SUPABASE_ACCESS_TOKEN","SUPABASE_DB_PASSWORD","SUPABASE_PROJECT_ID"))
cfg = {}
for line in subprocess.check_output(["supabase","status","--output","env"],text=True).splitlines():
    if "=" in line:
        k,v = line.split("=",1)
        if k in ("API_URL","DB_URL","ANON_KEY","SERVICE_ROLE_KEY"):
            cfg[k] = shlex.split(v)[0]
api, db, anon, admin = [cfg[k] for k in ("API_URL","DB_URL","ANON_KEY","SERVICE_ROLE_KEY")]
for url in (api,db):
    assert urllib.parse.urlsplit(url).hostname in ("localhost","127.0.0.1")
def sql(s, url=db, env=None):
    p = subprocess.run(["psql","-X",url,"-Atq","-v","ON_ERROR_STOP=1","-v","VERBOSITY=verbose","-f","-"],
                       input=s,text=True,capture_output=True,env=env,timeout=15)
    if p.returncode:
        m=re.search(r"(?:ERROR|FATAL):\s+([0-9A-Z]{5}):",p.stderr)
        state=m.group(1) if m else "unknown"
        raise AssertionError("fixture SQL failed SQLSTATE="+state)
    return p.stdout.strip()
def http(url, payload=None, headers=None, method="POST", raw=None):
    data = raw if raw is not None else (json.dumps(payload).encode() if payload is not None else None)
    req = urllib.request.Request(url,data=data,headers={"Content-Type":"application/json",**(headers or {})},method=method)
    try:
        with urllib.request.build_opener(urllib.request.ProxyHandler({})).open(req,timeout=12) as r:
            body=r.read()
            return r.status,json.loads(body) if body else None,r.headers
    except urllib.error.HTTPError as e:
        body=e.read()
        return e.code,json.loads(body) if body else None,e.headers
def check(label, value):
    assert value,label
    print("GATEWAY PASS",label,flush=True)
def ok(res):
    assert res[0]==200, "unexpected HTTP status "+str(res[0])
    return res[1]
check("eleven local migrations",sql("select count(*) from supabase_migrations.schema_migrations;")=="11")
# Snapshot only application catalog and original RPC grants before experimental DDL.
fingerprint_sql=(root/"docs/performance/rcp/f6-catalog-fingerprint.sql").read_text()
baseline_catalog=sql(fingerprint_sql)
grant_restore=sql("""select string_agg(format('grant execute on function public.%I(jsonb) to %s%s;',p.proname,
 case when a.grantee=0 then 'PUBLIC' else quote_ident(pg_get_userbyid(a.grantee)) end,
 case when a.is_grantable then ' with grant option' else '' end), E'\n' order by p.proname,a.grantee)
 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
 cross join lateral aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
 where n.nspname='public' and p.proname in ('starship_logbook_device','starship_aircraft_performance') and a.privilege_type='EXECUTE';""")
assert grant_restore
password=secrets.token_hex(32)
# Create the dedicated login directly, relying on safe PostgreSQL role defaults.
# No ALTER of superuser/replication/bypassrls attributes by the local stack owner.
ddl=(root/"docs/performance/rcp/f6-rpc-quota-admission.sql").read_text()
needle="create role starship_gateway_experiment nologin noinherit;"
assert ddl.count(needle)==1
sql(ddl.replace(needle,"create role starship_gateway_experiment login noinherit password '"+password+"' connection limit 4;"))
check("dedicated login created in disposable DDL",True)
parts=urllib.parse.urlsplit(db)
login=urllib.parse.urlunsplit((parts.scheme,"starship_gateway_experiment@"+parts.hostname+":"+str(parts.port),parts.path,"",""))
env={"PATH":os.environ["PATH"],"PGPASSWORD":password,"PGCONNECT_TIMEOUT":"2","GATEWAY_DB_URL":login,"GATEWAY_AUTH_URL":api,"GATEWAY_ANON_KEY":anon}
check("actual restricted login",sql("select current_user||':'||session_user;",login,env)=="starship_gateway_experiment:starship_gateway_experiment")
check("no privileged role membership or private table access",sql("""select not rolsuper and not rolcreaterole and not rolcreatedb and not rolbypassrls and not rolreplication and not rolinherit and rolconnlimit=4 and not pg_has_role(current_user,'postgres','MEMBER') and not pg_has_role(current_user,'anon','MEMBER') and not pg_has_role(current_user,'authenticated','MEMBER') and not pg_has_role(current_user,'service_role','MEMBER') and not has_table_privilege(current_user,'starship_private.books','SELECT') from pg_roles where rolname=current_user;""",login,env)=="t")
# Check effective application ACLs (including PUBLIC inheritance), not only one table.
check("no application relation or sequence privileges",sql("""select not exists (
 select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace
 where (n.nspname='starship_private' or (n.nspname='public' and left(c.relname,9)='starship_'))
 and case when c.relkind='S' then has_sequence_privilege(current_user,c.oid,'USAGE,SELECT,UPDATE')
 when c.relkind in ('r','p','v','m','f') then has_table_privilege(current_user,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') or has_any_column_privilege(current_user,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')
 else false end);""",login,env)=="t")
check("only three application functions executable",sql("""select coalesce(array_agg(p.proname::text order by p.proname::text),array[]::text[]) =
 array['rpc_admission_experiment','starship_aircraft_performance','starship_logbook_device']
 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
 where (n.nspname='starship_private' or (n.nspname='public' and left(p.proname,9)='starship_'))
 and has_function_privilege(current_user,p.oid,'EXECUTE');""",login,env)=="t")
server=subprocess.Popen(["python3",str(root/"docs/performance/rcp/f6-rpc-gateway.py")],env=env,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,text=True)
try:
    port=int(server.stdout.readline().strip())
    base="http://127.0.0.1:"+str(port)
    origin="https://starship-disposable.invalid"
    def request(endpoint,secret,action,token=None,**kw):
        headers={"Origin":origin}
        if token is not None: headers["Authorization"]="Bearer "+token
        return http(base+"/rpc/"+endpoint,{"p":dict(secret=secret,action=action,**kw)},headers)
    def f5(secret,action,token=None,**kw):return request("logbook",secret,action,token,**kw)
    def f6(secret,**kw):return request("performance",secret,"read",tail="NDEMO",**kw)
    def count(scope):
        return sql("select admitted from starship_private.rpc_quota_experiment where scope='"+scope+"';")
    def expire():
        sql("update starship_private.rpc_quota_experiment set started_at=clock_timestamp()-interval '61 seconds';update starship_private.rpc_book_quota_experiment set started_at=clock_timestamp()-interval '61 seconds';")
    def duplicate_delivery(endpoint, payload):
        # Two independent HTTP connections carry byte-identical requests.
        # Barrier synchronizes submission, not database execution order.
        raw=json.dumps({"p":payload},separators=(",",":")).encode()
        barrier=Barrier(2,timeout=5)
        def send():
            barrier.wait()
            return http(base+"/rpc/"+endpoint,headers={"Origin":origin},raw=raw)
        with ThreadPoolExecutor(max_workers=2) as pool:
            tasks=[pool.submit(send) for _ in range(2)]
            return [task.result(timeout=15) for task in tasks]
    a,b,c,r1,r2=[secrets.token_hex(32) for _ in range(5)]
    pre=http(base+"/rpc/logbook",headers={"Origin":origin},method="OPTIONS")
    check("real CORS preflight no-store and retry header exposure",pre[0]==204 and pre[2]["Access-Control-Allow-Origin"]==origin and pre[2]["Cache-Control"]=="no-store" and pre[2]["Access-Control-Expose-Headers"]=="Retry-After")
    check("unknown route and GET refused",http(base+"/rpc/unknown",{},{} )[0]==404 and http(base+"/rpc/logbook",method="GET")[0]==405)
    check("foreign origin refused",http(base+"/rpc/logbook",{"p":{"secret":a,"action":"status"}},{"Origin":"https://other.invalid"})[0]==403)
    check("raw body cap prior to parsing",http(base+"/rpc/logbook",raw=b"x"*65537)[0]==413 and count("unlinked-other")=="0")
    check("invalid JSON and envelope rejected",http(base+"/rpc/logbook",raw=b"{")[0]==400 and http(base+"/rpc/logbook",{"p":{}})[0]==400)
    check("forged token refused before admission",f5(a,"create","invalid.jwt.signature",legacy=True,recovery=r1)[0]==401 and count("unlinked-access")=="0")
    email=uuid.uuid4().hex+"@example.com"; pw=secrets.token_urlsafe(24)
    user=http(api+"/auth/v1/admin/users",dict(email=email,password=pw,email_confirm=True),{"apikey":admin,"Authorization":"Bearer "+admin})
    assert user[0] in (200,201)
    token=ok(http(api+"/auth/v1/token?grant_type=password",dict(email=email,password=pw),{"apikey":anon}))["access_token"]
    # Actual authenticated legacy REST write before importing into the private book.
    legacy_key=str(uuid.uuid4())
    legacy_payload=dict(key=legacy_key)
    legacy_change=dict(change_id=str(uuid.uuid4()),report_key=legacy_key,payload=legacy_payload)
    legacy_headers={"apikey":anon,"Authorization":"Bearer "+token,"Prefer":"return=representation"}
    inserted=http(api+"/rest/v1/starship_logbook_changes",legacy_change,legacy_headers)
    check("nonempty legacy history through real authenticated REST",inserted[0]==201 and len(inserted[1])==1 and inserted[1][0]["payload"]==legacy_payload)
    book=ok(f5(a,"create",token,legacy=True,recovery=r1))["book"]
    check("real Auth verified identity forwarded",sql("select count(*) from starship_private.books where legacy_owner='"+str(uuid.UUID(user[1]["id"]))+"';")=="1")
    check("anonymous device recovery and second book",ok(f5(b,"recover",recovery=r1))["book"]==book and ok(f5(c,"create",recovery=r2))["book"]!=book)
    migrated=ok(f5(b,"sync",cursor=0,changes=[],generation=0))
    check("legacy history imported and available to recovered peer",len(migrated["rows"])==1 and migrated["rows"][0]["payload"]==legacy_payload)
    fresh_change=dict(change_id=str(uuid.uuid4()),report_key=str(uuid.uuid4()))
    fresh_change["payload"]=dict(key=fresh_change["report_key"])
    first=ok(f5(a,"sync",cursor=0,changes=[fresh_change],generation=0))
    retry=ok(f5(a,"sync",cursor=0,changes=[fresh_change],generation=0))
    check("F5 sync exact retry does not duplicate history",len(first["rows"])==2 and retry["rows"]==first["rows"] and ok(f5(c,"sync",cursor=0,changes=[],generation=0))["rows"]==[])
    expire()
    repeated_change=dict(change_id=str(uuid.uuid4()),report_key=str(uuid.uuid4()))
    repeated_change["payload"]=dict(key=repeated_change["report_key"])
    deliveries=duplicate_delivery("logbook",dict(secret=a,action="sync",cursor=0,changes=[repeated_change],generation=0))
    replay_rows=[ok(delivery)["rows"] for delivery in deliveries]
    check("two concurrent identical F5 HTTP deliveries each admitted",count("aggregate-logbook")=="2")
    check("duplicate F5 HTTP deliveries persist one change and same response",
          replay_rows[0]==replay_rows[1] and len(replay_rows[0])==3 and
          sum(row["payload"]==repeated_change["payload"] for row in replay_rows[0])==1 and
          ok(f5(b,"sync",cursor=0,changes=[],generation=0))["rows"]==replay_rows[0])
    check("read contract via real HTTP",ok(f6(a))==ok(f6(b,regime="MNOP",calibrationProtocol=2)))
    time.sleep(3)
    for bearer in (anon,token,admin):
        for name,p in (("starship_logbook_device",dict(secret=a,action="status")),("starship_aircraft_performance",dict(secret=a,action="read",tail="NDEMO"))):
            assert http(api+"/rest/v1/rpc/"+name,{"p":p},{"apikey":admin if bearer==admin else anon,"Authorization":"Bearer "+bearer})[0] in (401,403,404)
    check("direct HTTP bypass denied for all three API roles",True)
    expire()
    rejected=f6(a,regime="RCP",calibrationProtocol=2)
    print("RCP rejection status="+str(rejected[0])+" expected_message="+str(rejected[1]=={"message":"RCP NOT QUALIFIED OR INVALID REGIME"})+" admitted="+count("aggregate-performance"),flush=True)
    check("RCP blocked and independent admission persisted",rejected[0]==400 and rejected[1]=={"message":"RCP NOT QUALIFIED OR INVALID REGIME"} and count("aggregate-performance")=="1")
    invalid=f6(a,offset="invalid")
    check("unexpected SQL error safely hidden and admission persisted",invalid[0]==503 and invalid[1]=={"message":"REQUEST FAILED"} and count("aggregate-performance")=="2")
    # Hold the same advisory lock used *inside* the real business RPC.
    # Admission uses independent quota locks, so the second transaction must time out.
    holder=subprocess.Popen(["psql","-X",db,"-Atq","-v","ON_ERROR_STOP=1","-f","-"],
                            stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,text=True)
    try:
        holder.stdin.write("begin; select pg_advisory_xact_lock(hashtextextended('"+str(uuid.UUID(book))+"'::text,0)); select 'LOCKED'; select pg_sleep(8); rollback;\n")
        holder.stdin.flush()
        # The first SELECT returns a blank line. Read until a fixed marker only.
        assert holder.stdout.readline().strip()==""
        assert holder.stdout.readline().strip()=="LOCKED"
        timed=f6(a)
        check("lock timeout inside actual business RPC preserves admission",timed[0]==503 and timed[1]=={"message":"REQUEST FAILED"} and count("aggregate-performance")=="3")
    finally:
        holder.stdin.close()
        holder.wait(timeout=12)
        holder.stdout.close()
    expire()
    for _ in range(8): ok(f6(a))
    limited=f6(a)
    check("HTTP 429 status retry-after and approved message",limited[0]==429 and limited[1]=={"message":"TRY AGAIN LATER"} and 1<=int(limited[2]["Retry-After"])<=60 and count("aggregate-performance")=="8")
    check("F5 independent of F6 saturation",ok(f5(a,"status"))["book"]==book)
    expire()
    # Dependency failure before execution: revoke admission EXECUTE only in disposable fixture.
    sql("revoke execute on function starship_private.rpc_admission_experiment(jsonb,text) from starship_gateway_experiment;")
    try:
        fail=f6(a)
        check("admission unavailable fails closed with 503",fail[0]==503 and count("aggregate-performance")=="8")
    finally:
        sql("grant execute on function starship_private.rpc_admission_experiment(jsonb,text) to starship_gateway_experiment;")
    # Four incomplete requests occupy the bounded workers; a fifth must not be queued indefinitely.
    connections=[]
    try:
        for _ in range(4):
            s=socket.create_connection(("127.0.0.1",port),timeout=2)
            s.sendall(b"POST /rpc/logbook HTTP/1.0\r\nContent-Length: 100\r\nContent-Type: application/json\r\n\r\n{")
            connections.append(s)
        time.sleep(.2)
        check("bounded active connections return 503",f5(a,"status")[0]==503)
    finally:
        for s in connections:s.close()
    time.sleep(.2)
    check("service resumes after incomplete connections",ok(f5(a,"status"))["book"]==book)
    # Drip body bytes faster than the per-read timeout, but beyond absolute ingress deadline.
    before=count("aggregate-logbook")
    started=time.monotonic()
    with socket.create_connection(("127.0.0.1",port),timeout=2) as slow:
        slow.sendall(b"POST /rpc/logbook HTTP/1.0\r\nContent-Type: application/json\r\nContent-Length: 100\r\n\r\n")
        for _ in range(8):
            try:
                slow.sendall(b"x")
            except OSError:
                break
            time.sleep(.45)
        try:
            slow.settimeout(.5)
            reply=slow.recv(1)
        except (ConnectionResetError,BrokenPipeError):
            reply=b""
        check("absolute ingress deadline interrupts slow drip without admission",reply==b"" and time.monotonic()-started<5 and count("aggregate-logbook")==before)
    check("server recovers after absolute ingress deadline",ok(f5(a,"status"))["book"]==book)
    expire()
    flight="123/KAAA/KBBB/NDEMO"
    point=dict(utc="23:30",fuel=2500,event=False)
    off=ok(request("performance",a,"phase-set",tail="NDEMO",flight=flight,stage="off",point=point))
    again=ok(request("performance",a,"phase-set",tail="NDEMO",flight=flight,stage="off",point=point))
    check("F6 exact write retry and peer read",off==again and ok(request("performance",b,"phase-read",tail="NDEMO",flight=flight))==ok(request("performance",a,"phase-read",tail="NDEMO",flight=flight)))
    expire()
    # Lose the HTTP response on purpose after sending one legitimate F6 mutation.
    toc=dict(utc="00:00",fuel=2200,event=False)
    body=json.dumps({"p":dict(secret=a,action="phase-set",tail="NDEMO",flight=flight,stage="toc",point=toc)}).encode()
    with socket.create_connection(("127.0.0.1",port),timeout=2) as disconnected:
        disconnected.sendall(("POST /rpc/performance HTTP/1.0\r\nContent-Type: application/json\r\nContent-Length: "+str(len(body))+"\r\n\r\n").encode()+body)
        disconnected.shutdown(socket.SHUT_WR)
        # Do not read any response.
    deadline=time.monotonic()+4
    while time.monotonic()<deadline:
        committed=sql("select count(*) from starship_private.performance_flights where book='"+str(uuid.UUID(book))+"' and flight='"+flight+"' and points ? 'toc';")
        if committed=="1": break
        time.sleep(.1)
    check("lost response mutation committed once with single admission",committed=="1" and count("aggregate-performance")=="1")
    readback=ok(request("performance",b,"phase-read",tail="NDEMO",flight=flight))
    retried=ok(request("performance",a,"phase-set",tail="NDEMO",flight=flight,stage="toc",point=toc))
    check("explicit idempotent retry after lost response",readback==retried and retried["points"]["toc"]==toc)
    expire()
    replay_flight="789/KAAA/KBBB/NDEMO"
    deliveries=duplicate_delivery("performance",dict(secret=a,action="phase-set",tail="NDEMO",flight=replay_flight,stage="off",point=point,performanceGeneration=0))
    results=[ok(delivery) for delivery in deliveries]
    check("two identical F6 HTTP deliveries each admitted",count("aggregate-performance")=="2")
    check("duplicate F6 point deliveries preserve a single flight and consistent read",
          results[0]==results[1] and results[0]["points"]["off"]==point and
          sql("select count(*) from starship_private.performance_flights where book='"+str(uuid.UUID(book))+"' and flight='"+replay_flight+"';")=="1" and
          ok(request("performance",b,"phase-read",tail="NDEMO",flight=replay_flight))==results[0])
    # Real wire fault: suppress only PostgreSQL CommandComplete(COMMIT) on the
    # selected connection. Gateway itself has no fault switch or extra privileges.
    fault_flight="456/KAAA/KBBB/NDEMO"
    mutation={"p":dict(secret=a,action="phase-set",tail="NDEMO",flight=fault_flight,stage="off",point=point)}
    observed=lambda: sql("select count(*) from starship_private.performance_flights where book='"+str(uuid.UUID(book))+"' and flight='"+fault_flight+"';")
    def commit_fault(ordinal):
        with CommitFaultProxy(login,ordinal) as relay:
            fault_env={**env,"GATEWAY_DB_URL":relay.url}
            fault_server=subprocess.Popen(["python3",str(root/"docs/performance/rcp/f6-rpc-gateway.py")],env=fault_env,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,text=True)
            try:
                fault_port=int(fault_server.stdout.readline().strip())
                result=http("http://127.0.0.1:"+str(fault_port)+"/rpc/performance",mutation)
                # One committed admission, no transparent replay; fault must actually fire.
                check("wire fault "+str(ordinal)+" returns 503 without automatic retry",result[0]==503 and result[1]=={"message":"REQUEST FAILED"} and relay.dropped==1 and relay.connections==ordinal and relay.commits==ordinal and count("aggregate-performance")=="1")
            finally:
                fault_server.terminate()
                fault_server.wait(timeout=5)
                fault_server.stdout.close()
    expire()
    commit_fault(1)
    check("unconfirmed admission commit prevents business execution",observed()=="0")
    expire()
    commit_fault(2)
    check("unconfirmed business commit persists exactly one write",observed()=="1")
    readback=ok(request("performance",b,"phase-read",tail="NDEMO",flight=fault_flight))
    check("explicit retry reconciles uncertain business commit",readback==ok(request("performance",a,"phase-set",tail="NDEMO",flight=fault_flight,stage="off",point=point)) and readback["points"]["off"]==point)
    expire()
    factor=ok(request("performance",c,"factor",tail="NDEMO",percent=2.3,revision=0))
    check("independent synthetic book factor",factor["factor"]==2.3 and ok(f6(a))["factor"]==0)
    expire()
    before_reset=ok(request("performance",b,"phase-read",tail="NDEMO",flight=flight))
    reset=ok(f5(a,"master-reset",generation=0))
    check("F5-only reset preserves F6 points",reset["performanceGeneration"]==0 and ok(request("performance",b,"phase-read",tail="NDEMO",flight=flight))==before_reset)
    full=ok(f5(a,"master-reset-all",generation=1))
    check("full synthetic reset and book isolation",full["performanceGeneration"]==1 and ok(f6(c))["factor"]==2.3)
    expire()
    # A stale retransmission of the already committed reset must not erase
    # a change created after that reset or increment generations again.
    after_reset=dict(change_id=str(uuid.uuid4()),report_key=str(uuid.uuid4()))
    after_reset["payload"]=dict(key=after_reset["report_key"])
    current=ok(f5(a,"sync",cursor=0,changes=[after_reset],generation=full["generation"]))
    stale_reset=f5(a,"master-reset-all",generation=1)
    check("replayed full reset rejected after independent admission",
          stale_reset[0]==400 and stale_reset[1]=={"message":"RESET CONFIRMATION STALE"} and count("aggregate-logbook")=="2")
    retained=ok(f5(b,"sync",cursor=0,changes=[],generation=full["generation"]))
    check("stale reset replay preserves new history and both generations",
          retained["rows"]==current["rows"] and len(retained["rows"])==1 and
          retained["rows"][0]["payload"]==after_reset["payload"] and
          retained["generation"]==full["generation"] and retained["performanceGeneration"]==full["performanceGeneration"])
    expire()
    stale=request("performance",b,"factor",tail="NDEMO",percent=1,revision=0,performanceGeneration=0,regime="MNOP",calibrationProtocol=2)
    check("stale generation does not write",stale[0]==200 and stale[1].get("performanceReset") is True)
    expire()
    ok(f5(a,"master-unlink"))
    check("revoked peer rejected and other book retained",f6(b)[0]==400 and ok(f6(c))["factor"]==2.3)
    # Real expiry, not a forged signature or a changed unsigned claim.
    # CI config deliberately uses a short local token lifetime.
    short=ok(http(api+"/auth/v1/token?grant_type=password",dict(email=email,password=pw),{"apikey":anon}))["access_token"]
    payload_part=short.split(".")[1]
    expires=json.loads(base64.urlsafe_b64decode(payload_part+"="*(-len(payload_part)%4)))["exp"]
    wait=expires-time.time()
    assert 0<wait<=90,"local short JWT expiry not configured"
    check("fresh short-lived JWT genuinely accepted",http(api+"/auth/v1/user",headers={"apikey":anon,"Authorization":"Bearer "+short},method="GET")[0]==200)
    time.sleep(max(0,expires-time.time()+3))
    before=count("unlinked-access")
    expired=f5(secrets.token_hex(32),"create",short,legacy=True,recovery=secrets.token_hex(32))
    check("genuinely expired signed JWT denied without admission",expired[0]==401 and count("unlinked-access")==before)
    check("no experimental migration registered",sql("select count(*) from supabase_migrations.schema_migrations;")=="11")
    # Gate B compares the actual JS client, using real HTTP on the two transports
    # sequentially. No concurrent direct bypass, no live credentials, no payload logs.
    def client_scenario(gateway=None):
        client_env={k:os.environ[k] for k in ("PATH","GITHUB_ACTIONS","GITHUB_REF","RUNNER_TEMP")}
        client_env.update(CLIENT_API=api,CLIENT_ANON=anon)
        if gateway: client_env["CLIENT_GATEWAY"]=gateway
        proc=subprocess.run(["node","--experimental-default-type=module",
             str(root/"docs/performance/rcp/f6-gate-b-client.mjs")],
             env=client_env,text=True,capture_output=True,timeout=90)
        if proc.returncode:
            # Child emits only the fixed failure location, not assertion data.
            print(proc.stderr[-500:],flush=True)
            raise AssertionError("Gate B client scenario failed")
        return json.loads(proc.stdout)
    expire()
    gateway_client=client_scenario(base)
    print("GATE B CLIENT PASS real gateway scenario",flush=True)
    # Restore original routes/grants ONLY in this disposable stack. Snapshot records before inverse.
    server.terminate()
    server.wait(timeout=5)
    snapshot_sql="""select jsonb_build_array(
      (select coalesce(jsonb_agg(to_jsonb(t) order by t.id),'[]') from starship_private.books t),
      (select coalesce(jsonb_agg(to_jsonb(t) order by to_jsonb(t)::text),'[]') from starship_private.devices t),
      (select coalesce(jsonb_agg(to_jsonb(t) order by to_jsonb(t)::text),'[]') from starship_private.performance_flights t),
      (select coalesce(jsonb_agg(to_jsonb(t) order by to_jsonb(t)::text),'[]') from starship_private.performance_factors t),
      (select coalesce(jsonb_agg(to_jsonb(t) order by to_jsonb(t)::text),'[]') from public.starship_logbook_changes t));"""
    before_rollback=sql(snapshot_sql)
    sql("""begin;
      drop function starship_private.rpc_admission_experiment(jsonb,text);
      drop table starship_private.rpc_book_quota_experiment;
      drop table starship_private.rpc_quota_experiment;
      revoke execute on function starship_private.starship_logbook_device(jsonb),starship_private.starship_aircraft_performance(jsonb) from starship_gateway_experiment;
      alter function starship_private.starship_logbook_device(jsonb) set schema public;
      alter function starship_private.starship_aircraft_performance(jsonb) set schema public;
      revoke usage on schema starship_private from starship_gateway_experiment;
      drop role starship_gateway_experiment;
      """+grant_restore+""" notify pgrst,'reload schema'; commit;""")
    check("disposable inverse restores exact application catalog fingerprint",sql(fingerprint_sql)==baseline_catalog)
    check("disposable inverse preserves synthetic records",sql(snapshot_sql)==before_rollback)
    time.sleep(3)
    old=http(api+"/rest/v1/rpc/starship_aircraft_performance",{"p":dict(secret=c,action="read",tail="NDEMO")},{"apikey":anon,"Authorization":"Bearer "+anon})
    check("disposable inverse restores original RPC behavior",old[0]==200 and old[1]["factor"]==2.3)
    check("rollback leaves migration history unchanged",sql("select count(*) from supabase_migrations.schema_migrations;")=="11")
    direct_client=client_scenario()
    print("GATE B CLIENT PASS real direct scenario",flush=True)
    assert gateway_client==direct_client,"Gate B semantic results differ"
    print("GATE B CLIENT PASS equivalent normalized F5/F6 outcomes",flush=True)
    print("GATEWAY INITIAL INTEGRATION COMPLETE",flush=True)
finally:
    server.terminate()
    server.wait(timeout=5)
