-- Guard against replacing an unexpected live reset definition.
-- Baseline catalog hashes read-only on 2026-12-15; no personal data.
do $$
begin
  if (select md5(prosrc) from pg_proc where oid=to_regprocedure('public.starship_logbook_device(jsonb)')) is distinct from 'a18bc3dd1fd8007bc4e92ab2b2bb188d' then
    raise exception 'F6 MIGRATION BASELINE RESET DRIFT';
  end if;
  if (select md5(prosrc) from pg_proc where oid=to_regprocedure('public.starship_aircraft_performance(jsonb)')) is distinct from '731936dae9a1b7ebb551b556809be562' or
     (select md5(prosrc) from pg_proc where oid=to_regprocedure('public.starship_aircraft_maintenance(jsonb)')) is distinct from '8063733a735f953156d13e0d54db6d82' then
    raise exception 'F6 MIGRATION BASELINE PERFORMANCE OR AMM DRIFT';
  end if;
  if to_regclass('starship_private.f6_waypoint_archives') is not null or
     to_regclass('starship_private.f6_waypoint_mutations') is not null or
     to_regprocedure('public.starship_f6_waypoints_v1(jsonb)') is not null then
    raise exception 'F6 MIGRATION TARGET ALREADY EXISTS';
  end if;
end $$;
-- REVIEW CANDIDATE ONLY. Not an installed migration. Run in disposable DB.
-- Source reset body verified identical to live prosrc on 2026-12-15.
-- Device capability authentication deliberately follows the existing private-book
-- RPC, NOT a caller-supplied book or auth.uid() ownership approximation.
create table starship_private.f6_waypoint_archives (
  book uuid not null references starship_private.books(id) on delete cascade,
  tail text not null, flight text not null, generation bigint not null,
  revision bigint not null check(revision>0), archive jsonb not null,
  updated_at timestamptz not null default now(),
  primary key(book,tail,flight)
);
create table starship_private.f6_waypoint_mutations (
  book uuid not null, tail text not null, flight text not null,
  revision bigint not null, operation_id uuid not null, request_hash bytea not null,
  event jsonb not null, before_value jsonb, after_value jsonb,
  generation bigint not null, received_at timestamptz not null default now(),
  primary key(book,tail,flight,revision), unique(book,operation_id),
  foreign key(book,tail,flight) references starship_private.f6_waypoint_archives(book,tail,flight) on delete cascade
);
alter table starship_private.f6_waypoint_archives enable row level security;
alter table starship_private.f6_waypoint_mutations enable row level security;
revoke all on starship_private.f6_waypoint_archives,starship_private.f6_waypoint_mutations from public,anon,authenticated;

create function starship_private.f6_keys(v jsonb, allowed text[]) returns boolean
language sql immutable set search_path='' as $$
  select case when jsonb_typeof(v)='object' then not exists(
    select 1 from jsonb_object_keys(v) k where not(k=any(allowed))
  ) else false end
