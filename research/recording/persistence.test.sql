begin;
do $$
declare
 a jsonb:=jsonb_build_object('secret',repeat('a',64),'tail','PS-MBB','performanceGeneration',0);
 f jsonb; r jsonb; m jsonb; i int; k text; j int; flags jsonb;
begin
 for i in 1..4 loop
  flags:=jsonb_build_object('recordingF5',i in (1,3),'recordingF6',i in (2,3,4));
  f:=a||flags||jsonb_build_object('flight',(1797100000+i)::text||'/SBGL/SBGR/PS-MBB','action','phase-set');
  j:=0;
  foreach k in array array['off','toc','tod','on'] loop
   -- case 4: F5 only at OFF, not ON
   if i=4 and k='off' then f:=f||'{"recordingF5":true}';elsif i=4 then f:=f||'{"recordingF5":false}';end if;
   perform public.starship_aircraft_performance(f||jsonb_build_object('stage',k,'point',jsonb_build_object('utc',(time '23:00'+j*interval '30 min')::text::varchar(5),'fuel',2500-200*j)));
   j:=j+1;
  end loop;
 end loop;
 m:=public.starship_aircraft_maintenance(a||'{"action":"read"}');
 if (m#>>'{summary,completed}')::int<>2 or (m#>>'{summary,minutes}')::int<>180 then raise exception 'MAINTENANCE MODE TOTALS WRONG';end if;
 r:=public.starship_aircraft_performance(a||'{"action":"aircraft-flights"}');
 if jsonb_array_length(r->'flights')<>4 then raise exception 'POINT HISTORY LOST';end if;
 begin
 perform public.starship_aircraft_performance(a||'{"action":"phase-set","recordingF5":false,"recordingF6":false}');
 raise exception 'EXPECTED OFF REJECTION';
 exception when others then if sqlerrm<>'FLIGHT POINT RECORDING OFF' then raise;end if;end;
 begin
 perform public.starship_aircraft_performance(a||'{"action":"save","regime":"MNOP","recordingF5":true,"recordingF6":false}');
 raise exception 'EXPECTED F6 REJECTION';
 exception when others then if sqlerrm<>'F6 RECORDING OFF' then raise;end if;end;
end $$;
rollback;
