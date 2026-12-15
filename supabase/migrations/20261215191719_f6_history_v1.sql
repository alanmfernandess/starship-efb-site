-- F6 historical confirmations V1: REVIEW DRAFT, disposable database only.
-- Requires the validated waypoint V1 candidate. No factor writes or derived statistics.
-- Existing private-book capability protocol; no direct client table grants.
create table starship_private.f6_historical_confirmations (
  book uuid not null, tail text not null, flight text not null, generation bigint not null,
  revision bigint not null check(revision between 1 and 16384),
  source_revision bigint not null check(source_revision>0),
  route text not null check(route in ('MAIN','ALTERNATE')),
  from_seq integer not null check(from_seq>=0), to_seq integer not null check(to_seq>from_seq),
  from_revision bigint not null check(from_revision>0),
  to_revision bigint not null check(to_revision>0),
  operation_id uuid not null, request_hash bytea not null,
  confirmation jsonb, received_at timestamptz not null default now(),
  primary key(book,tail,flight,revision), unique(book,operation_id),
  foreign key(book,tail,flight) references starship_private.f6_waypoint_archives(book,tail,flight) on delete cascade,
  check(from_revision<=source_revision and to_revision<=source_revision)
);
alter table starship_private.f6_historical_confirmations enable row level security;
revoke all on starship_private.f6_historical_confirmations from public,anon,authenticated;
create index f6_historical_interval_idx on starship_private.f6_historical_confirmations
  (book,tail,flight,route,from_seq,to_seq,from_revision,to_revision,revision desc);

-- Current partition only, computed from authoritative archive, never client claims.
create function starship_private.f6_historical_pairs(a jsonb)
returns table(route text,from_seq integer,to_seq integer,from_revision bigint,to_revision bigint)
language sql immutable set search_path='' as $$
 with endpoints as (
   select r.kind as route,(v.value->>0)::integer as seq,
     (select max(e.ord) from jsonb_array_elements(a->'events') with ordinality e(value,ord)
       where e.value->>'type'='SET' and e.value->>'kind'=r.kind
         and e.value->'sequence'=v.value->0) as rev
   from (values ('MAIN'),('ALTERNATE')) r(kind)
   cross join lateral jsonb_array_elements(coalesce(a->'routes'->r.kind->'actuals','[]'::jsonb)) v(value)
   where a->'routes'->r.kind->>'status'='AVAILABLE'
     and (r.kind='MAIN' or exists(select 1 from jsonb_array_elements(a->'events') e where e->>'type'='ACTIVATE_DIVERSION'))
 ), pairs as (
   select route,lag(seq) over w as from_seq,seq as to_seq,
     lag(rev) over w as from_revision,rev as to_revision
   from endpoints window w as (partition by route order by seq)
 )
 select * from pairs where from_seq is not null
$$;
revoke all on function starship_private.f6_historical_pairs(jsonb) from public,anon,authenticated;

-- Structural validation of explicit operator evidence; not physical validation.
create function starship_private.f6_history_numeric(v jsonb,k text,positive_only boolean)
returns boolean language sql immutable set search_path='' as $$
 select case when jsonb_typeof(v->k)='number' then
    abs((v->>k)::numeric)<=1000000000 and (not positive_only or (v->>k)::numeric>0)
    else false end