$$;
revoke all on function starship_private.f6_keys(jsonb,text[]) from public,anon,authenticated;
create function starship_private.f6_fuel(v jsonb) returns boolean
language sql immutable set search_path='' as $$
  select case when jsonb_typeof(v)='number' then (v#>>'{}')::numeric between 0 and 99999
    when v='null'::jsonb then true else false end
$$;
revoke all on function starship_private.f6_fuel(jsonb) from public,anon,authenticated;

-- Bounded structural validation, not independent verification of flight physics.
-- Model-specific reconstruction is verified by the compatible client; none of
-- these observations may automatically qualify for calibration.
create function starship_private.f6_validate_archive(a jsonb,flight_id text,tail_id text) returns void
language plpgsql set search_path='' as $$
declare
  k text; r jsonb; raw jsonb; row_value jsonb; pt jsonb; o jsonb; x jsonb; e jsonb;
  anchor jsonb; cfg jsonb; j integer; seq integer; n integer; prev numeric; f numeric;
  maps jsonb:='{"MAIN":{},"ALTERNATE":{}}'; actual_map jsonb; expected jsonb;
  activated boolean:=false; locked boolean:=false; alt_measured boolean:=false;
  input jsonb:=a->'input';
begin
  if octet_length(a::text)>1048576 or not starship_private.f6_keys(a,array['schema','model','flightId','regime','antiIce','locked','input','options','routes','events'])
    or a->>'schema' is distinct from 'F6_WAYPOINT_ARCHIVE_V1'
    or a->>'model' is distinct from 'F6_WAYPOINT_MODEL_20261215_V1'
    or a->>'flightId' is distinct from flight_id or a->'locked' is distinct from 'true'::jsonb
    or coalesce(a->>'regime','') not in ('MNOP','RCP') or coalesce(a->>'antiIce','') not in ('on','off')
    or not starship_private.f6_keys(input,array['generatedAt','origin','destination','registration','zeroFuelWeightLb','f6Routes','f6Navlog'])
    or input->>'registration' is distinct from tail_id
    or concat_ws('/',input->>'generatedAt',input->>'origin',input->>'destination',input->>'registration') is distinct from flight_id
    or input->>'origin'=input->>'destination'
    or jsonb_typeof(input->'generatedAt') is distinct from 'number'
    or not starship_private.f6_fuel(input->'zeroFuelWeightLb') or input->'zeroFuelWeightLb'='null'::jsonb
    or not starship_private.f6_keys(a->'routes',array['MAIN','ALTERNATE'])
    or not starship_private.f6_keys(a->'options',array['MAIN','ALTERNATE'])
    or jsonb_typeof(a->'events') is distinct from 'array' then raise exception 'INVALID WAYPOINT ARCHIVE'; end if;
  if jsonb_array_length(a->'events') not between 1 and 4096 then raise exception 'WAYPOINT JOURNAL LIMIT'; end if;
  if input ? 'f6Routes' then
    if not starship_private.f6_keys(input->'f6Routes',array['schema','main','alternate'])
      or input#>>'{f6Routes,schema}' is distinct from 'F6_ROUTES_V1' or input ? 'f6Navlog' then raise exception 'INVALID OFP INPUT';end if;
  end if;
  foreach k in array array['MAIN','ALTERNATE'] loop
    r:=a->'routes'->k;
    raw:=case when input ? 'f6Routes' then input->'f6Routes'->lower(k) when k='MAIN' then input->'f6Navlog' else null end;
    if raw is not null and raw<>'null'::jsonb then
      if not starship_private.f6_keys(raw,array['schema','status','reason','routeKind','origin','destination','destinationElevationFt','points','declaredTakeoff']) then raise exception 'INVALID OFP ROUTE';end if;
      if raw ? 'declaredTakeoff' and not starship_private.f6_keys(raw->'declaredTakeoff',array['source','fuel','unit','origin','confirmedTakeoffPoint','originElevationFt','takeoffWeightLb']) then raise exception 'INVALID TAKEOFF BASIS';end if;
      if raw ? 'points' then
        if jsonb_typeof(raw->'points') is distinct from 'array' or jsonb_array_length(raw->'points')>1000 then raise exception 'INVALID OFP POINTS';end if;
        for pt in select value from jsonb_array_elements(raw->'points') loop
          if not starship_private.f6_keys(pt,array['sequence','ident','type','stage','altitudeFt','distanceNm','isaDeviationC','oatC','trackTrue','windFrom','windKt','timeLegSeconds']) then raise exception 'INVALID OFP POINT';end if;
          if exists(select 1 from jsonb_each(pt) v where jsonb_typeof(v.value) not in ('number','string','null')) then raise exception 'INVALID OFP POINT';end if;
        end loop;
      end if;
    end if;
    o:=a->'options'->k;
    if o is not null then
      -- Runtime activation is journaled separately; planning-only connector
      -- options are not emitted by the current UI and are not writable here.
      if not starship_private.f6_keys(o,array['initialFuelLb','climbSequences','descentSequences','levelOffSequences']) then raise exception 'INVALID PLAN OPTIONS';end if;
      if o?'initialFuelLb' and not starship_private.f6_fuel(o->'initialFuelLb') then raise exception 'INVALID PLAN FOB';end if;
      foreach cfg in array array[o->'climbSequences',o->'descentSequences',o->'levelOffSequences'] loop
        if cfg is not null then
          if jsonb_typeof(cfg) is distinct from 'array' or jsonb_array_length(cfg)>1000 then raise exception 'INVALID PROFILE LIST';end if;
          if exists(select 1 from jsonb_array_elements(cfg) v where jsonb_typeof(v.value)<>'number' or v.value#>>'{}' !~ '^[0-9]{1,3}$') then raise exception 'INVALID PROFILE LIST';end if;
        end if;
      end loop;
    end if;
    if not starship_private.f6_keys(r,array['status','reason','rows','origin','destination','anchor','modelVersion','actuals','diversion','diversionAnchor'])
      or jsonb_typeof(r->'rows') is distinct from 'array' then raise exception 'INVALID ARCHIVE ROUTE';end if;
    n:=jsonb_array_length(r->'rows');
    if r->>'status'='UNAVAILABLE' then
      if n<>0 or not starship_private.f6_keys(r,array['status','reason','rows']) or jsonb_typeof(r->'reason') is distinct from 'string' then raise exception 'INVALID UNAVAILABLE ROUTE';end if;
      continue;
    end if;
    if r->>'status' is distinct from 'AVAILABLE' or n not between 1 and 1000
      or raw->>'status' is distinct from 'AVAILABLE' or jsonb_typeof(raw->'points') is distinct from 'array'
      or jsonb_array_length(raw->'points')<>n
      or r->>'origin' is distinct from (case when k='MAIN' then input->>'origin' else input->>'destination' end)
      or r->>'destination' is distinct from (case when k='MAIN' then input->>'destination' else raw->>'destination' end)
      or coalesce(r->>'modelVersion','') not in ('f6-leg-v1','f6-hybrid-v1','f6-diversion-v1')
      or jsonb_typeof(r->'actuals') is distinct from 'array' then raise exception 'INVALID AVAILABLE ROUTE';end if;
    prev:=null;
    for j in 0..n-1 loop
      row_value:=r->'rows'->j;pt:=raw->'points'->j;
      if not starship_private.f6_keys(row_value,array['sequence','ident','efobLb','plannedBurnLb','reason','plannedBasis','experimentalPlanLeg','experimentalEfob'])
        or row_value->'sequence' is distinct from to_jsonb(j) or pt->'sequence' is distinct from to_jsonb(j)
        or row_value->>'ident' is distinct from pt->>'ident' or coalesce(row_value->>'ident','')='' or length(row_value->>'ident')>64
        or not starship_private.f6_fuel(row_value->'efobLb') or not starship_private.f6_fuel(row_value->'plannedBurnLb')
        or coalesce(jsonb_typeof(row_value->'reason'),'') not in ('null','string')
        or coalesce(jsonb_typeof(row_value->'plannedBasis'),'') not in ('null','string')
        or jsonb_typeof(row_value->'experimentalPlanLeg') is distinct from 'boolean'
        or jsonb_typeof(row_value->'experimentalEfob') is distinct from 'boolean' then raise exception 'INVALID FROZEN ROW';end if;
      f:=(row_value->>'efobLb')::numeric;
      if f is not null then if prev is not null and f>prev then raise exception 'INVALID EFOB ORDER';end if;prev:=f;end if;
    end loop;
    foreach anchor in array array[r->'anchor',r->'diversionAnchor'] loop
      if anchor is null or anchor='null'::jsonb then continue;end if;
      if not starship_private.f6_keys(anchor,array['status','reason','source','experimental','routeId','sequence','fixIdent','initialFuelLb','declaredFuel','declaredUnit','initialBurnLb','takeoffFuelLb','modelBasis','timeSource','timeSeconds','connector']) then raise exception 'INVALID ANCHOR';end if;
      if exists(select 1 from jsonb_each(anchor) v where v.key<>'connector' and jsonb_typeof(v.value) not in ('number','string','boolean','null')) then raise exception 'INVALID ANCHOR';end if;
      if anchor?'connector' then
        if not starship_private.f6_keys(anchor->'connector',array['status','reason','basis','experimental','startFuelLb','burnLb','firstFixFuelLb','timeSeconds','distanceNm','altitudeDeltaFt','meanGroundSpeedKt','proxyFlowLbH','uncertainty'])
          or exists(select 1 from jsonb_each(anchor->'connector') v where jsonb_typeof(v.value) not in ('number','string','boolean','null')) then raise exception 'INVALID CONNECTOR';end if;
      end if;
    end loop;
    if not starship_private.f6_keys(r->'anchor',array['status','reason','source','experimental','routeId','sequence','fixIdent','initialFuelLb','declaredFuel','declaredUnit','initialBurnLb','takeoffFuelLb','modelBasis','timeSource','timeSeconds','connector']) then raise exception 'MISSING ANCHOR';end if;
  end loop;
  for e in select value from jsonb_array_elements(a->'events') loop
    if e->>'type'='ACTIVATE_DIVERSION' then
      cfg:=e->'confirmation';
      if activated or alt_measured or a#>>'{routes,ALTERNATE,status}' is distinct from 'AVAILABLE' or a#>>'{routes,MAIN,status}' is distinct from 'AVAILABLE'
        or not starship_private.f6_keys(e,array['type','confirmation'])
        or not starship_private.f6_keys(cfg,array['confirmed','profile','distanceNm','timeSeconds'])
        or cfg->'confirmed' is distinct from 'true'::jsonb or cfg->>'profile' is distinct from 'AIRBORNE_CLEAN_SHALLOW'
        or jsonb_typeof(cfg->'distanceNm') is distinct from 'number' or jsonb_typeof(cfg->'timeSeconds') is distinct from 'number'
        or (cfg->>'distanceNm')::numeric<=0 or (cfg->>'timeSeconds')::numeric not between 30 and 300
        or cfg is distinct from a#>'{routes,ALTERNATE,diversion}' then raise exception 'INVALID DIVERSION EVENT';end if;
      activated:=true;locked:=true;continue;
    end if;
    k:=e->>'kind';
    if not starship_private.f6_keys(e,array['type','kind','sequence','fuelLb'])
      or coalesce(e->>'type','') not in ('SET','CLEAR') or coalesce(k,'') not in ('MAIN','ALTERNATE')
      or jsonb_typeof(e->'sequence') is distinct from 'number' or coalesce(e->>'sequence','') !~ '^[0-9]{1,3}$'
      or not starship_private.f6_fuel(e->'fuelLb') or (e->>'type'='CLEAR') is distinct from (e->'fuelLb'='null'::jsonb)
      or a->'routes'->k->>'status' is distinct from 'AVAILABLE' then raise exception 'INVALID AFOB EVENT';end if;
    seq:=(e->>'sequence')::integer;
    if seq>=jsonb_array_length(a->'routes'->k->'rows') then raise exception 'INVALID FIX';end if;
    actual_map:=maps->k;
    if e->>'type'='CLEAR' then
      if not(actual_map ? seq::text) then raise exception 'EMPTY CLEAR';end if;
      actual_map:=actual_map-seq::text;
    else
      if actual_map->seq::text=e->'fuelLb' then raise exception 'UNCHANGED AFOB';end if;
      actual_map:=jsonb_set(actual_map,array[seq::text],e->'fuelLb',true);locked:=true;
      if k='ALTERNATE' then alt_measured:=true;end if;
    end if;
    prev:=null;
    for x in select value from jsonb_each(actual_map) order by key::integer loop
      f:=(x#>>'{}')::numeric;
      if prev is not null and f>prev then raise exception 'CHECK FOB POINT ORDER';end if;prev:=f;
    end loop;
    maps:=jsonb_set(maps,array[k],actual_map,false);
  end loop;
  if not locked then raise exception 'WAYPOINT BASIS NOT LOCKED';end if;
  foreach k in array array['MAIN','ALTERNATE'] loop
    r:=a->'routes'->k;
    if r->>'status'='AVAILABLE' then
      select coalesce(jsonb_agg(jsonb_build_array(key::integer,value) order by key::integer),'[]'::jsonb) into expected from jsonb_each(maps->k);
      if r->'actuals' is distinct from expected then raise exception 'AFOB JOURNAL MISMATCH';end if;
      if k='MAIN' or not activated then
        if r->'diversion' is distinct from 'null'::jsonb or r->'diversionAnchor' is distinct from 'null'::jsonb then raise exception 'UNCONFIRMED DIVERSION';end if;
      elsif r#>>'{diversionAnchor,status}' is distinct from 'AVAILABLE' then raise exception 'INVALID DIVERSION ANCHOR';end if;
    end if;
  end loop;
end;
$$;
revoke all on function starship_private.f6_validate_archive(jsonb,text,text) from public,anon,authenticated;

create function public.starship_f6_waypoints_v1(p jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  b uuid; g bigint; t text:=p->>'tail'; f text:=p->>'flight'; act text:=p->>'action';
  old starship_private.f6_waypoint_archives%rowtype;
  retry starship_private.f6_waypoint_mutations%rowtype;
  a jsonb:=p->'archive'; e jsonb; k text; seq integer; before_value jsonb; after_value jsonb;
  rev bigint; expected_rev bigint; op uuid; h bytea;
begin
  if not starship_private.f6_keys(p,array['action','secret','tail','flight','performanceGeneration','recordingF6','expectedRevision','operationId','archive'])
    or coalesce(p->>'secret','') !~ '^[a-f0-9]{64}$' or coalesce(t,'') !~ '^[A-Z0-9][A-Z0-9-]{0,15}$'
    or coalesce(f,'') !~ '^[0-9]{1,16}/[A-Z]{4}/[A-Z]{4}/[A-Z0-9][A-Z0-9-]{0,15}$'
    or split_part(f,'/',4) is distinct from t or coalesce(act,'') not in ('read','write') then raise exception 'INVALID WAYPOINT REQUEST';end if;
  select d.book into b from starship_private.devices d where d.secret=sha256(convert_to(p->>'secret','UTF8')) and d.revoked_at is null;
  if b is null then raise exception 'DEVICE NOT LINKED';end if;
  perform pg_advisory_xact_lock(hashtextextended(b::text,0));
  if not exists(select 1 from starship_private.devices d where d.book=b and d.secret=sha256(convert_to(p->>'secret','UTF8')) and d.revoked_at is null) then raise exception 'DEVICE REVOKED';end if;
  select books.performance_generation into g from starship_private.books where id=b;
  select * into old from starship_private.f6_waypoint_archives s where s.book=b and s.tail=t and s.flight=f;
  rev:=coalesce(old.revision,0);
  if act='read' then return jsonb_build_object('performanceGeneration',g,'revision',rev,'archive',old.archive);end if;
  if jsonb_typeof(p->'performanceGeneration') is distinct from 'number' or p->>'performanceGeneration' is distinct from g::text then
    return jsonb_build_object('performanceReset',true,'performanceGeneration',g);
  end if;
  if p->'recordingF6' is distinct from 'true'::jsonb then raise exception 'F6 RECORDING OFF';end if;
  if jsonb_typeof(p->'expectedRevision') is distinct from 'number' or coalesce(p->>'expectedRevision','') !~ '^[0-9]{1,9}$'
    or coalesce(p->>'operationId','') !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
    or jsonb_typeof(a) is distinct from 'object' or octet_length(a::text)>1048576 then raise exception 'INVALID WAYPOINT MUTATION';end if;
  expected_rev:=(p->>'expectedRevision')::bigint;op:=(p->>'operationId')::uuid;
  h:=sha256(convert_to((p-'secret')::text,'UTF8'));
  select * into retry from starship_private.f6_waypoint_mutations m where m.book=b and m.operation_id=op;
  if found then
    if retry.request_hash is distinct from h or retry.tail is distinct from t or retry.flight is distinct from f then raise exception 'OPERATION ID ALREADY USED';end if;
    return jsonb_build_object('performanceGeneration',g,'revision',rev,'archive',old.archive,'idempotent',true);
  end if;
  if expected_rev<>rev then raise exception 'WAYPOINT REVISION CONFLICT';end if;
  perform starship_private.f6_validate_archive(a,f,t);
  if jsonb_array_length(a->'events')<>rev+1 then raise exception 'EXPECTED ONE NEW EVENT';end if;
  e:=a->'events'->(rev::integer);
  if rev>0 then
    if (a-'events'-'routes') is distinct from (old.archive-'events'-'routes')
      or ((a#>'{routes,MAIN}')-'actuals') is distinct from ((old.archive#>'{routes,MAIN}')-'actuals')
      or ((a#>'{routes,ALTERNATE}')-'actuals'-'diversion'-'diversionAnchor') is distinct from ((old.archive#>'{routes,ALTERNATE}')-'actuals'-'diversion'-'diversionAnchor')
      or ((a->'events')-(rev::integer)) is distinct from old.archive->'events'
      then raise exception 'FROZEN WAYPOINT BASIS CHANGED';end if;
    if e->>'type'<>'ACTIVATE_DIVERSION' and (
      a#>'{routes,ALTERNATE,diversion}' is distinct from old.archive#>'{routes,ALTERNATE,diversion}'
      or a#>'{routes,ALTERNATE,diversionAnchor}' is distinct from old.archive#>'{routes,ALTERNATE,diversionAnchor}')
      then raise exception 'DIVERSION CHANGED';end if;
  end if;
  if e->>'type'='ACTIVATE_DIVERSION' then after_value:=e->'confirmation';
  else
    k:=e->>'kind';seq:=(e->>'sequence')::integer;
    select v.value->1 into before_value from jsonb_array_elements(coalesce(old.archive->'routes'->k->'actuals','[]'::jsonb)) v where v.value->0=to_jsonb(seq);
    after_value:=e->'fuelLb';
  end if;
  insert into starship_private.f6_waypoint_archives(book,tail,flight,generation,revision,archive)
    values(b,t,f,g,rev+1,a) on conflict(book,tail,flight) do update set revision=excluded.revision,archive=excluded.archive,updated_at=now();
  insert into starship_private.f6_waypoint_mutations(book,tail,flight,revision,operation_id,request_hash,event,before_value,after_value,generation)
    values(b,t,f,rev+1,op,h,e,before_value,after_value,g);
  return jsonb_build_object('performanceGeneration',g,'revision',rev+1,'archive',a,'saved',true);
end;
$$;
revoke all on function public.starship_f6_waypoints_v1(jsonb) from public,anon,authenticated;
grant execute on function public.starship_f6_waypoints_v1(jsonb) to anon,authenticated;

-- Narrow reset extension; no change to the F5-only or unlink branches.
create or replace function public.starship_logbook_device(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  operation text := p->>'action';
  secret text := p->>'secret';
  fingerprint bytea;
  v_recovery bytea;
  device starship_private.devices%rowtype;
  pairing starship_private.pairings%rowtype;
  target_book uuid;
  legacy uuid := auth.uid();
  v_code text;
  v_challenge text;
  result jsonb;
  log_generation bigint;
  perf_generation bigint;
begin
  if secret is null or secret !~ '^[a-f0-9]{64}$' then raise exception 'INVALID DEVICE KEY'; end if;
  fingerprint := sha256(convert_to(secret,'UTF8'));
  if operation in ('create','recover') then
    if coalesce(p->>'recovery','') !~ '^[a-f0-9]{64}$' then raise exception 'INVALID RECOVERY KEY'; end if;
    v_recovery := sha256(convert_to(p->>'recovery','UTF8'));
  end if;

  select d.* into device from starship_private.devices d where d.secret = fingerprint;
  if device.revoked_at is not null then raise exception 'DEVICE REVOKED'; end if;
  if device.id is null then
    if operation = 'create' then
      if p->>'legacy' = 'true' and legacy is null then raise exception 'SIGN IN TO IMPORT LEGACY HISTORY'; end if;
      if p->>'legacy' is distinct from 'true' then legacy := null; end if;
      insert into starship_private.books (recovery,legacy_owner) values (v_recovery,legacy)
        on conflict (legacy_owner) do nothing returning id into target_book;
      if target_book is null then raise exception 'LEGACY HISTORY ALREADY LINKED'; end if;
      insert into starship_private.devices (book,secret) values (target_book,fingerprint) returning * into device;
      if legacy is not null then
        insert into starship_private.changes(book,change_id,report_key,payload)
          select target_book,c.change_id,c.report_key,c.payload from public.starship_logbook_changes c
          where c.owner_id=legacy order by c.sequence;
      end if;
    elsif operation = 'recover' then
      select b.id into target_book from starship_private.books b where b.recovery = v_recovery;
      if target_book is null then raise exception 'INVALID RECOVERY KEY'; end if;
      perform pg_advisory_xact_lock(hashtextextended(target_book::text,0));
      if p->>'legacy' = 'true' and (legacy is null or not exists (
        select 1 from starship_private.books b where b.id=target_book and b.legacy_owner=legacy
      )) then raise exception 'LEGACY ACCOUNT MISMATCH'; end if;
      insert into starship_private.devices (book,secret) values (target_book,fingerprint) returning * into device;
    elsif operation = 'claim' then
      if coalesce(p->>'code','') !~ '^[0-9]{8}$' then raise exception 'INVALID PAIRING CODE'; end if;
      select s.* into pairing from starship_private.pairings s
        where s.code=p->>'code' and s.expires_at>now() for update;
      if pairing.code is null then raise exception 'INVALID OR EXPIRED PAIRING CODE'; end if;
      if pairing.candidate is not null and pairing.candidate <> fingerprint then
        raise exception 'CODE ALREADY REQUESTED';
      end if;
      if p->>'legacy' = 'true' and legacy is null then raise exception 'SIGN IN TO LINK LEGACY DEVICE'; end if;
      v_challenge := coalesce(pairing.challenge, upper(substr(replace(gen_random_uuid()::text,'-',''),1,8)));
      update starship_private.pairings s set candidate=fingerprint, challenge=v_challenge,
          candidate_legacy=case when p->>'legacy' = 'true' then legacy end
        where s.code=pairing.code;
      return jsonb_build_object('challenge',v_challenge,'expires',pairing.expires_at);
    else
      raise exception 'DEVICE NOT LINKED';
    end if;
  end if;

  -- Serialize mutations and reads per book so a cursor cannot pass a concurrent write.
  perform pg_advisory_xact_lock(hashtextextended(device.book::text,0));
  if exists (select 1 from starship_private.devices d where d.id=device.id and d.revoked_at is not null) then
    raise exception 'DEVICE REVOKED';
  end if;
  select b.log_generation,b.performance_generation into log_generation,perf_generation from starship_private.books b where b.id=device.book;
  if operation in ('master-reset','master-reset-all') then
    -- Explicit generation fencing makes an old confirmation or replay harmless.
    if (operation='master-reset-all' or p ? 'generation') and p->>'generation' is distinct from log_generation::text then
      raise exception 'RESET CONFIRMATION STALE';
    end if;
    if operation='master-reset-all' then
      update starship_private.books b set performance_generation=b.performance_generation+1
        where b.id=device.book returning b.performance_generation into perf_generation;
      delete from starship_private.f6_waypoint_archives a where a.book=device.book;
      delete from starship_private.performance_samples s where s.book=device.book;
      delete from starship_private.performance_flights f where f.book=device.book;
      delete from starship_private.performance_factors f where f.book=device.book;
      delete from starship_private.performance_factor_resets r where r.book=device.book;
    end if;
    update starship_private.books b set log_generation=b.log_generation+1 where b.id=device.book
      returning b.log_generation into log_generation;
    delete from starship_private.changes c where c.book=device.book;
    delete from public.starship_logbook_changes c using starship_private.books b
      where b.id=device.book and c.owner_id=b.legacy_owner;
    return jsonb_build_object('book',device.book,'generation',log_generation,'performanceGeneration',perf_generation,'reset',true);
  elsif operation = 'master-unlink' then
    delete from starship_private.pairings s using starship_private.devices d
      where d.book=device.book and d.id=s.source;
    update starship_private.devices d set revoked_at=now() where d.book=device.book and d.revoked_at is null;
    return jsonb_build_object('book',device.book,'unlinked',true);
  elsif operation = 'generate' then
    delete from starship_private.pairings s where s.source=device.id or s.expires_at<=now();
    loop
      v_code := lpad(((('x'||substr(replace(gen_random_uuid()::text,'-',''),1,12))::bit(48)::bigint) % 100000000)::text,8,'0');
      insert into starship_private.pairings (code,source,expires_at) values (v_code,device.id,now()+interval '5 minutes')
        on conflict do nothing;
      exit when found;
    end loop;
  elsif operation in ('approve','deny') then
    select s.* into pairing from starship_private.pairings s where s.source=device.id and s.expires_at>now() for update;
    if pairing.candidate is null or pairing.challenge is distinct from p->>'challenge' then
      raise exception 'PAIRING REQUEST EXPIRED';
    end if;
    if operation='approve' then
      if pairing.candidate_legacy is not null and not exists (
        select 1 from starship_private.books b where b.id=device.book and b.legacy_owner=pairing.candidate_legacy
      ) then raise exception 'LEGACY ACCOUNT MISMATCH'; end if;
      insert into starship_private.devices(book,secret) values (device.book,pairing.candidate);
    end if;
    delete from starship_private.pairings s where s.source=device.id;
  elsif operation = 'revoke' then
    update starship_private.devices d set revoked_at=now() where d.book=device.book and d.id<>device.id
      and d.id::text=p->>'device' and d.revoked_at is null;
    delete from starship_private.pairings s using starship_private.devices d where d.id=s.source and d.revoked_at is not null;
  elsif operation = 'sync' then
    if p->>'generation' is null and log_generation<>0 then raise exception 'LOGBOOK RESET RELOAD EFB'; end if;
    if coalesce(p->>'generation','0') is distinct from log_generation::text then
      return jsonb_build_object('book',device.book,'generation',log_generation,'performanceGeneration',perf_generation,'reset',true,'rows','[]'::jsonb);
    end if;
    if jsonb_typeof(p->'changes') is distinct from 'array' or jsonb_array_length(p->'changes')>25 then
      raise exception 'INVALID SYNC BATCH';
    end if;
    insert into starship_private.changes(book,change_id,report_key,payload)
      select device.book,c.change_id,c.report_key,c.payload
      from jsonb_to_recordset(p->'changes') as c(change_id uuid,report_key uuid,payload jsonb)
      on conflict do nothing;
    select coalesce(jsonb_agg(to_jsonb(rows) order by rows.sequence),'[]'::jsonb) into result
      from (select c.sequence,c.payload from starship_private.changes c
        where c.book=device.book and c.sequence>coalesce((p->>'cursor')::bigint,0) order by c.sequence limit 100) rows;
    return jsonb_build_object('book',device.book,'generation',log_generation,'performanceGeneration',perf_generation,'rows',result);
  elsif operation not in ('create','recover','claim','status') then
    raise exception 'INVALID ACTION';
  end if;

  select s.* into pairing from starship_private.pairings s where s.source=device.id and s.expires_at>now();
  return jsonb_build_object('book',device.book,'generation',log_generation,'performanceGeneration',perf_generation,'code',pairing.code,'challenge',pairing.challenge,
    'expires',pairing.expires_at,'devices',(select coalesce(jsonb_agg(jsonb_build_object(
      'id',d.id,'created',d.created_at,'current',d.id=device.id) order by d.created_at),'[]'::jsonb)
      from starship_private.devices d where d.book=device.book and d.revoked_at is null));
end;
$$;
