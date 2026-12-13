-- CANDIDATE ONLY. Generate a versioned migration with Supabase CLI after isolated tests.
-- No production DDL. Separate append-only maintenance history, same device credential and book lock.
create table starship_private.maintenance_revisions (
 book uuid not null references starship_private.books(id) on delete cascade,
 tail text not null check(tail ~ '^[A-Z0-9][A-Z0-9-]{0,15}$'),
 revision bigint not null check(revision>0),
 id uuid not null,
 state jsonb not null check(jsonb_typeof(state)='object'),
 entry jsonb not null check(jsonb_typeof(entry)='object'),
 created_at timestamptz not null default now(),
 primary key(book,tail,revision),unique(book,tail,id)
);
alter table starship_private.maintenance_revisions enable row level security;
revoke all on starship_private.maintenance_revisions from public, anon, authenticated;
create or replace function public.starship_aircraft_maintenance(p jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 v_book uuid; v_tail text:=p->>'tail'; v_action text:=p->>'action';
 v_gen bigint; v_rev bigint; v_state jsonb; v_summary jsonb; v_snapshot text;
 v_history jsonb; v_existing starship_private.maintenance_revisions%rowtype;
begin
 if coalesce(p->>'secret','') !~ '^[a-f0-9]{64}$' then raise exception 'INVALID MAINTENANCE REQUEST';end if;
 select d.book into v_book from starship_private.devices d
 where d.secret=sha256(convert_to(p->>'secret','UTF8')) and d.revoked_at is null;
 if v_book is null then raise exception 'DEVICE NOT LINKED';end if;
 perform pg_advisory_xact_lock(hashtextextended(v_book::text,0));
 if not exists(select 1 from starship_private.devices d where d.book=v_book and d.secret=sha256(convert_to(p->>'secret','UTF8')) and d.revoked_at is null)
 then raise exception 'DEVICE REVOKED';end if;
 select b.performance_generation into v_gen from starship_private.books b where b.id=v_book;
 if v_action='list' then
  return jsonb_build_object('performanceGeneration',v_gen,'tails',(select coalesce(jsonb_agg(t.tail order by t.tail),'[]'::jsonb) from (
   select f.tail from starship_private.performance_flights f where f.book=v_book
   union select r.tail from starship_private.maintenance_revisions r where r.book=v_book
  ) t));
 end if;
 if coalesce(v_tail,'') !~ '^[A-Z0-9][A-Z0-9-]{0,15}$' or v_action not in ('read','status','append') then raise exception 'INVALID MAINTENANCE REQUEST';end if;
 -- One atomic snapshot under the same lock as F6; OFF/ON UTC difference, midnight and <=720 min.
 with flights as (
  select f.flight,f.points,case when (f.points#>>'{off,utc}')~'^(0[0-9]|1[0-9]|2[0-3]):[0-5][0-9]$'
  and (f.points#>>'{on,utc}')~'^(0[0-9]|1[0-9]|2[0-3]):[0-5][0-9]$'
  then mod((extract(epoch from (f.points#>>'{on,utc}')::time)-extract(epoch from (f.points#>>'{off,utc}')::time))::integer/60+1440,1440) end elapsed
  from starship_private.performance_flights f where f.book=v_book and f.tail=v_tail
 ), agg as (
  select count(*) filter(where points ? 'off' and points ? 'on') completed,
  count(*) filter(where elapsed between 1 and 720) timed,
  coalesce(sum(elapsed) filter(where elapsed between 1 and 720),0) minutes,
  md5(coalesce(jsonb_agg(jsonb_build_array(flight,points) order by flight)::text,'[]')) fingerprint from flights
 )
 select jsonb_build_object('completed',completed,'timed',timed,'minutes',minutes),fingerprint
 into v_summary,v_snapshot from agg;
 select r.revision,r.state into v_rev,v_state from starship_private.maintenance_revisions r
 where r.book=v_book and r.tail=v_tail order by revision desc limit 1;
 v_rev:=coalesce(v_rev,0);
 if v_action='append' then
  if coalesce(p->>'performanceGeneration','')<>v_gen::text then raise exception 'MAINTENANCE RELOAD REQUIRED';end if;
  select * into v_existing from starship_private.maintenance_revisions r
  where r.book=v_book and r.tail=v_tail and r.id=(p->>'id')::uuid;
  if found then
   if v_existing.state is distinct from p->'state' or v_existing.entry is distinct from p->'entry' then raise exception 'MAINTENANCE ID CONFLICT';end if;
   return jsonb_build_object('saved',true,'performanceGeneration',v_gen,'revision',v_existing.revision);
  end if;
  if coalesce(p->>'expectedRevision','')<>v_rev::text or coalesce(p->>'snapshot','')<>v_snapshot then raise exception 'MAINTENANCE RECORD CHANGED';end if;
  if coalesce(jsonb_typeof(p->'state'),'')<>'object' or coalesce(jsonb_typeof(p->'entry'),'')<>'object'
   or coalesce(jsonb_typeof(p#>'{state,baseline}'),'')<>'object'
   or coalesce(p#>>'{entry,kind}','') not in ('BASELINE','INSPECTION','CALENDAR','SB')
   or length((p->'state')::text)>12000 or length((p->'entry')::text)>30000
  then raise exception 'INVALID MAINTENANCE RECORD';end if;
  -- Reject stale baseline for all new writes except explicit baseline reconciliation.
  if coalesce(p#>>'{state,baseline,generation}','')<>v_gen::text then raise exception 'MAINTENANCE RELOAD REQUIRED';end if;
  if p#>>'{entry,kind}'<>'BASELINE' and coalesce(v_state#>>'{baseline,generation}','')<>v_gen::text then raise exception 'RECONCILE MAINTENANCE BASELINE';end if;
  insert into starship_private.maintenance_revisions(book,tail,revision,id,state,entry)
  values(v_book,v_tail,v_rev+1,(p->>'id')::uuid,p->'state',p->'entry');
  return jsonb_build_object('saved',true,'performanceGeneration',v_gen,'revision',v_rev+1);
 end if;
 if v_action='status' then
  return jsonb_build_object('performanceGeneration',v_gen,'revision',v_rev,'state',v_state,'summary',v_summary,'snapshot',v_snapshot);
 end if;
 select coalesce(jsonb_agg(jsonb_build_object('revision',r.revision,'entry',r.entry,'createdAt',r.created_at) order by r.revision desc),'[]'::jsonb)
 into v_history from starship_private.maintenance_revisions r where r.book=v_book and r.tail=v_tail;
 return jsonb_build_object('performanceGeneration',v_gen,'revision',v_rev,'state',v_state,'summary',v_summary,'snapshot',v_snapshot,'history',v_history);
end;
$$;
revoke all on function public.starship_aircraft_maintenance(jsonb) from public;
grant execute on function public.starship_aircraft_maintenance(jsonb) to anon, authenticated;
