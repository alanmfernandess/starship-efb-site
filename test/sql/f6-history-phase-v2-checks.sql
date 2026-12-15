-- Disposable PostgreSQL fixture only. V1 regression runs separately in same CI.
begin;
do $$
declare
 b1 uuid:='11111111-1111-1111-1111-111111111111'; b2 uuid:='22222222-2222-2222-2222-222222222222';
 s1 text:=repeat('a',64);s2 text:=repeat('b',64);s3 text:=repeat('c',64);
 base jsonb; wr jsonb; rd jsonb; req jsonb; conf jsonb; legacy jsonb; lev jsonb; clb jsonb; x jsonb; bad jsonb;
 i integer;
begin
 insert into starship_private.books(id) values(b1),(b2);
 insert into starship_private.devices(book,secret) values(b1,sha256(convert_to(s1,'UTF8'))),(b1,sha256(convert_to(s3,'UTF8'))),(b2,sha256(convert_to(s2,'UTF8')));
 base:=jsonb_build_object('secret',s1,'tail','N123TEST','flight','1800000000/SBGL/SBGR/N123TEST');
 rd:=base||'{"action":"read"}';
 if public.starship_f6_history_v2(rd)->>'historyContractVersion' is distinct from '2' then raise exception 'VERSION MISSING';end if;
 for i in 1..6 loop
   select base||jsonb_build_object('action','write','performanceGeneration',0,'recordingF6',true,'expectedRevision',i-1,'operationId',format('00000000-0000-0000-0000-%s',lpad(i::text,12,'0')),'archive',archive) into wr from fixture_archive where rev=i;
   perform public.starship_f6_waypoints_v1(wr);
 end loop;
 conf:='{"confirmed":true,"conditions":{"homogeneousProfile":true,"phase":"DESCENT","regime":"NOT_APPLICABLE","antiIce":"off","profile":"VMO_MINUS_25_CLEAN","elapsedSeconds":500,"distanceNm":20,"zeroFuelWeightLb":11878,"startPressureAltitudeFt":26000,"endPressureAltitudeFt":12000,"meanIsaDeviationC":18,"meanAlongTrackWindKt":0},"uncertainty":{"fromFuelLb":5,"toFuelLb":5,"elapsedSeconds":1},"phaseReplay":{"version":"F6_PHASE_EVIDENCE_V1","confirmed":true,"iceAccumulation":false,"cleanConfiguration":true,"uninterruptedProfile":true,"chartDescentProfileConfirmed":true,"uncertainty":{"startPressureAltitudeFt":50,"endPressureAltitudeFt":50}}}';
 legacy:=conf-'phaseReplay';
 req:=base||jsonb_build_object('action','confirm','performanceGeneration',0,'recordingF6',true,'expectedSourceRevision',6,'expectedHistoryRevision',0,'operationId','20000000-0000-0000-0000-000000000001','route','MAIN','from',0,'to',2,'fromRevision',6,'toRevision',1,'confirmation',legacy);
 if public.starship_f6_history_v1(req)->>'historyRevision' is distinct from '1' then raise exception 'LEGACY WRITE FAILED';end if;
 if public.starship_f6_history_v2(rd)#>'{confirmations,0,confirmation}' is distinct from legacy then raise exception 'LEGACY READ THROUGH V2 FAILED';end if;
 req:=req||jsonb_build_object('expectedHistoryRevision',1,'operationId','20000000-0000-0000-0000-000000000002','confirmation',conf);
 begin perform public.starship_f6_history_v1(req);raise exception 'V1 ACCEPTED V2 PAYLOAD';
 exception when others then if sqlerrm<>'HISTORICAL CLIENT UPDATE REQUIRED' then raise;end if;end;
 for bad in select value from jsonb_array_elements(jsonb_build_array(
   jsonb_set(conf,'{phaseReplay,version}','"unknown"'),
   jsonb_set(conf,'{phaseReplay,uncertainty,endPressureAltitudeFt}','-1'),
   conf#-'{phaseReplay,uncertainty,endPressureAltitudeFt}',
   jsonb_set(conf,'{phaseReplay,iceAccumulation}','true'),
   jsonb_set(conf,'{conditions,endPressureAltitudeFt}','4500'),
   jsonb_set(conf,'{phaseReplay,factor}','1.1'),
   jsonb_set(conf,'{phaseReplay,uninterruptedProfile}','false'),
   conf||'{"cruiseReplay":{}}'
 )) loop
   begin perform public.starship_f6_history_v2(req||jsonb_build_object('confirmation',bad));raise exception 'INVALID PHASE ACCEPTED';
   exception when others then if sqlerrm not like 'INVALID HISTORICAL %' then raise;end if;end;
 end loop;
 if public.starship_f6_history_v2(rd)->>'historyRevision' is distinct from '1' then raise exception 'INVALID WRITE MUTATED JOURNAL';end if;
 x:=public.starship_f6_history_v2(req);
 if x->>'historyRevision' is distinct from '2' or x#>'{confirmations,0,confirmation}' is distinct from conf then raise exception 'V2 WRITE FAILED';end if;
 if public.starship_f6_history_v2(req)->'idempotent' is distinct from 'true'::jsonb then raise exception 'V2 RETRY FAILED';end if;
 if public.starship_f6_history_v2(rd||jsonb_build_object('secret',s3))#>'{confirmations,0,confirmation}' is distinct from conf then raise exception 'PAIRED READ FAILED';end if;
 if public.starship_f6_history_v2(rd||jsonb_build_object('secret',s2))->>'historyRevision' is distinct from '0' then raise exception 'CROSS BOOK LEAK';end if;
 for bad in select value from jsonb_array_elements(jsonb_build_array(rd,base||'{"action":"audit","afterRevision":0}',
    (req-'confirmation')||'{"action":"clear","expectedHistoryRevision":2,"operationId":"20000000-0000-0000-0000-000000000003"}')) loop
   begin perform public.starship_f6_history_v1(bad);raise exception 'V1 ACCESS AFTER V2 ACCEPTED';
   exception when others then if sqlerrm<>'HISTORICAL CLIENT UPDATE REQUIRED' then raise;end if;end;
 end loop;
 -- Exercise alternative structural evidence profiles without inventing actual endpoints.
 lev:=jsonb_set(jsonb_set(jsonb_set(jsonb_set(conf,'{conditions,phase}','"DESCENT_LEVEL_OFF"'),'{conditions,regime}','"RCP"'),
    '{conditions,profile}','"SELECTED_NOMINAL_CRUISE_1600_RPM"'),'{conditions,endPressureAltitudeFt}','26000');
 lev:=jsonb_set(lev,'{phaseReplay}','{"version":"F6_PHASE_EVIDENCE_V1","confirmed":true,"iceAccumulation":false,"rpm":1600,"representativeConstantConditions":true,"nominalPowerConfirmed":true,"pressureAltitudeFt":26000,"uncertainty":{"zeroFuelWeightLb":10,"pressureAltitudeFt":50,"isaDeviationC":1}}');
 perform starship_private.f6_validate_phase_confirmation(lev);
 clb:=jsonb_set(jsonb_set(jsonb_set(jsonb_set(conf,'{conditions,phase}','"CLIMB"'),'{conditions,profile}','"ITT_800_1600_RPM"'),'{conditions,startPressureAltitudeFt}','0'),'{conditions,endPressureAltitudeFt}','26000');
 clb:=jsonb_set(clb,'{phaseReplay}','{"version":"F6_PHASE_EVIDENCE_V1","confirmed":true,"iceAccumulation":false,"cleanConfiguration":true,"uninterruptedProfile":true,"rpm":1600,"ittC":800,"chartSpeedScheduleConfirmed":true,"fromOatC":15,"toOatC":-20,"phaseStartFuelLb":2400,"seaLevelChartOriginConfirmed":true,"uncertainty":{"startPressureAltitudeFt":0,"endPressureAltitudeFt":50,"zeroFuelWeightLb":10,"fromOatC":1,"toOatC":1}}');
 perform starship_private.f6_validate_phase_confirmation(clb);
 begin perform starship_private.f6_validate_phase_confirmation(jsonb_set(clb,'{conditions,startPressureAltitudeFt}','12000'));raise exception 'MISSING ORIGIN BOUND ACCEPTED';
 exception when others then if sqlerrm<>'INVALID HISTORICAL PHASE BOUNDS' then raise;end if;end;
 req:=(req-'confirmation')||'{"action":"clear","expectedHistoryRevision":2,"operationId":"20000000-0000-0000-0000-000000000003"}';
 x:=public.starship_f6_history_v2(req);
 if x->>'historyRevision' is distinct from '3' or x->'confirmations' is distinct from '[]'::jsonb then raise exception 'V2 CLEAR FAILED';end if;
 begin perform public.starship_f6_history_v1(rd);raise exception 'V1 ACCESS AFTER CLEAR ACCEPTED';
 exception when others then if sqlerrm<>'HISTORICAL CLIENT UPDATE REQUIRED' then raise;end if;end;
 if jsonb_array_length(public.starship_f6_history_v2(base||'{"action":"audit","afterRevision":0}')->'journal')<>3 then raise exception 'V2 AUDIT FAILED';end if;
 perform public.starship_logbook_device(jsonb_build_object('action','master-reset-all','secret',s1,'generation',0));
 if exists(select 1 from starship_private.f6_historical_confirmations where book=b1) then raise exception 'V2 RESET FAILED';end if;
 if public.starship_f6_history_v1(rd)->>'historyRevision' is distinct from '0' then raise exception 'V1 NOT RESTORED AFTER RESET';end if;
 if public.starship_f6_history_v2(req)->'performanceReset' is distinct from 'true'::jsonb then raise exception 'V2 STALE GENERATION ACCEPTED';end if;
 update starship_private.devices set revoked_at=now() where secret=sha256(convert_to(s3,'UTF8'));
 begin perform public.starship_f6_history_v2(rd||jsonb_build_object('secret',s3));raise exception 'REVOKED DEVICE ACCEPTED';
 exception when others then if sqlerrm<>'DEVICE NOT LINKED' then raise;end if;end;
 if has_function_privilege('anon','starship_private.f6_history_versioned(jsonb,integer)','EXECUTE')
   or has_function_privilege('authenticated','starship_private.f6_validate_phase_confirmation(jsonb)','EXECUTE')
   or has_table_privilege('anon','starship_private.f6_historical_confirmations','SELECT')
 then raise exception 'PRIVATE ACCESS GRANTED';end if;
 if not has_function_privilege('anon','public.starship_f6_history_v2(jsonb)','EXECUTE') then raise exception 'V2 RPC GRANT MISSING';end if;
end;
$$;
rollback;
