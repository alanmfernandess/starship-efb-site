-- F6 phase evidence V2 candidate. Disposable database ONLY.
-- Preserve V1 migrations and journal; extend using a separate API version.
-- No factors, new tables, grants to private data, or inferred actual conditions.
create function starship_private.f6_validate_phase_confirmation(v jsonb) returns void
language plpgsql set search_path='' as $$
declare
 c jsonb:=v->'conditions'; e jsonb:=v->'phaseReplay'; u jsonb:=e->'uncertainty';
 ph text:=c->>'phase'; k text; allowed text[]; bounds text[];
 h0 numeric; h1 numeric;
begin
 if not starship_private.f6_keys(v,array['confirmed','conditions','uncertainty','phaseReplay'])
 then raise exception 'INVALID HISTORICAL PHASE CONFIRMATION';end if;
 -- Reuse validated V1 checks for base evidence, unchanged.
 perform starship_private.f6_validate_confirmation(v-'phaseReplay');
 if jsonb_typeof(e) is distinct from 'object'
   or e->>'version' is distinct from 'F6_PHASE_EVIDENCE_V1'
   or e->'confirmed' is distinct from 'true'::jsonb
   or e->'iceAccumulation' is distinct from 'false'::jsonb
 then raise exception 'INVALID HISTORICAL PHASE EVIDENCE';end if;
 h0:=(c->>'startPressureAltitudeFt')::numeric; h1:=(c->>'endPressureAltitudeFt')::numeric;
 allowed:=array['version','confirmed','iceAccumulation','uncertainty'];
 if ph in ('CLIMB_LEVEL_OFF','DESCENT_LEVEL_OFF') then
   allowed:=allowed||array['rpm','representativeConstantConditions','nominalPowerConfirmed','pressureAltitudeFt'];
   bounds:=array['zeroFuelWeightLb','pressureAltitudeFt','isaDeviationC'];
   if c->>'profile' is distinct from 'SELECTED_NOMINAL_CRUISE_1600_RPM'
      or e->'rpm' is distinct from '1600'::jsonb
      or e->'representativeConstantConditions' is distinct from 'true'::jsonb
      or e->'nominalPowerConfirmed' is distinct from 'true'::jsonb
      or e->'pressureAltitudeFt' is distinct from c->'startPressureAltitudeFt'
      or e->'pressureAltitudeFt' is distinct from c->'endPressureAltitudeFt'
   then raise exception 'INVALID HISTORICAL LEVEL OFF EVIDENCE';end if;
 elsif ph in ('CLIMB','STEP_CLIMB','DESCENT','STEP_DESCENT','ARRIVAL_FIX_DESCENT') then
   allowed:=allowed||array['uninterruptedProfile','cleanConfiguration'];
   bounds:=array['startPressureAltitudeFt','endPressureAltitudeFt'];
   if e->'uninterruptedProfile' is distinct from 'true'::jsonb
      or e->'cleanConfiguration' is distinct from 'true'::jsonb
   then raise exception 'INVALID HISTORICAL PHASE PROFILE';end if;
   if ph in ('CLIMB','STEP_CLIMB') then
     allowed:=allowed||array['rpm','ittC','chartSpeedScheduleConfirmed','fromOatC','toOatC','phaseStartFuelLb'];
     bounds:=bounds||array['zeroFuelWeightLb','fromOatC','toOatC'];
     if c->>'profile' is distinct from 'ITT_800_1600_RPM'
        or e->'rpm' is distinct from '1600'::jsonb or e->'ittC' is distinct from '800'::jsonb
        or e->'chartSpeedScheduleConfirmed' is distinct from 'true'::jsonb
        or not starship_private.f6_history_numeric(e,'fromOatC',false)
        or not starship_private.f6_history_numeric(e,'toOatC',false)
        or not starship_private.f6_history_numeric(e,'phaseStartFuelLb',true)
        or h0<0 or h1<=h0 or h1>41000 or h1<4000 or (h0>0 and h0<4000)
     then raise exception 'INVALID HISTORICAL CLIMB EVIDENCE';end if;
     if ph='CLIMB' then
       allowed:=allowed||array['seaLevelChartOriginConfirmed'];
       if e->'seaLevelChartOriginConfirmed' is distinct from 'true'::jsonb
       then raise exception 'INVALID HISTORICAL CLIMB ORIGIN';end if;
       if h0<>0 then bounds:=bounds||array['phaseStartFuelLb'];end if;
     else
       allowed:=allowed||array['experimentalStepScenarioConfirmed'];
       if h0<4000 or e->'experimentalStepScenarioConfirmed' is distinct from 'true'::jsonb
       then raise exception 'INVALID HISTORICAL STEP EVIDENCE';end if;
     end if;
   else
     allowed:=allowed||array['chartDescentProfileConfirmed'];
     if c->>'profile' is distinct from 'VMO_MINUS_25_CLEAN' or c->>'antiIce' is distinct from 'off'
        or e->'chartDescentProfileConfirmed' is distinct from 'true'::jsonb
        or h0<=h1 or h1<5000 or h0>39000
     then raise exception 'INVALID HISTORICAL DESCENT EVIDENCE';end if;
     if ph='STEP_DESCENT' then
       allowed:=allowed||array['experimentalStepScenarioConfirmed'];
       if e->'experimentalStepScenarioConfirmed' is distinct from 'true'::jsonb
       then raise exception 'INVALID HISTORICAL STEP EVIDENCE';end if;
     end if;
   end if;
 else raise exception 'INVALID HISTORICAL PHASE EVIDENCE';
 end if;
 if not starship_private.f6_keys(e,allowed) or not starship_private.f6_keys(u,bounds)
 then raise exception 'INVALID HISTORICAL PHASE FIELDS';end if;
 foreach k in array bounds loop
   if not starship_private.f6_history_numeric(u,k,false) or (u->>k)::numeric<0
   then raise exception 'INVALID HISTORICAL PHASE BOUNDS';end if;
 end loop;
