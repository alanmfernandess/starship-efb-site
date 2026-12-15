-- Disposable fixture only. No real book, flight, or device data.
begin;
do $$
declare
 b1 uuid:='11111111-1111-1111-1111-111111111111'; b2 uuid:='22222222-2222-2222-2222-222222222222';
 s1 text:=repeat('a',64);s2 text:=repeat('b',64);s3 text:=repeat('c',64);
 base jsonb; wr jsonb; rd jsonb; req jsonb; conf jsonb; result jsonb; i integer;
begin
 insert into starship_private.books(id) values(b1),(b2);
 insert into starship_private.devices(book,secret) values(b1,sha256(convert_to(s1,'UTF8'))),(b1,sha256(convert_to(s3,'UTF8'))),(b2,sha256(convert_to(s2,'UTF8')));
 base:=jsonb_build_object('secret',s1,'tail','N123TEST','flight','1800000000/SBGL/SBGR/N123TEST');
 rd:=base||'{"action":"read"}';
 if public.starship_f6_history_v1(rd)->>'revision' is distinct from '0' then raise exception 'EMPTY READ FAILED';end if;
 for i in 1..6 loop
   select base||jsonb_build_object('action','write','performanceGeneration',0,'recordingF6',true,'expectedRevision',i-1,'operationId',format('00000000-0000-0000-0000-%s',lpad(i::text,12,'0')),'archive',archive) into wr from fixture_archive where rev=i;
   perform public.starship_f6_waypoints_v1(wr);
 end loop;
 conf:='{"confirmed":true,"conditions":{"homogeneousProfile":true,"phase":"CRUISE","regime":"MNOP","antiIce":"off","profile":"SELECTED_NOMINAL_CRUISE_1600_RPM","elapsedSeconds":500,"distanceNm":20,"zeroFuelWeightLb":11878,"startPressureAltitudeFt":26000,"endPressureAltitudeFt":26000,"meanIsaDeviationC":18,"meanAlongTrackWindKt":0},"uncertainty":{"fromFuelLb":5,"toFuelLb":5,"elapsedSeconds":1},"cruiseReplay":{"confirmed":true,"rpm":1600,"iceAccumulation":false,"representativeConstantConditions":true,"nominalPowerConfirmed":true,"pressureAltitudeFt":26000,"uncertainty":{"zeroFuelWeightLb":10,"pressureAltitudeFt":50,"isaDeviationC":1}}}';
 req:=base||jsonb_build_object('action','confirm','performanceGeneration',0,'recordingF6',true,'expectedSourceRevision',6,'expectedHistoryRevision',0,'operationId','10000000-0000-0000-0000-000000000001','route','MAIN','from',0,'to',2,'fromRevision',6,'toRevision',1,'confirmation',conf);
 result:=public.starship_f6_history_v1(req);
 if result->>'historyRevision' is distinct from '1' or result#>'{confirmations,0,confirmation}' is distinct from conf then raise exception 'CONFIRM FAILED';end if;
 if public.starship_f6_history_v1(req)->'idempotent' is distinct from 'true'::jsonb then raise exception 'RETRY FAILED';end if;
 if public.starship_f6_history_v1(rd||jsonb_build_object('secret',s3))->>'historyRevision' is distinct from '1' then raise exception 'PAIRED READ FAILED';end if;
 if public.starship_f6_history_v1(rd||jsonb_build_object('secret',s2))->>'historyRevision' is distinct from '0' then raise exception 'CROSS BOOK LEAK';end if;
 begin perform public.starship_f6_history_v1(req||'{"recordingF6":false}');raise exception 'OFF ACCEPTED';
 exception when others then if sqlerrm<>'F6 RECORDING OFF' then raise;end if;end;
 begin perform public.starship_f6_history_v1(req||'{"expectedHistoryRevision":1}');raise exception 'DIVERGENT RETRY ACCEPTED';
 exception when others then if sqlerrm<>'OPERATION ID ALREADY USED' then raise;end if;end;
 begin perform public.starship_f6_history_v1(req||'{"operationId":"10000000-0000-0000-0000-000000000002"}');raise exception 'STALE WRITE ACCEPTED';
 exception when others then if sqlerrm<>'HISTORICAL REVISION CONFLICT' then raise;end if;end;
 begin perform public.starship_f6_history_v1(req||jsonb_build_object('expectedHistoryRevision',1,'operationId','10000000-0000-0000-0000-000000000003','confirmation',conf||'{"factor":1.1}'));raise exception 'FACTOR ACCEPTED';
 exception when others then if sqlerrm<>'INVALID HISTORICAL CONFIRMATION' then raise;end if;end;
 for i in 7..9 loop
   select base||jsonb_build_object('action','write','performanceGeneration',0,'recordingF6',true,'expectedRevision',i-1,'operationId',format('00000000-0000-0000-0000-%s',lpad(i::text,12,'0')),'archive',archive) into wr from fixture_archive where rev=i;
   perform public.starship_f6_waypoints_v1(wr);
   if public.starship_f6_history_v1(rd)->'confirmations' is distinct from '[]'::jsonb then raise exception 'STALE CONFIRMATION ACTIVE %',i;end if;
 end loop;
 begin perform public.starship_f6_history_v1(req||'{"expectedSourceRevision":9,"expectedHistoryRevision":1,"operationId":"10000000-0000-0000-0000-000000000004"}');raise exception 'STALE INTERVAL ACCEPTED';
 exception when others then if sqlerrm<>'HISTORICAL INTERVAL STALE' then raise;end if;end;
 req:=req||'{"expectedSourceRevision":9,"expectedHistoryRevision":1,"fromRevision":8,"operationId":"10000000-0000-0000-0000-000000000005"}';
 if public.starship_f6_history_v1(req)->>'historyRevision' is distinct from '2' then raise exception 'RECONFIRM FAILED';end if;
 req:=(req-'confirmation')||'{"action":"clear","expectedHistoryRevision":2,"operationId":"10000000-0000-0000-0000-000000000006"}';
 result:=public.starship_f6_history_v1(req);
 if result->>'historyRevision' is distinct from '3' or result->'confirmations' is distinct from '[]'::jsonb then raise exception 'CLEAR FAILED';end if;
 result:=public.starship_f6_history_v1(base||'{"action":"audit","afterRevision":1}');
 if jsonb_array_length(result->'journal')<>2 then raise exception 'AUDIT FAILED';end if;
 perform public.starship_logbook_device(jsonb_build_object('action','master-reset','secret',s1,'generation',0));
 if public.starship_f6_history_v1(rd)->>'historyRevision' is distinct from '3' then raise exception 'F5 RESET DELETED HISTORY';end if;
 perform public.starship_logbook_device(jsonb_build_object('action','master-reset-all','secret',s1,'generation',1));
 if exists(select 1 from starship_private.f6_historical_confirmations where book=b1) then raise exception 'FULL RESET FAILED';end if;
 if public.starship_f6_history_v1(req)->'performanceReset' is distinct from 'true'::jsonb then raise exception 'STALE GENERATION ACCEPTED';end if;
 update starship_private.devices set revoked_at=now() where secret=sha256(convert_to(s3,'UTF8'));
 begin perform public.starship_f6_history_v1(rd||jsonb_build_object('secret',s3));raise exception 'REVOKED DEVICE ACCEPTED';
 exception when others then if sqlerrm<>'DEVICE NOT LINKED' then raise;end if;end;
 if has_table_privilege('anon','starship_private.f6_historical_confirmations','SELECT') or has_table_privilege('authenticated','starship_private.f6_historical_confirmations','INSERT') then raise exception 'DIRECT ACCESS GRANTED';end if;
 if not has_function_privilege('anon','public.starship_f6_history_v1(jsonb)','EXECUTE') then raise exception 'RPC GRANT MISSING';end if;
end;
$$;
rollback;
