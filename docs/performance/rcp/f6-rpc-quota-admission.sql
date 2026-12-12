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
insert into starship_private.rpc_quota_experiment(scope) values ('unlinked-access'),('unlinked-other'),('aggregate-access'),('aggregate-logbook'),('aggregate-performance');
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

create function starship_private.rpc_admission_experiment(p jsonb, endpoint text)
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
  aggregate_scope text;
  aggregate_cap integer;
  a_started timestamptz;
  a_used integer;
  a_denied integer;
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
  if coalesce(p->>'secret','') ~ '^[a-f0-9]{64}$' then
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
  -- Acquire aggregate lock only after local admission succeeds; no lock spans execution.
  if admitted_ok and v_book is not null then
    aggregate_scope := 'aggregate-'||bucket;
    aggregate_cap := case bucket when 'access' then 8 when 'logbook' then 60 else 12 end;
    select q.started_at,q.admitted,q.refused into strict a_started,a_used,a_denied
      from starship_private.rpc_quota_experiment q where q.scope=aggregate_scope for update;
    t := clock_timestamp();
    if t >= a_started + interval '60 seconds' then
      a_started := t; a_used := 0; a_denied := 0;
    end if;
    if a_used >= aggregate_cap then
      update starship_private.rpc_quota_experiment q
        set started_at=a_started,admitted=a_used,refused=least(a_denied::bigint+1,2147483647)::integer
        where q.scope=aggregate_scope;
      return jsonb_build_object('allowed',false,'retryAfter',greatest(1,ceil(extract(epoch from a_started+interval '60 seconds'-t))::integer));
    end if;
    update starship_private.rpc_quota_experiment q
      set started_at=a_started,admitted=a_used+1,refused=a_denied where q.scope=aggregate_scope;
  end if;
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
    return jsonb_build_object('allowed',false,'retryAfter',retry);
  end if;
  return jsonb_build_object('allowed',true);
end;
$$;
revoke all on function starship_private.rpc_admission_experiment(jsonb,text) from public, anon, authenticated, service_role;
-- Trusted gateway role, not a client role; fixture uses SET LOCAL ROLE from the local owner.
create role starship_gateway_experiment nologin noinherit;
-- PG16+ role creators need not have SET permission on the new role.
-- Explicit membership only for the disposable local DDL/fixture connection.
grant starship_gateway_experiment to current_user with set true;
grant usage on schema starship_private to starship_gateway_experiment;
grant execute on function starship_private.rpc_admission_experiment(jsonb,text),
  starship_private.starship_logbook_device(jsonb),starship_private.starship_aircraft_performance(jsonb)
  to starship_gateway_experiment;
-- No replacement public RPC: old direct access must fail in this experiment.
notify pgrst, 'reload schema';
commit;
