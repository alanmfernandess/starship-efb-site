-- Disposable only, after REST tests. Rehearse safe suspension of BOTH historical
-- write/read entry points; never restore unguarded V1 while V2 data exists.
begin;
create temp table f6_phase_rollback_snapshot as
select (select md5(coalesce(string_agg(to_jsonb(j)::text,E'\n' order by book,tail,flight,revision),'')) from starship_private.f6_historical_confirmations j) as journal_hash,
       (select count(*) from starship_private.f6_waypoint_archives) as archive_count,
       (select count(*) from starship_private.books) as book_count,
       (select md5(prosrc) from pg_proc where oid='public.starship_f6_waypoints_v1(jsonb)'::regprocedure) as waypoint_hash,
       (select md5(prosrc) from pg_proc where oid='public.starship_logbook_device(jsonb)'::regprocedure) as reset_hash;
revoke execute on function public.starship_f6_history_v1(jsonb),public.starship_f6_history_v2(jsonb) from public,anon,authenticated;
do $$
declare snap record;
begin
 select * into snap from f6_phase_rollback_snapshot;
 if exists(select 1 from unnest(array['anon','authenticated']) r cross join unnest(array['public.starship_f6_history_v1(jsonb)','public.starship_f6_history_v2(jsonb)']) f where has_function_privilege(r,f,'EXECUTE'))
 then raise exception 'HISTORY ROLLBACK ACCESS';end if;
 if not has_function_privilege('anon','public.starship_f6_waypoints_v1(jsonb)','EXECUTE') then raise exception 'WAYPOINT ACCESS REGRESSION';end if;
 if snap.journal_hash is distinct from (select md5(coalesce(string_agg(to_jsonb(j)::text,E'\n' order by book,tail,flight,revision),'')) from starship_private.f6_historical_confirmations j) or
    snap.archive_count<>(select count(*) from starship_private.f6_waypoint_archives) or
    snap.book_count<>(select count(*) from starship_private.books) or
    snap.waypoint_hash is distinct from (select md5(prosrc) from pg_proc where oid='public.starship_f6_waypoints_v1(jsonb)'::regprocedure) or
    snap.reset_hash is distinct from (select md5(prosrc) from pg_proc where oid='public.starship_logbook_device(jsonb)'::regprocedure)
 then raise exception 'HISTORY ROLLBACK CHANGED BASE';end if;
end $$;
rollback;
do $$
begin
 if exists(select 1 from unnest(array['anon','authenticated']) r cross join unnest(array['public.starship_f6_history_v1(jsonb)','public.starship_f6_history_v2(jsonb)']) f where not has_function_privilege(r,f,'EXECUTE'))
 then raise exception 'HISTORY RESUME FAILED';end if;
end $$;