$$;
revoke all on function starship_private.f6_history_numeric(jsonb,text,boolean) from public,anon,authenticated;
create function starship_private.f6_validate_confirmation(v jsonb) returns void
language plpgsql set search_path='' as $$
declare c jsonb:=v->'conditions'; u jsonb:=v->'uncertainty'; e jsonb:=v->'cruiseReplay'; k text;
begin
 if not starship_private.f6_keys(v,array['confirmed','conditions','uncertainty','cruiseReplay'])
   or v->'confirmed' is distinct from 'true'::jsonb
   or not starship_private.f6_keys(c,array['homogeneousProfile','phase','regime','antiIce','profile','elapsedSeconds','distanceNm','zeroFuelWeightLb','startPressureAltitudeFt','endPressureAltitudeFt','meanIsaDeviationC','meanAlongTrackWindKt'])
   or c->'homogeneousProfile' is distinct from 'true'::jsonb
   or coalesce(c->>'phase','') not in ('CRUISE','CLIMB','DESCENT','STEP_CLIMB','STEP_DESCENT','CLIMB_LEVEL_OFF','DESCENT_LEVEL_OFF','ARRIVAL_FIX_DESCENT')
   or not (case when c->>'phase' in ('CRUISE','CLIMB_LEVEL_OFF','DESCENT_LEVEL_OFF') then coalesce(c->>'regime','') in ('MNOP','RCP') else c->>'regime' is not distinct from 'NOT_APPLICABLE' end)
   or coalesce(c->>'antiIce','') not in ('on','off')
   or jsonb_typeof(c->'profile') is distinct from 'string' or length(btrim(c->>'profile')) not between 1 and 80
   or not starship_private.f6_keys(u,array['fromFuelLb','toFuelLb','elapsedSeconds'])
 then raise exception 'INVALID HISTORICAL CONFIRMATION';end if;
 foreach k in array array['elapsedSeconds','distanceNm','zeroFuelWeightLb'] loop
   if not starship_private.f6_history_numeric(c,k,true) then raise exception 'INVALID HISTORICAL CONDITIONS';end if;
 end loop;
 foreach k in array array['startPressureAltitudeFt','endPressureAltitudeFt','meanIsaDeviationC','meanAlongTrackWindKt'] loop
   if not starship_private.f6_history_numeric(c,k,false) then raise exception 'INVALID HISTORICAL CONDITIONS';end if;
 end loop;
 foreach k in array array['fromFuelLb','toFuelLb','elapsedSeconds'] loop
   if not starship_private.f6_history_numeric(u,k,false) or (u->>k)::numeric<0 then raise exception 'INVALID HISTORICAL BOUNDS';end if;
 end loop;
 if v?'cruiseReplay' then
   if not starship_private.f6_keys(e,array['confirmed','rpm','iceAccumulation','representativeConstantConditions','nominalPowerConfirmed','pressureAltitudeFt','uncertainty'])
     or c->>'phase'<>'CRUISE' or e->'confirmed' is distinct from 'true'::jsonb
     or e->'rpm' is distinct from '1600'::jsonb or e->'iceAccumulation' is distinct from 'false'::jsonb
     or e->'representativeConstantConditions' is distinct from 'true'::jsonb or e->'nominalPowerConfirmed' is distinct from 'true'::jsonb
     or not starship_private.f6_history_numeric(e,'pressureAltitudeFt',false)
     or e->'pressureAltitudeFt' is distinct from c->'startPressureAltitudeFt'
     or e->'pressureAltitudeFt' is distinct from c->'endPressureAltitudeFt'
     or not starship_private.f6_keys(e->'uncertainty',array['zeroFuelWeightLb','pressureAltitudeFt','isaDeviationC'])
   then raise exception 'INVALID HISTORICAL CRUISE EVIDENCE';end if;
   foreach k in array array['zeroFuelWeightLb','pressureAltitudeFt','isaDeviationC'] loop
     if not starship_private.f6_history_numeric(e->'uncertainty',k,false) or (e->'uncertainty'->>k)::numeric<0 then raise exception 'INVALID HISTORICAL BOUNDS';end if;
   end loop;
 end if;
end;
$$;
revoke all on function starship_private.f6_validate_confirmation(jsonb) from public,anon,authenticated;

