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
-- Server-authoritative transition guard. A client cannot advance a check by submitting a different snapshot.
create function starship_private.validate_maintenance_transition(old_state jsonb,new_state jsonb,e jsonb,s jsonb,g bigint)
returns void language plpgsql set search_path='' as $$
declare
 b jsonb:=new_state->'baseline'; prev jsonb:=old_state->'baseline';
 expected jsonb; kind text:=e->>'kind'; t bigint; mark bigint; due bigint; last_mark bigint;
 c text; low text; key text; expected_tasks jsonb; selected jsonb; credited jsonb:='{}'::jsonb;
 due_marks jsonb:='{}'::jsonb; step bigint; first_mark bigint;
 today date:=(now() at time zone 'UTC')::date; date_value date; sb jsonb;
begin
 if new_state is distinct from jsonb_build_object('baseline',b) or
    coalesce(jsonb_typeof(b),'')<>'object' or coalesce(jsonb_typeof(b->'lastNominal'),'')<>'object'
    or not (b ?& array['generation','offsetMinutes','lastNominal','lastCDate','altimeterStatic','transponder','firstA','sbModified'])
    or (select count(*) from jsonb_object_keys(b))<>8
    or not (b->'lastNominal' ?& array['A','B','C','D'])
    or (select count(*) from jsonb_object_keys(b->'lastNominal'))<>4
    or coalesce(jsonb_typeof(b->'generation'),'')<>'number'
    or coalesce(b->>'generation','')<>g::text
    or coalesce(jsonb_typeof(b->'offsetMinutes'),'')<>'number'
    or coalesce(b->>'offsetMinutes','') !~ '^[0-9]{1,10} returns jsonb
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
 if coalesce(v_tail,'') !~ '^[A-Z0-9][A-Z0-9-]{0,15}$' or coalesce(v_action,'') not in ('read','status','append') then raise exception 'INVALID MAINTENANCE REQUEST';end if;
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
  perform starship_private.validate_maintenance_transition(v_state,p->'state',p->'entry',v_summary,v_gen);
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

    or coalesce(jsonb_typeof(b->'firstA'),'') not in ('boolean','null')
    or coalesce(jsonb_typeof(b->'sbModified'),'') not in ('boolean','null')
    or coalesce(e->>'date','')<>today::text
 then raise exception 'INVALID MAINTENANCE BASELINE';end if;
 t:=(b->>'offsetMinutes')::bigint+(s->>'minutes')::bigint;
 if t>599999999 or (s->>'completed')::bigint<>(s->>'timed')::bigint then raise exception 'INVALID RECORDED FLIGHT TIME';end if;
 foreach c in array array['A','B','C','D'] loop
   step:=case c when 'A' then 6000 when 'B' then 12000 when 'C' then 36000 else 144000 end;
   first_mark:=case when c='D' then 288000 else step end;
   if b->'lastNominal'->c <> 'null'::jsonb then
     if coalesce(jsonb_typeof(b->'lastNominal'->c),'')<>'number' or coalesce(b->'lastNominal'->>c,'') !~ '^[0-9]{1,10} returns jsonb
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
 then raise exception 'INVALID INSPECTION MILESTONE';end if;
     mark:=(b->'lastNominal'->>c)::bigint;
     if mark<>0 and (mark<first_mark or mod(mark-first_mark,step)<>0) then raise exception 'INVALID INSPECTION MILESTONE';end if;
     if kind='BASELINE' and mark>t+600 then raise exception 'INVALID INSPECTION MILESTONE';end if;
   end if;
   if prev is not null and prev->'lastNominal'->c <> 'null'::jsonb then
     last_mark:=(prev->'lastNominal'->>c)::bigint;
     due_marks:=due_marks||jsonb_build_object(c,case when last_mark=0 then first_mark else last_mark+step end);
   end if;
 end loop;
 foreach key in array array['lastCDate','altimeterStatic','transponder'] loop
   if b->key <> 'null'::jsonb then
     if coalesce(jsonb_typeof(b->key),'')<>'string' or coalesce(b->>key,'') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2} returns jsonb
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
 then raise exception 'INVALID HISTORICAL DATE';end if;
     date_value:=(b->>key)::date;
     if date_value::text<>b->>key or date_value>today then raise exception 'INVALID HISTORICAL DATE';end if;
   end if;
 end loop;
 if b->'firstA'='true'::jsonb and b->'lastNominal'->'A' is distinct from '0'::jsonb then raise exception 'INVALID FIRST A STATUS';end if;
 if kind='BASELINE' then
   if coalesce(trim(e->>'note'),'')='' or coalesce(e->>'actualMinutes','')<>t::text
     or b->'sbModified' is distinct from coalesce(prev->'sbModified','null'::jsonb) then raise exception 'INVALID BASELINE SOURCE';end if;
   return;
 end if;
 if prev is null or prev->>'generation'<>g::text then raise exception 'RECONCILE MAINTENANCE BASELINE';end if;
 expected:=prev;
 if kind='INSPECTION' then
   selected:=e->'checks';
   if coalesce(jsonb_typeof(selected),'')<>'array' or coalesce(jsonb_typeof(e->'tasks'),'')<>'array'
     or coalesce(e->>'actualMinutes','')<>t::text or e->'virtual' is distinct from 'true'::jsonb
     or jsonb_array_length(selected)<1 or jsonb_array_length(selected)>4 or (select count(distinct x) from jsonb_array_elements_text(selected) x)<>jsonb_array_length(selected)
     or (select count(*) from jsonb_object_keys(due_marks))<>4
     then raise exception 'INVALID INSPECTION RECORD';end if;
   for c in select jsonb_array_elements_text(selected) loop
     if c not in ('A','B','C','D') then raise exception 'INVALID INSPECTION CLASS';end if;
     due:=(due_marks->>c)::bigint;
     if t>=due-600 then
       foreach low in array array['A','B','C','D'] loop
         exit when low=c;
         mark:=(due_marks->>low)::bigint;
         if mark<due or (mark=due and not (selected ? low)) then raise exception 'CONCURRENT INSPECTION REQUIRED';end if;
       end loop;
       credited:=credited||jsonb_build_object(c,due);
     elsif c<>'C' or prev->>'lastCDate' is null or today<((prev->>'lastCDate')::date+interval '36 months')::date then
       raise exception 'INSPECTION WINDOW NOT OPEN';
     end if;
   end loop;
   if e->'completed' is distinct from credited then raise exception 'INVALID INSPECTION MILESTONE';end if;
   select coalesce(jsonb_agg(id order by id),'[]'::jsonb) into expected_tasks from (values
('A.1','B',false),
('A.2','B',false),
('A.3','B',false),
('A.4','B',true),
('A.5','B',false),
('A.6','B',false),
('A.7','B',true),
('A.8','B',false),
('A.9','B',false),
('A.10','C',false),
('A.11','B',false),
('A.12','B',true),
('A.13','B',false),
('A.14','B',false),
('A.15','B',false),
('A.16','A',false),
('A.17','B',false),
('A.18','C',false),
('A.19','C',false),
('A.20','B',false),
('A.21','B',false),
('A.22','B',false),
('A.23','B',false),
('A.24','B',false),
('A.25','C',false),
('A.26','B',true),
('A.27','B',false),
('A.28','C',false),
('B.1','B',false),
('B.2','B',false),
('B.3','B',false),
('B.4','B',true),
('B.5','B',false),
('B.6','B',false),
('B.7','B',true),
('B.8','B',false),
('B.9','B',false),
('B.10','C',false),
('B.11','B',false),
('B.12','B',true),
('B.13','B',false),
('B.14','B',false),
('B.15','B',false),
('B.16','A',false),
('B.17','B',false),
('B.18','C',false),
('B.19','C',false),
('B.20','B',false),
('B.21','B',false),
('B.22','B',false),
('B.23','B',false),
('B.24','B',false),
('B.25','C',false),
('B.26','B',true),
('B.27','B',false),
('B.28','B',false),
('B.29','B',false),
('B.30','C',false),
('B.31','C',false),
('C.1','B',false),
('C.2','B',false),
('C.3','B',false),
('C.4','B',false),
('C.5','C',false),
('C.6','B',false),
('C.7','C',false),
('D.1','C',false),
('D.2','C',false),
('D.3','B',false),
('D.4','B',false),
('D.5','B',true),
('D.6','C',true),
('D.7','C',true),
('D.8','B',false),
('D.9','B',false),
('D.10','C',false),
('D.11','B',false),
('D.12','B',false),
('D.13','C',false),
('D.14','B',false),
('D.15','B',false),
('D.16','C',false),
('D.17','C',false),
('D.18','C',false),
('D.19','C',false),
('D.20','C',false),
('D.21','D',false),
('E.1','B',false),
('E.2','C',false),
('E.3','B',true),
('E.4','B',false),
('E.5','C',false),
('E.6','C',false),
('E.7','C',true),
('E.8','B',false),
('E.9','A',false),
('E.10','B',false),
('E.11','C',false),
('E.12','B',false),
('E.13','C',false),
('E.14','C',false),
('E.15','C',false),
('E.16','D',false),
('F.1','C',false),
('F.2','B',true),
('F.3','C',true),
('F.4','B',false),
('F.5','B',false),
('F.6','B',false),
('F.7','B',false),
('F.8','B',false),
('F.9','B',false),
('F.10','B',false),
('F.11','B',false),
('F.12','B',false),
('F.13','B',false),
('F.14','B',false),
('F.15','A',false),
('F.16','B',false),
('F.17','C',false),
('F.18','B',true),
('F.19','C',false),
('F.20','D',false),
('G.1','C',false),
('G.2','C',false),
('G.3','B',false),
('G.4','B',false),
('G.5','B',false),
('G.6','B',false),
('G.7','D',false),
('H.1','C',false),
('H.2','B',true),
('H.3','C',true),
('H.4','B',false),
('H.5','C',false),
('H.6','B',false),
('H.7','C',false),
('H.8','B',false),
('H.9','C',false),
('H.10','B',false),
('H.11','C',false),
('H.12','B',false),
('H.13','C',false),
('H.14','B',false),
('H.15','B',false),
('H.16','B',false),
('H.17','B',false),
('H.18','C',true),
('H.19','B',false),
('H.20','B',false),
('H.21','B',false),
('H.22','B',true),
('H.23','B',false),
('H.24','B',false),
('H.25','B',false),
('H.26','B',false),
('H.27','D',false),
('I.1','B',false),
('I.2','B',false),
('I.3','B',false),
('I.4','B',false),
('I.5','B',false),
('I.6','B',false),
('I.7','B',false),
('J.1','B',false),
('J.2','B',false),
('J.3','B',false),
('J.4','B',false),
('J.5','B',false),
('J.6','B',false),
('J.7','B',false),
('K.1','B',false),
('K.2','B',false),
('K.3','B',false),
('K.4','B',false),
('K.5','B',true),
('K.6','B',false),
('K.7','B',false),
('K.8','B',false),
('K.9','B',false),
('K.10','B',false),
('K.11','B',false),
('K.12','AB',false),
('K.13','B',false),
('L.1','B',true),
('L.2','B',true),
('L.3','B',true),
('L.4','B',true),
('L.5','B',true),
('L.6','B',true),
('L.7','B',true),
('L.8','B',true),
('L.9','B',true),
('M.1','B',false),
('M.2','B',false),
('M.3','B',false),
('M.4','B',false),
('M.5','B',false),
('M.6','B',false),
('M.7','B',false),
('M.8','B',false),
('M.9','B',false),
('M.10','B',false),
('M.11','B',false),
('M.12','B',false),
('M.13','B',false),
('M.14','B',false),
('M.15','B',false),
('M.16','B',false),
('M.17','B',false),
('M.18','B',false),
('M.19','B',false),
('M.20','C',false),
('M.21','C',false),
('M.22','B',false),
('M.23','B',false),
('M.24','B',false),
('M.25','B',false),
('M.26','B',false),
('M.27','B',false),
('M.28','B',false),
('M.29','B',false),
('M.30','B',false),
('N.1','',false),
('N.2','A',false),
('N.3','B',false),
('N.4','',false),
('N.5','A',false)
   ) as tasks(id,classes,first_a)
   where case when id='K.12' then (selected ? 'B' or (selected ? 'A' and prev->'sbModified' is distinct from 'true'::jsonb))
    else exists(select 1 from jsonb_array_elements_text(selected) q(c) where strpos(classes,q.c)>0)
      or (selected ? 'A' and first_a and prev->'firstA' is distinct from 'false'::jsonb) end;
   if expected_tasks is distinct from (select coalesce(jsonb_agg(x order by x),'[]'::jsonb) from jsonb_array_elements_text(e->'tasks') x)
   then raise exception 'INCOMPLETE VIRTUAL CHECKLIST';end if;
   expected:=jsonb_set(expected,'{lastNominal}',prev->'lastNominal'||credited);
   if selected ? 'C' then expected:=jsonb_set(expected,'{lastCDate}',to_jsonb(today::text));end if;
   if selected ? 'A' then expected:=jsonb_set(expected,'{firstA}','false'::jsonb);end if;
 elsif kind='CALENDAR' then
   selected:=e->'items';
   if coalesce(jsonb_typeof(selected),'')<>'array' or coalesce(e->>'actualMinutes','')<>t::text or e->'virtual' is distinct from 'true'::jsonb
     or jsonb_array_length(selected)<1 or jsonb_array_length(selected)>2 or (select count(distinct x) from jsonb_array_elements_text(selected) x)<>jsonb_array_length(selected)
     then raise exception 'INVALID CALENDAR RECORD';end if;
   for key in select jsonb_array_elements_text(selected) loop
     if key not in ('altimeterStatic','transponder') then raise exception 'INVALID CALENDAR ITEM';end if;
     expected:=jsonb_set(expected,array[key],to_jsonb(today::text));
   end loop;
 elsif kind='SB' then
   if coalesce(e->>'sb','')<>'53-3457' or coalesce(trim(e->>'note'),'')='' or coalesce(e->>'status','') not in ('YES','NO','UNKNOWN') then raise exception 'INVALID BULLETIN RECORD';end if;
   sb:=case e->>'status' when 'YES' then 'true'::jsonb when 'NO' then 'false'::jsonb else 'null'::jsonb end;
   expected:=jsonb_set(expected,'{sbModified}',sb);
 else raise exception 'INVALID MAINTENANCE RECORD';
 end if;
 if b is distinct from expected then raise exception 'INVALID MAINTENANCE TRANSITION';end if;
end;
$$;
revoke all on function starship_private.validate_maintenance_transition(jsonb,jsonb,jsonb,jsonb,bigint) from public,anon,authenticated;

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
