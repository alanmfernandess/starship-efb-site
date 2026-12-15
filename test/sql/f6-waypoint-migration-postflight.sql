-- Run only after synthetic REST fixtures. Validate exact reset extension and
-- rollback by temporarily disabling the new endpoint without deleting data.
do $$
declare original text;
begin
  select replace(prosrc,E'      delete from starship_private.f6_waypoint_archives a where a.book=device.book;\n','')
    into original from pg_proc where oid='public.starship_logbook_device(jsonb)'::regprocedure;
  if md5(original) is distinct from 'a18bc3dd1fd8007bc4e92ab2b2bb188d' then raise exception 'RESET BODY CHANGED BEYOND F6 EXTENSION';end if;
  if (select md5(prosrc) from pg_proc where oid='public.starship_aircraft_performance(jsonb)'::regprocedure) is distinct from '731936dae9a1b7ebb551b556809be562' or
     (select md5(prosrc) from pg_proc where oid='public.starship_aircraft_maintenance(jsonb)'::regprocedure) is distinct from '8063733a735f953156d13e0d54db6d82' then raise exception 'LEGACY RPC CHANGED';end if;
  if (select count(*) from starship_private.f6_waypoint_archives) <> 1 or
     (select count(*) from starship_private.f6_waypoint_mutations) <> 1 then raise exception 'SYNTHETIC FIXTURE UNEXPECTED';end if;
end $$;
begin;
create temp table f6_before on commit drop as
select (select md5(coalesce(jsonb_agg(to_jsonb(a) order by book,tail,flight)::text,'')) from starship_private.f6_waypoint_archives a) as archives,
       (select md5(coalesce(jsonb_agg(to_jsonb(m) order by book,tail,flight,revision)::text,'')) from starship_private.f6_waypoint_mutations m) as mutations;
revoke execute on function public.starship_f6_waypoints_v1(jsonb) from public,anon,authenticated;
do $$
begin
  if has_function_privilege('anon','public.starship_f6_waypoints_v1(jsonb)','EXECUTE') or
     has_function_privilege('authenticated','public.starship_f6_waypoints_v1(jsonb)','EXECUTE') then raise exception 'ROLLBACK DISABLE FAILED';end if;
  if not has_function_privilege('anon','public.starship_logbook_device(jsonb)','EXECUTE') or
     not has_function_privilege('anon','public.starship_aircraft_performance(jsonb)','EXECUTE') or
     not has_function_privilege('anon','public.starship_aircraft_maintenance(jsonb)','EXECUTE') then raise exception 'LEGACY GRANT CHANGED';end if;
  if (select md5(coalesce(jsonb_agg(to_jsonb(a) order by book,tail,flight)::text,'')) from starship_private.f6_waypoint_archives a) is distinct from (select archives from f6_before) or
     (select md5(coalesce(jsonb_agg(to_jsonb(m) order by book,tail,flight,revision)::text,'')) from starship_private.f6_waypoint_mutations m) is distinct from (select mutations from f6_before) then raise exception 'ROLLBACK DATA CHANGED';end if;
end $$;
rollback;
do $$
begin
  if not has_function_privilege('anon','public.starship_f6_waypoints_v1(jsonb)','EXECUTE') or
     not has_function_privilege('authenticated','public.starship_f6_waypoints_v1(jsonb)','EXECUTE') then raise exception 'ROLLBACK RESTORE FAILED';end if;
end $$;
