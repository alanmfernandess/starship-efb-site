-- Execute only in the disposable Supabase stack after the candidate.
do $$
declare t text; r text; f regprocedure;
begin
  foreach t in array array['starship_private.f6_waypoint_archives','starship_private.f6_waypoint_mutations'] loop
    if not (select relrowsecurity from pg_class where oid=to_regclass(t)) then raise exception 'RLS absent: %',t; end if;
    foreach r in array array['anon','authenticated'] loop
      if has_schema_privilege(r,'starship_private','USAGE') or
         has_table_privilege(r,t,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') then
        raise exception 'Direct access: % %',r,t;
      end if;
    end loop;
  end loop;
  foreach r in array array['anon','authenticated'] loop
    if not has_function_privilege(r,'public.starship_f6_waypoints_v1(jsonb)','EXECUTE') then raise exception 'Missing RPC grant: %',r; end if;
    foreach f in array array['starship_private.f6_keys(jsonb,text[])'::regprocedure,'starship_private.f6_fuel(jsonb)'::regprocedure,'starship_private.f6_validate_archive(jsonb,text,text)'::regprocedure] loop
      if has_function_privilege(r,f,'EXECUTE') then raise exception 'Private function exposed: %',f; end if;
    end loop;
  end loop;
  if not exists(select 1 from pg_proc where oid='public.starship_f6_waypoints_v1(jsonb)'::regprocedure and prosecdef and proconfig @> array['search_path=""']) then
    raise exception 'RPC security configuration changed';
  end if;
end $$;
