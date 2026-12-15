-- Run after schema, candidate, and generated fixture_archive in SAME psql session.
begin;
do $$
declare
  b1 uuid:='11111111-1111-1111-1111-111111111111'; b2 uuid:='22222222-2222-2222-2222-222222222222';
  secret1 text:=repeat('a',64);secret2 text:=repeat('b',64);secret3 text:=repeat('c',64);
  req jsonb; original jsonb; result jsonb; a jsonb; i integer;
  read_req jsonb;
begin
  insert into starship_private.books(id) values(b1),(b2);
  insert into starship_private.devices(book,secret) values(b1,sha256(convert_to(secret1,'UTF8'))),(b1,sha256(convert_to(secret3,'UTF8'))),(b2,sha256(convert_to(secret2,'UTF8')));
  read_req:=jsonb_build_object('action','read','secret',secret1,'tail','N123TEST','flight','1800000000/SBGL/SBGR/N123TEST');
  if public.starship_f6_waypoints_v1(read_req)->>'revision'<>'0' then raise exception 'EMPTY READ FAILED';end if;
  for i in 1..5 loop
    select archive into a from fixture_archive where rev=i;
    req:=read_req||jsonb_build_object('action','write','performanceGeneration',0,'recordingF6',true,'expectedRevision',i-1,
      'operationId',format('00000000-0000-0000-0000-%s',lpad(i::text,12,'0')),'archive',a);
    if i=1 then original:=req;end if;
    result:=public.starship_f6_waypoints_v1(req);
    if result->>'revision' is distinct from i::text or result->'archive' is distinct from a then raise exception 'SAVE FAILED %',i;end if;
  end loop;
  if public.starship_f6_waypoints_v1(original)->'idempotent' is distinct from 'true'::jsonb then raise exception 'RETRY FAILED';end if;
  if public.starship_f6_waypoints_v1(read_req||jsonb_build_object('secret',secret3))->>'revision'<>'5' then raise exception 'PAIRED READ FAILED';end if;
  if public.starship_f6_waypoints_v1(read_req||jsonb_build_object('secret',secret2))->>'revision'<>'0' then raise exception 'CROSS BOOK LEAK';end if;
  begin
    perform public.starship_f6_waypoints_v1(original||jsonb_build_object('operationId','00000000-0000-0000-0000-000000000099'));
    raise exception 'STALE WRITE ACCEPTED';
  exception when others then if sqlerrm<>'WAYPOINT REVISION CONFLICT' then raise;end if;end;
  begin
    perform public.starship_f6_waypoints_v1(original||jsonb_build_object('expectedRevision',5));
    raise exception 'DIVERGENT RETRY ACCEPTED';
  exception when others then if sqlerrm<>'OPERATION ID ALREADY USED' then raise;end if;end;
  begin
    perform public.starship_f6_waypoints_v1(original||jsonb_build_object('recordingF6',false));
    raise exception 'DISABLED WRITE ACCEPTED';
  exception when others then if sqlerrm<>'F6 RECORDING OFF' then raise;end if;end;
  if (select count(*) from starship_private.f6_waypoint_mutations where book=b1)<>5 then raise exception 'AUDIT FAILED';end if;
  if not exists(select 1 from starship_private.f6_waypoint_mutations where book=b1 and revision=4 and before_value='850.25'::jsonb and after_value='840.125'::jsonb) then raise exception 'CORRECTION AUDIT FAILED';end if;
  -- Only the synthetic book's records are reset. Preserve independent book.
  perform public.starship_f6_waypoints_v1(original||jsonb_build_object('secret',secret2));
  perform public.starship_logbook_device(jsonb_build_object('action','master-reset','secret',secret1,'generation',0));
  if public.starship_f6_waypoints_v1(read_req)->>'revision'<>'5' then raise exception 'F5 RESET DELETED F6';end if;
  perform public.starship_logbook_device(jsonb_build_object('action','master-reset-all','secret',secret1,'generation',1));
  if public.starship_f6_waypoints_v1(read_req)->>'revision'<>'0' or exists(select 1 from starship_private.f6_waypoint_mutations where book=b1) then raise exception 'FULL RESET FAILED';end if;
  if public.starship_f6_waypoints_v1(original)->'performanceReset' is distinct from 'true'::jsonb then raise exception 'STALE GENERATION ACCEPTED';end if;
  if public.starship_f6_waypoints_v1(read_req||jsonb_build_object('secret',secret2))->>'revision'<>'1' then raise exception 'RESET CROSSED BOOK';end if;
  update starship_private.devices set revoked_at=now() where secret=sha256(convert_to(secret3,'UTF8'));
  begin
    perform public.starship_f6_waypoints_v1(read_req||jsonb_build_object('secret',secret3));
    raise exception 'REVOKED DEVICE ACCEPTED';
  exception when others then if sqlerrm<>'DEVICE NOT LINKED' then raise;end if;end;
  if has_table_privilege('anon','starship_private.f6_waypoint_archives','SELECT') or has_table_privilege('authenticated','starship_private.f6_waypoint_mutations','INSERT') then raise exception 'DIRECT ACCESS GRANTED';end if;
  if not has_function_privilege('anon','public.starship_f6_waypoints_v1(jsonb)','EXECUTE') then raise exception 'RPC GRANT MISSING';end if;
end;
$$;
rollback;
