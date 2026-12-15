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