end;
$$;
revoke all on function starship_private.f6_validate_phase_confirmation(jsonb) from public,anon,authenticated;

create function starship_private.f6_history_versioned(p jsonb, api_version integer) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare
 b uuid; g bigint; t text:=p->>'tail'; f text:=p->>'flight'; act text:=p->>'action';
 a starship_private.f6_waypoint_archives%rowtype;
 retry starship_private.f6_historical_confirmations%rowtype;
 h bytea; op uuid; rev bigint; fr integer; tr integer; frev bigint; trev bigint;
 k text:=p->>'route'; v jsonb:=p->'confirmation'; idem boolean:=false;
 cursor_rev bigint; out_rows jsonb;
begin
 if not starship_private.f6_keys(p,array['action','secret','tail','flight','performanceGeneration','recordingF6','expectedSourceRevision','expectedHistoryRevision','operationId','route','from','to','fromRevision','toRevision','confirmation','afterRevision'])
   or coalesce(p->>'secret','') !~ '^[a-f0-9]{64}$'
   or coalesce(t,'') !~ '^[A-Z0-9][A-Z0-9-]{0,15}$'
   or coalesce(f,'') !~ '^[0-9]{1,16}/[A-Z]{4}/[A-Z]{4}/[A-Z0-9][A-Z0-9-]{0,15}$'
   or split_part(f,'/',4) is distinct from t or coalesce(act,'') not in ('read','confirm','clear','audit')
   or octet_length(p::text)>16384 then raise exception 'INVALID HISTORICAL REQUEST';end if;
 select d.book into b from starship_private.devices d where d.secret=sha256(convert_to(p->>'secret','UTF8')) and d.revoked_at is null;
 if b is null then raise exception 'DEVICE NOT LINKED';end if;
 perform pg_advisory_xact_lock(hashtextextended(b::text,0));
 if not exists(select 1 from starship_private.devices d where d.book=b and d.secret=sha256(convert_to(p->>'secret','UTF8')) and d.revoked_at is null) then raise exception 'DEVICE REVOKED';end if;
 select performance_generation into g from starship_private.books where id=b;
 select * into a from starship_private.f6_waypoint_archives s where s.book=b and s.tail=t and s.flight=f and s.generation=g;
 select coalesce(max(j.revision),0) into rev from starship_private.f6_historical_confirmations j where j.book=b and j.tail=t and j.flight=f and j.generation=g;
 -- V1 must fail closed for a flight containing any V2 evidence in the current
 -- generation, including superseded/cleared intervals. Check under the same
 -- book lock as writes and before returning any journal or receipt.
 if api_version=1 and ((v?'phaseReplay') or exists(
   select 1 from starship_private.f6_historical_confirmations j
   where j.book=b and j.tail=t and j.flight=f and j.generation=g and j.confirmation?'phaseReplay'))
 then raise exception 'HISTORICAL CLIENT UPDATE REQUIRED';end if;
 if act='audit' then
   if not starship_private.f6_keys(p,array['action','secret','tail','flight','afterRevision']) or jsonb_typeof(p->'afterRevision') is distinct from 'number' or coalesce(p->>'afterRevision','') !~ '^[0-9]{1,9}$' then raise exception 'INVALID HISTORICAL CURSOR';end if;
   cursor_rev:=(p->>'afterRevision')::bigint;
   select coalesce(jsonb_agg(to_jsonb(q) order by q.revision),'[]'::jsonb) into out_rows from
     (select j.revision,j.source_revision,j.route,j.from_seq,j.to_seq,j.from_revision,j.to_revision,j.confirmation,j.received_at
      from starship_private.f6_historical_confirmations j where j.book=b and j.tail=t and j.flight=f and j.generation=g and j.revision>cursor_rev order by j.revision limit 100) q;
   return jsonb_build_object('book',b,'performanceGeneration',g,'historyRevision',rev,'journal',out_rows);
 end if;
 if act='read' then
   if not starship_private.f6_keys(p,array['action','secret','tail','flight']) then raise exception 'INVALID HISTORICAL READ';end if;
 else
   if jsonb_typeof(p->'performanceGeneration') is distinct from 'number' or p->>'performanceGeneration' is distinct from g::text then
     return jsonb_build_object('performanceReset',true,'performanceGeneration',g);
   end if;
   if p->'recordingF6' is distinct from 'true'::jsonb then raise exception 'F6 RECORDING OFF';end if;
   if not starship_private.f6_keys(p,array['action','secret','tail','flight','performanceGeneration','recordingF6','expectedSourceRevision','expectedHistoryRevision','operationId','route','from','to','fromRevision','toRevision','confirmation'])
     or coalesce(k,'') not in ('MAIN','ALTERNATE')
     or coalesce(p->>'operationId','') !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
     or exists(select 1 from unnest(array['expectedSourceRevision','expectedHistoryRevision','from','to','fromRevision','toRevision']) x
       where jsonb_typeof(p->x) is distinct from 'number' or coalesce(p->>x,'') !~ '^[0-9]{1,9}$')
   then raise exception 'INVALID HISTORICAL MUTATION';end if;
   op:=(p->>'operationId')::uuid; h:=sha256(convert_to((p-'secret')::text,'UTF8'));
   select * into retry from starship_private.f6_historical_confirmations j where j.book=b and j.operation_id=op;
   if found then
     if retry.request_hash is distinct from h or retry.tail is distinct from t or retry.flight is distinct from f then raise exception 'OPERATION ID ALREADY USED';end if;
     idem:=true;
   else
     if a.revision is null or a.revision is distinct from (p->>'expectedSourceRevision')::bigint or rev<>(p->>'expectedHistoryRevision')::bigint then raise exception 'HISTORICAL REVISION CONFLICT';end if;
     fr:=(p->>'from')::integer;tr:=(p->>'to')::integer;frev:=(p->>'fromRevision')::bigint;trev:=(p->>'toRevision')::bigint;
     if not exists(select 1 from starship_private.f6_historical_pairs(a.archive) z where z.route=k and z.from_seq=fr and z.to_seq=tr and z.from_revision=frev and z.to_revision=trev) then raise exception 'HISTORICAL INTERVAL STALE';end if;
     if act='confirm' then
       if api_version=2 and v?'phaseReplay' then perform starship_private.f6_validate_phase_confirmation(v);
       else perform starship_private.f6_validate_confirmation(v);end if;
     elsif p?'confirmation' then raise exception 'INVALID HISTORICAL CLEAR';end if;
     if rev>=16384 then raise exception 'HISTORICAL JOURNAL LIMIT';end if;
     insert into starship_private.f6_historical_confirmations(book,tail,flight,generation,revision,source_revision,route,from_seq,to_seq,from_revision,to_revision,operation_id,request_hash,confirmation)
      values(b,t,f,g,rev+1,a.revision,k,fr,tr,frev,trev,op,h,v);
     rev:=rev+1;
   end if;
 end if;
 -- Latest event per current interval; a clear is a tombstone, not deletion.
 select coalesce(jsonb_agg(to_jsonb(q) order by q.route,q.from_seq),'[]'::jsonb) into out_rows
 from (select z.route,z.from_seq,z.to_seq,z.from_revision,z.to_revision,j.revision,j.confirmation
   from starship_private.f6_historical_pairs(a.archive) z
   join lateral (select c.revision,c.confirmation from starship_private.f6_historical_confirmations c
     where c.book=b and c.tail=t and c.flight=f and c.generation=g
       and c.route=z.route and c.from_seq=z.from_seq and c.to_seq=z.to_seq and c.from_revision=z.from_revision and c.to_revision=z.to_revision
     order by c.revision desc limit 1) j on j.confirmation is not null) q;
 return jsonb_build_object('book',b,'performanceGeneration',g,'revision',coalesce(a.revision,0),'archive',a.archive,
   'historyRevision',rev,'confirmations',out_rows,'saved',act in ('confirm','clear'),'idempotent',idem);
end;
$$;
revoke all on function starship_private.f6_history_versioned(jsonb,integer) from public,anon,authenticated;
-- Public entry points use fixed API versions; private helper runs with the
-- effective privilege of its definer wrapper, never directly for clients.
create or replace function public.starship_f6_history_v1(p jsonb) returns jsonb
language sql security definer set search_path='' as $$
 select starship_private.f6_history_versioned(p,1)
$$;
revoke all on function public.starship_f6_history_v1(jsonb) from public,anon,authenticated;
grant execute on function public.starship_f6_history_v1(jsonb) to anon,authenticated;
create function public.starship_f6_history_v2(p jsonb) returns jsonb
language sql security definer set search_path='' as $$
 select starship_private.f6_history_versioned(p,2)||jsonb_build_object('historyContractVersion',2)
$$;
revoke all on function public.starship_f6_history_v2(jsonb) from public,anon,authenticated;
grant execute on function public.starship_f6_history_v2(jsonb) to anon,authenticated;