-- The exposed RPC intentionally follows the already approved device capability
-- model (including anonymous linked devices), not auth.uid() ownership.
-- It never accepts a book from the caller. Search path fixed, no dynamic SQL.
create function public.starship_f6_history_v1(p jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 b uuid; g bigint; t text:=p->>'tail'; f text:=p->>'flight'; act text:=p->>'action';
 a starship_private.f6_waypoint_archives%rowtype;
 retry starship_private.f6_historical_confirmations%rowtype;
 h bytea; op uuid; rev bigint; fr integer; tr integer; frev bigint; trev bigint;
 k text:=p->>'route'; v jsonb:=p->'confirmation'; idem boolean:=false;
 cursor_rev bigint; out_rows jsonb;
begin
 if not starship_private.f6_keys(p,array['action','secret','tail','flight','performanceGeneration','recordingF6','expectedSourceRevision','expectedHistoryRevision','operationId','route','from','to','fromRevision','toRevision','confirmation','afterRevision'])
   or coalesce(p->>'secret','') !~ '^[a-f0-9]{64}$'
   or coalesce(t,'') !~ '^[A-Z0-9][A-Z0-9-]{0,15}$'
   or coalesce(f,'') !~ '^[0-9]{1,16}/[A-Z]{4}/[A-Z]{4}/[A-Z0-9][A-Z0-9-]{0,15}$'
   or split_part(f,'/',4) is distinct from t or coalesce(act,'') not in ('read','confirm','clear','audit')
   or octet_length(p::text)>16384 then raise exception 'INVALID HISTORICAL REQUEST';end if;
 select d.book into b from starship_private.devices d where d.secret=sha256(convert_to(p->>'secret','UTF8')) and d.revoked_at is null;
 if b is null then raise exception 'DEVICE NOT LINKED';end if;
 perform pg_advisory_xact_lock(hashtextextended(b::text,0));
 if not exists(select 1 from starship_private.devices d where d.book=b and d.secret=sha256(convert_to(p->>'secret','UTF8')) and d.revoked_at is null) then raise exception 'DEVICE REVOKED';end if;
 select performance_generation into g from starship_private.books where id=b;
 select * into a from starship_private.f6_waypoint_archives s where s.book=b and s.tail=t and s.flight=f and s.generation=g;
 select coalesce(max(j.revision),0) into rev from starship_private.f6_historical_confirmations j where j.book=b and j.tail=t and j.flight=f and j.generation=g;
 if act='audit' then
   if not starship_private.f6_keys(p,array['action','secret','tail','flight','afterRevision']) or jsonb_typeof(p->'afterRevision') is distinct from 'number' or coalesce(p->>'afterRevision','') !~ '^[0-9]{1,9}$' then raise exception 'INVALID HISTORICAL CURSOR';end if;
   cursor_rev:=(p->>'afterRevision')::bigint;
   select coalesce(jsonb_agg(to_jsonb(q) order by q.revision),'[]'::jsonb) into out_rows from
     (select j.revision,j.source_revision,j.route,j.from_seq,j.to_seq,j.from_revision,j.to_revision,j.confirmation,j.received_at
      from starship_private.f6_historical_confirmations j where j.book=b and j.tail=t and j.flight=f and j.generation=g and j.revision>cursor_rev order by j.revision limit 100) q;
   return jsonb_build_object('book',b,'performanceGeneration',g,'historyRevision',rev,'journal',out_rows);
 end if;
 if act='read' then
   if not starship_private.f6_keys(p,array['action','secret','tail','flight']) then raise exception 'INVALID HISTORICAL READ';end if;
 else
   if jsonb_typeof(p->'performanceGeneration') is distinct from 'number' or p->>'performanceGeneration' is distinct from g::text then
     return jsonb_build_object('performanceReset',true,'performanceGeneration',g);
   end if;
   if p->'recordingF6' is distinct from 'true'::jsonb then raise exception 'F6 RECORDING OFF';end if;
   if not starship_private.f6_keys(p,array['action','secret','tail','flight','performanceGeneration','recordingF6','expectedSourceRevision','expectedHistoryRevision','operationId','route','from','to','fromRevision','toRevision','confirmation'])
     or coalesce(k,'') not in ('MAIN','ALTERNATE')
     or coalesce(p->>'operationId','') !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
     or exists(select 1 from unnest(array['expectedSourceRevision','expectedHistoryRevision','from','to','fromRevision','toRevision']) x
       where jsonb_typeof(p->x) is distinct from 'number' or coalesce(p->>x,'') !~ '^[0-9]{1,9}$')
   then raise exception 'INVALID HISTORICAL MUTATION';end if;
   op:=(p->>'operationId')::uuid; h:=sha256(convert_to((p-'secret')::text,'UTF8'));
   select * into retry from starship_private.f6_historical_confirmations j where j.book=b and j.operation_id=op;
   if found then
     if retry.request_hash is distinct from h or retry.tail is distinct from t or retry.flight is distinct from f then raise exception 'OPERATION ID ALREADY USED';end if;
     idem:=true;
   else
     if a.revision is null or a.revision is distinct from (p->>'expectedSourceRevision')::bigint or rev<>(p->>'expectedHistoryRevision')::bigint then raise exception 'HISTORICAL REVISION CONFLICT';end if;
     fr:=(p->>'from')::integer;tr:=(p->>'to')::integer;frev:=(p->>'fromRevision')::bigint;trev:=(p->>'toRevision')::bigint;
     if not exists(select 1 from starship_private.f6_historical_pairs(a.archive) z where z.route=k and z.from_seq=fr and z.to_seq=tr and z.from_revision=frev and z.to_revision=trev) then raise exception 'HISTORICAL INTERVAL STALE';end if;
     if act='confirm' then perform starship_private.f6_validate_confirmation(v);
     elsif p?'confirmation' then raise exception 'INVALID HISTORICAL CLEAR';end if;
     if rev>=16384 then raise exception 'HISTORICAL JOURNAL LIMIT';end if;
     insert into starship_private.f6_historical_confirmations(book,tail,flight,generation,revision,source_revision,route,from_seq,to_seq,from_revision,to_revision,operation_id,request_hash,confirmation)
      values(b,t,f,g,rev+1,a.revision,k,fr,tr,frev,trev,op,h,v);
     rev:=rev+1;
   end if;
 end if;
 -- Latest event per current interval; a clear is a tombstone, not deletion.
 select coalesce(jsonb_agg(to_jsonb(q) order by q.route,q.from_seq),'[]'::jsonb) into out_rows
 from (select z.route,z.from_seq,z.to_seq,z.from_revision,z.to_revision,j.revision,j.confirmation
   from starship_private.f6_historical_pairs(a.archive) z
   join lateral (select c.revision,c.confirmation from starship_private.f6_historical_confirmations c
     where c.book=b and c.tail=t and c.flight=f and c.generation=g
       and c.route=z.route and c.from_seq=z.from_seq and c.to_seq=z.to_seq and c.from_revision=z.from_revision and c.to_revision=z.to_revision
     order by c.revision desc limit 1) j on j.confirmation is not null) q;
 return jsonb_build_object('book',b,'performanceGeneration',g,'revision',coalesce(a.revision,0),'archive',a.archive,
   'historyRevision',rev,'confirmations',out_rows,'saved',act in ('confirm','clear'),'idempotent',idem);
end;
$$;
revoke all on function public.starship_f6_history_v1(jsonb) from public,anon,authenticated;
grant execute on function public.starship_f6_history_v1(jsonb) to anon,authenticated;
