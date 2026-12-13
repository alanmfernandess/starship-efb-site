-- Disposable only. Uses synthetic paired books from db-legacy-seed.sql.
begin;
do $$
declare
 a jsonb:=jsonb_build_object('secret',repeat('a',64),'tail','PS-MBB','performanceGeneration',0);
 b jsonb:=jsonb_build_object('secret',repeat('b',64),'tail','PS-MBB','performanceGeneration',0);
 c jsonb:=jsonb_build_object('secret',repeat('c',64),'tail','PS-MBB','performanceGeneration',0);
 r jsonb; w jsonb; st jsonb; e jsonb; dt text:=(now() at time zone 'UTC')::date::text;
 n bigint; f jsonb; flight text:='1797100000/SBGL/SBGR/PS-MBB';
begin
 f:=a||jsonb_build_object('flight',flight,'action','phase-set');
 perform public.starship_aircraft_performance(f||'{"stage":"off","point":{"utc":"23:00","fuel":2500}}');
 perform public.starship_aircraft_performance(f||'{"stage":"toc","point":{"utc":"23:20","fuel":2200}}');
 perform public.starship_aircraft_performance(f||'{"stage":"tod","point":{"utc":"00:00","fuel":1800}}');
 perform public.starship_aircraft_performance(f||'{"stage":"on","point":{"utc":"00:30","fuel":1500}}');
 r:=public.starship_aircraft_maintenance(a||'{"action":"read"}');
 n:=(r#>>'{summary,minutes}')::bigint;
 if n<>90 or (r#>>'{summary,completed}')::int<>1 then raise exception 'MAINTENANCE TIME WRONG';end if;
 st:=jsonb_build_object('baseline',jsonb_build_object('generation',0,'offsetMinutes',6000-n,
 'lastNominal','{"A":0,"B":0,"C":0,"D":0}'::jsonb,'lastCDate',dt,'altimeterStatic',dt,'transponder',dt,'firstA',true,'sbModified',null));
 e:=jsonb_build_object('kind','BASELINE','actualMinutes',6000,'date',dt,'note','SYNTHETIC FIXTURE');
 w:=a||jsonb_build_object('action','append','expectedRevision',0,'snapshot',r->>'snapshot','state',st,'entry',e,'id',gen_random_uuid());
 perform public.starship_aircraft_maintenance(w);
 perform public.starship_aircraft_maintenance(w);
 r:=public.starship_aircraft_maintenance(b||'{"action":"read"}');
 if (r->>'revision')::int<>1 or r->'state' is distinct from st then raise exception 'SYNC OR IDEMPOTENCE FAILED';end if;
 if (public.starship_aircraft_maintenance(c||'{"action":"read"}')->>'revision')::int<>0 then raise exception 'BOOK LEAK';end if;
 begin
 perform public.starship_aircraft_maintenance(w||jsonb_build_object('id',gen_random_uuid()));
 raise exception 'EXPECTED STALE WRITE';
 exception when others then if sqlerrm<>'MAINTENANCE RECORD CHANGED' then raise;end if;end;
 begin
 perform public.starship_aircraft_maintenance(a||jsonb_build_object('action','append','expectedRevision',1,'snapshot',r->>'snapshot','state',jsonb_set(jsonb_set(st,'{baseline,lastNominal,A}','6000'),'{baseline,firstA}','false'),'entry',jsonb_build_object('kind','INSPECTION','date',dt,'virtual',true,'actualMinutes',6000,'checks','["A"]'::jsonb,'completed','{"A":6000}'::jsonb,'tasks','[]'::jsonb),'id',gen_random_uuid()));
 raise exception 'EXPECTED CHECKLIST REJECTION';
 exception when others then if sqlerrm<>'INCOMPLETE VIRTUAL CHECKLIST' then raise;end if;end;
 st:=jsonb_set(jsonb_set(st,'{baseline,lastNominal,A}','6000'),'{baseline,firstA}','false');
 perform public.starship_aircraft_maintenance(a||jsonb_build_object('action','append','expectedRevision',1,'snapshot',r->>'snapshot','state',st,'entry',jsonb_build_object('kind','INSPECTION','date',dt,'virtual',true,'actualMinutes',6000,'checks','["A"]'::jsonb,'completed','{"A":6000}'::jsonb,'tasks','["A.4","A.7","A.12","A.16","A.26","B.4","B.7","B.12","B.16","B.26","D.5","D.6","D.7","E.3","E.7","E.9","F.2","F.3","F.15","F.18","H.2","H.3","H.18","H.22","K.5","K.12","L.1","L.2","L.3","L.4","L.5","L.6","L.7","L.8","L.9","N.2","N.5"]'::jsonb),'id',gen_random_uuid()));
 perform public.starship_aircraft_maintenance(a||jsonb_build_object('action','append','expectedRevision',2,'snapshot',r->>'snapshot','state',jsonb_set(st,'{baseline,sbModified}','true'),'entry',jsonb_build_object('kind','SB','date',dt,'sb','53-3457','status','YES','note','fixture'),'id',gen_random_uuid()));
 perform public.starship_logbook_device(jsonb_build_object('action','master-reset-all','secret',repeat('a',64),'generation',0));
 r:=public.starship_aircraft_maintenance(a||'{"action":"read"}');
 if (r->>'performanceGeneration')::int<>1 or (r->>'revision')::int<>3 or (r#>>'{summary,minutes}')::int<>0 then raise exception 'RESET MAINTENANCE HISTORY FAILED';end if;
end $$;
rollback;
