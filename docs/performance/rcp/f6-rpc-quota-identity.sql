-- IDENTITY EXPERIMENT ONLY. Apply to fresh disposable Supabase after eleven local migrations.
-- This is NOT a production migration or a complete abuse control.
begin;
create table starship_private.rpc_quota_experiment (
  scope text primary key,
  started_at timestamptz not null default clock_timestamp(),
  admitted integer not null default 0,
  refused integer not null default 0
);
alter table starship_private.rpc_quota_experiment enable row level security;
revoke all on starship_private.rpc_quota_experiment from public, anon, authenticated, service_role;
-- Fixed cardinality for unauthenticated/invalid credentials, independent of user input.
insert into starship_private.rpc_quota_experiment(scope) values ('unlinked-access'),('unlinked-other');
-- One row per verified book and operation class; no arbitrary client identifiers.
create table starship_private.rpc_book_quota_experiment (
  book uuid not null references starship_private.books(id) on delete cascade,
  scope text not null check (scope in ('access','logbook','performance')),
  started_at timestamptz not null default clock_timestamp(),
  admitted integer not null default 0,
  refused integer not null default 0,
  primary key(book,scope)
);
alter table starship_private.rpc_book_quota_experiment enable row level security;
revoke all on starship_private.rpc_book_quota_experiment from public, anon, authenticated, service_role;

alter function public.starship_logbook_device(jsonb) set schema starship_private;
alter function public.starship_aircraft_performance(jsonb) set schema starship_private;
revoke all on function starship_private.starship_logbook_device(jsonb) from public, anon, authenticated, service_role;
revoke all on function starship_private.starship_aircraft_performance(jsonb) from public, anon, authenticated, service_role;

create function starship_private.rpc_quota_dispatch_experiment(p jsonb, endpoint text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  bucket text;
  cap integer;
  v_book uuid;
  started timestamptz;
  used integer;
  denied integer;
  admitted_ok boolean;
  t timestamptz;
  retry integer;
  msg text;
begin
  -- Synthetic caps only. Resolve the principal from an existing, nonrevoked device.
  -- Neither caller-provided book/device IDs nor forwarding headers are trusted.
  if endpoint = 'performance' then bucket := 'performance'; cap := 8;
  elsif endpoint = 'logbook' then
    if coalesce(p->>'action','') in ('create','recover','claim','generate','approve','deny') then
      bucket := 'access'; cap := 4;
    else bucket := 'logbook'; cap := 40;
    end if;
  else raise exception 'INVALID EXPERIMENT ENDPOINT';
  end if;
  if coalesce(p->>'secret','') ~ '^[a-f0-9]{64} rolls back the business operation, not admission.
  -- Only existing explicit P0001 business rejections are translated in this experiment.
  begin
    if endpoint='performance' then return starship_private.starship_aircraft_performance(p);
    else return starship_private.starship_logbook_device(p);
    end if;
  exception when raise_exception then
    get stacked diagnostics msg = message_text;
    perform set_config('response.status','400',true);
    return jsonb_build_object('code','P0001','message',msg,'details',null,'hint',null);
  end;
end;
$$;
revoke all on function starship_private.rpc_quota_dispatch_experiment(jsonb,text) from public, anon, authenticated, service_role;

create function public.starship_logbook_device(p jsonb) returns jsonb
language sql volatile security definer set search_path = '' as $$
  select starship_private.rpc_quota_dispatch_experiment(p,'logbook');
$$;
create function public.starship_aircraft_performance(p jsonb) returns jsonb
language sql volatile security definer set search_path = '' as $$
  select starship_private.rpc_quota_dispatch_experiment(p,'performance');
$$;
revoke all on function public.starship_logbook_device(jsonb),public.starship_aircraft_performance(jsonb) from public;
grant execute on function public.starship_logbook_device(jsonb),public.starship_aircraft_performance(jsonb) to anon,authenticated,service_role;
notify pgrst, 'reload schema';
commit;
 then
    select d.book into v_book from starship_private.devices d
    where d.secret=sha256(convert_to(p->>'secret','UTF8')) and d.revoked_at is null;
  end if;
  if v_book is null then
    bucket := case when endpoint='logbook' and p->>'action' in ('create','recover','claim') then 'unlinked-access' else 'unlinked-other' end;
    cap := 4;
    select q.started_at,q.admitted,q.refused into strict started,used,denied
      from starship_private.rpc_quota_experiment q where q.scope=bucket for update;
  else
    insert into starship_private.rpc_book_quota_experiment(book,scope) values(v_book,bucket) on conflict do nothing;
    select q.started_at,q.admitted,q.refused into strict started,used,denied
      from starship_private.rpc_book_quota_experiment q where q.book=v_book and q.scope=bucket for update;
  end if;
  t := clock_timestamp();
  if t >= started + interval '60 seconds' then
    started := t; used := 0; denied := 0;
  end if;
  admitted_ok := used < cap;
  if admitted_ok then used := used+1;
  else denied := least(denied::bigint+1,2147483647)::integer;
  end if;
  if v_book is null then
    update starship_private.rpc_quota_experiment q
      set started_at=started,admitted=used,refused=denied where q.scope=bucket;
  else
    update starship_private.rpc_book_quota_experiment q
      set started_at=started,admitted=used,refused=denied where q.book=v_book and q.scope=bucket;
  end if;
  if not admitted_ok then
    retry := greatest(1,ceil(extract(epoch from started+interval '60 seconds'-t))::integer);
    perform set_config('response.status','429',true);
    perform set_config('response.headers',jsonb_build_array(jsonb_build_object('Retry-After',retry::text))::text,true);
    return jsonb_build_object('code','PT429','message','TRY AGAIN LATER','details',null,'hint',null);
  end if;
  -- A nested exception block rolls back the business operation, not admission.
  -- Only existing explicit P0001 business rejections are translated in this experiment.
  begin
    if endpoint='performance' then return starship_private.starship_aircraft_performance(p);
    else return starship_private.starship_logbook_device(p);
    end if;
  exception when raise_exception then
    get stacked diagnostics msg = message_text;
    perform set_config('response.status','400',true);
    return jsonb_build_object('code','P0001','message',msg,'details',null,'hint',null);
  end;
end;
$$;
revoke all on function starship_private.rpc_quota_dispatch_experiment(jsonb,text) from public, anon, authenticated, service_role;

create function public.starship_logbook_device(p jsonb) returns jsonb
language sql volatile security definer set search_path = '' as $$
  select starship_private.rpc_quota_dispatch_experiment(p,'logbook');
$$;
create function public.starship_aircraft_performance(p jsonb) returns jsonb
language sql volatile security definer set search_path = '' as $$
  select starship_private.rpc_quota_dispatch_experiment(p,'performance');
$$;
revoke all on function public.starship_logbook_device(jsonb),public.starship_aircraft_performance(jsonb) from public;
grant execute on function public.starship_logbook_device(jsonb),public.starship_aircraft_performance(jsonb) to anon,authenticated,service_role;
notify pgrst, 'reload schema';
commit;
