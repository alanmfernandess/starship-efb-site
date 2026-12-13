-- Disposable PostgreSQL. Every assertion raises on failure.
begin;
do $$
declare
  a jsonb := jsonb_build_object('secret',repeat('a',64),'tail','PS-MBB','performanceGeneration',0);
  b jsonb := jsonb_build_object('secret',repeat('b',64),'tail','PS-MBB','performanceGeneration',0);
  c jsonb := jsonb_build_object('secret',repeat('c',64),'tail','PS-MBB','performanceGeneration',0);
  r jsonb; f jsonb;
  flight text := '1797100000/SBGL/SBGR/PS-MBB';
  sm jsonb; id uuid := '33333333-3333-4333-8333-333333333333';
begin
  r:=public.starship_aircraft_performance(a||'{"action":"read","regime":"MNOP"}');
  if r->>'regime'<>'MNOP' or (r->>'factor')::numeric<>2.5 then raise exception 'LEGACY FACTOR LOST'; end if;
  r:=public.starship_aircraft_performance(a||'{"action":"read","regime":"RCP"}');
  if (r->>'factor')::numeric<>0 then raise exception 'RCP INHERITED MNOP'; end if;
  r:=public.starship_aircraft_performance(a||'{"action":"factor","regime":"RCP","percent":-1.5,"revision":0}');
  if (r->>'factor')::numeric<>-1.5 then raise exception 'RCP FACTOR WRITE FAILED'; end if;
  r:=public.starship_aircraft_performance(b||'{"action":"read","regime":"RCP"}');
  if (r->>'factor')::numeric<>-1.5 then raise exception 'SYNC FAILED'; end if;
  r:=public.starship_aircraft_performance(c||'{"action":"read","regime":"RCP"}');
  if (r->>'factor')::numeric<>0 then raise exception 'PRIVATE BOOK LEAK'; end if;
  begin
    perform public.starship_aircraft_performance(a||'{"action":"factor","percent":0,"revision":0}');
    raise exception 'EXPECTED OLD CLIENT REJECTION';
  exception when others then if sqlerrm not like 'UPDATE EFB%' then raise;end if;end;
  f:=a||jsonb_build_object('flight',flight,'action','phase-set');
  perform public.starship_aircraft_performance(f||'{"stage":"off","point":{"utc":"23:00","fuel":2500}}');
  perform public.starship_aircraft_performance(f||'{"stage":"toc","point":{"utc":"23:20","fuel":2200}}');
  sm:=jsonb_build_object('flight',flight,'tail','PS-MBB','regime','RCP','regimeConfirmed',true,'stable',true,'profile','BLACK SQUARE STARSHIP',
     'rpm',1600,'antiIce','off','basis','BEECHCRAFT RCP · 1600 RPM · EFB V1','referenceVersion','RCP_OFFLINE_V1_NOTE2','iceAccumulation',false,
     'calibrationEligible',true,'factor',-1.5,'start','23:30','end','00:00','startFuel',2100,'endFuel',1725);
  f:=a||jsonb_build_object('action','save','regime','RCP','id',id,'sample',sm);
  perform public.starship_aircraft_performance(f);
  perform public.starship_aircraft_performance(f);
  r:=public.starship_aircraft_performance(b||'{"action":"read","regime":"RCP"}');
  if jsonb_array_length(r->'rows')<>1 then raise exception 'RCP IDEMPOTENCE FAILED';end if;
  r:=public.starship_aircraft_performance(b||'{"action":"read","regime":"MNOP"}');
  if jsonb_array_length(r->'rows')<>0 or (r->>'factor')::numeric<>2.5 then raise exception 'REGIME LEAK';end if;
  begin
    perform public.starship_aircraft_performance(f||jsonb_build_object('id',gen_random_uuid()));
    raise exception 'EXPECTED OVERLAP REJECTION';
  exception when others then if sqlerrm not like 'CRUISE SAMPLE INTERVAL OVERLAPS%' then raise;end if;end;
  r:=public.starship_aircraft_performance(a||'{"action":"factor-master-reset","regime":"RCP"}');
  if (r->>'factor')::numeric<>0 or jsonb_array_length(r->'rows')<>1 then raise exception 'SCOPED RESET FAILED';end if;
  r:=public.starship_aircraft_performance(b||'{"action":"read","regime":"MNOP"}');
  if (r->>'factor')::numeric<>2.5 then raise exception 'MNOP RESET COLLATERAL';end if;
  perform public.starship_logbook_device(jsonb_build_object('action','master-reset-all','secret',repeat('a',64),'generation',0));
  r:=public.starship_aircraft_performance(b||'{"action":"read","regime":"RCP"}');
  if jsonb_array_length(r->'rows')<>0 or (r->>'performanceGeneration')::int<>1 then raise exception 'FULL RESET FAILED';end if;
  r:=public.starship_aircraft_performance(c||'{"action":"read","regime":"MNOP"}');
  if (r->>'factor')::numeric<>4 then raise exception 'RESET OTHER BOOK';end if;
end $$;
rollback;
