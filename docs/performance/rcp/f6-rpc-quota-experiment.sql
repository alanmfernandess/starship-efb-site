-- EXPERIMENT ONLY. Apply to disposable Supabase after all eleven local migrations.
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
insert into starship_private.rpc_quota_experiment(scope) values ('access'),('logbook'),('performance');

alter function public.starship_logbook_device(jsonb) set schema starship_private;
alter function public.starship_aircraft_performance(jsonb) set schema starship_private;
revoke all on function starship_private.starship_logbook_device(jsonb) from public, anon, authenticated, service_role;
revoke all on function starship_private.starship_aircraft_performance(jsonb) from public, anon, authenticated, service_role;

create function starship_private.rpc_quota_dispatch_experiment(p jsonb, endpoint text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  bucket text;
  cap integer;
  q starship_private.rpc_quota_experiment%rowtype;
  t timestamptz;
  retry integer;
  msg text;
begin
  -- Small GLOBAL synthetic caps, not proposed production defaults.
  if endpoint = 'performance' then bucket := 'performance'; cap := 8;
  elsif endpoint = 'logbook' then
    if coalesce(p->>'action','') in ('create','recover','claim','generate','approve','deny') then
      bucket := 'access'; cap := 4;
    else bucket := 'logbook'; cap := 40;
    end if;
  else raise exception 'INVALID EXPERIMENT ENDPOINT';
  end if;
  select * into strict q from starship_private.rpc_quota_experiment where scope=bucket for update;
  t := clock_timestamp();
  if t >= q.started_at + interval '60 seconds' then
    q.started_at := t; q.admitted := 0; q.refused := 0;
  end if;
  if q.admitted >= cap then
    update starship_private.rpc_quota_experiment
      set refused=least(q.refused::bigint+1,2147483647)::integer where scope=bucket;
    retry := greatest(1,ceil(extract(epoch from q.started_at+interval '60 seconds'-t))::integer);
    perform set_config('response.status','429',true);
    perform set_config('response.headers',jsonb_build_array(jsonb_build_object('Retry-After',retry::text))::text,true);
    return jsonb_build_object('code','PT429','message','TRY AGAIN LATER','details',null,'hint',null);
  end if;
  update starship_private.rpc_quota_experiment
     set started_at=q.started_at,admitted=q.admitted+1,refused=q.refused where scope=bucket;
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
