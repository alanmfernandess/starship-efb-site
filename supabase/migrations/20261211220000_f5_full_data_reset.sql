-- Independent epoch for full F5/F6 reset; applying this migration does not delete data.
alter table starship_private.books add column performance_generation bigint not null default 0;

create or replace function public.starship_logbook_device(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  operation text := p->>'action';
  secret text := p->>'secret';
  fingerprint bytea;
  v_recovery bytea;
  device starship_private.devices%rowtype;
  pairing starship_private.pairings%rowtype;
  target_book uuid;
  legacy uuid := auth.uid();
  v_code text;
  v_challenge text;
  result jsonb;
  log_generation bigint;
  perf_generation bigint;
begin
  if secret is null or secret !~ '^[a-f0-9]{64}$' then raise exception 'INVALID DEVICE KEY'; end if;
  fingerprint := sha256(convert_to(secret,'UTF8'));
  if operation in ('create','recover') then
    if coalesce(p->>'recovery','') !~ '^[a-f0-9]{64}$' then raise exception 'INVALID RECOVERY KEY'; end if;
    v_recovery := sha256(convert_to(p->>'recovery','UTF8'));
  end if;

  select d.* into device from starship_private.devices d where d.secret = fingerprint;
  if device.revoked_at is not null then raise exception 'DEVICE REVOKED'; end if;
  if device.id is null then
    if operation = 'create' then
      if p->>'legacy' = 'true' and legacy is null then raise exception 'SIGN IN TO IMPORT LEGACY HISTORY'; end if;
      if p->>'legacy' is distinct from 'true' then legacy := null; end if;
      insert into starship_private.books (recovery,legacy_owner) values (v_recovery,legacy)
        on conflict (legacy_owner) do nothing returning id into target_book;
      if target_book is null then raise exception 'LEGACY HISTORY ALREADY LINKED'; end if;
      insert into starship_private.devices (book,secret) values (target_book,fingerprint) returning * into device;
      if legacy is not null then
        insert into starship_private.changes(book,change_id,report_key,payload)
          select target_book,c.change_id,c.report_key,c.payload from public.starship_logbook_changes c
          where c.owner_id=legacy order by c.sequence;
      end if;
    elsif operation = 'recover' then
      select b.id into target_book from starship_private.books b where b.recovery = v_recovery;
      if target_book is null then raise exception 'INVALID RECOVERY KEY'; end if;
      perform pg_advisory_xact_lock(hashtextextended(target_book::text,0));
      if p->>'legacy' = 'true' and (legacy is null or not exists (
        select 1 from starship_private.books b where b.id=target_book and b.legacy_owner=legacy
      )) then raise exception 'LEGACY ACCOUNT MISMATCH'; end if;
      insert into starship_private.devices (book,secret) values (target_book,fingerprint) returning * into device;
    elsif operation = 'claim' then
      if coalesce(p->>'code','') !~ '^[0-9]{8}$' then raise exception 'INVALID PAIRING CODE'; end if;
      select s.* into pairing from starship_private.pairings s
        where s.code=p->>'code' and s.expires_at>now() for update;
      if pairing.code is null then raise exception 'INVALID OR EXPIRED PAIRING CODE'; end if;
      if pairing.candidate is not null and pairing.candidate <> fingerprint then
        raise exception 'CODE ALREADY REQUESTED';
      end if;
      if p->>'legacy' = 'true' and legacy is null then raise exception 'SIGN IN TO LINK LEGACY DEVICE'; end if;
      v_challenge := coalesce(pairing.challenge, upper(substr(replace(gen_random_uuid()::text,'-',''),1,8)));
      update starship_private.pairings s set candidate=fingerprint, challenge=v_challenge,
          candidate_legacy=case when p->>'legacy' = 'true' then legacy end
        where s.code=pairing.code;
      return jsonb_build_object('challenge',v_challenge,'expires',pairing.expires_at);
    else
      raise exception 'DEVICE NOT LINKED';
    end if;
  end if;

  -- Serialize mutations and reads per book so a cursor cannot pass a concurrent write.
  perform pg_advisory_xact_lock(hashtextextended(device.book::text,0));
  if exists (select 1 from starship_private.devices d where d.id=device.id and d.revoked_at is not null) then
    raise exception 'DEVICE REVOKED';
  end if;
  select b.log_generation,b.performance_generation into log_generation,perf_generation from starship_private.books b where b.id=device.book;
  if operation in ('master-reset','master-reset-all') then
    -- Explicit generation fencing makes an old confirmation or replay harmless.
    if (operation='master-reset-all' or p ? 'generation') and p->>'generation' is distinct from log_generation::text then
      raise exception 'RESET CONFIRMATION STALE';
    end if;
    if operation='master-reset-all' then
      update starship_private.books b set performance_generation=b.performance_generation+1
        where b.id=device.book returning b.performance_generation into perf_generation;
      delete from starship_private.performance_samples s where s.book=device.book;
      delete from starship_private.performance_flights f where f.book=device.book;
      delete from starship_private.performance_factors f where f.book=device.book;
      delete from starship_private.performance_factor_resets r where r.book=device.book;
    end if;
    update starship_private.books b set log_generation=b.log_generation+1 where b.id=device.book
      returning b.log_generation into log_generation;
    delete from starship_private.changes c where c.book=device.book;
    delete from public.starship_logbook_changes c using starship_private.books b
      where b.id=device.book and c.owner_id=b.legacy_owner;
    return jsonb_build_object('book',device.book,'generation',log_generation,'performanceGeneration',perf_generation,'reset',true);
  elsif operation = 'master-unlink' then
    delete from starship_private.pairings s using starship_private.devices d
      where d.book=device.book and d.id=s.source;
    update starship_private.devices d set revoked_at=now() where d.book=device.book and d.revoked_at is null;
    return jsonb_build_object('book',device.book,'unlinked',true);
  elsif operation = 'generate' then
    delete from starship_private.pairings s where s.source=device.id or s.expires_at<=now();
    loop
      v_code := lpad(((('x'||substr(replace(gen_random_uuid()::text,'-',''),1,12))::bit(48)::bigint) % 100000000)::text,8,'0');
      insert into starship_private.pairings (code,source,expires_at) values (v_code,device.id,now()+interval '5 minutes')
        on conflict do nothing;
      exit when found;
    end loop;
  elsif operation in ('approve','deny') then
    select s.* into pairing from starship_private.pairings s where s.source=device.id and s.expires_at>now() for update;
    if pairing.candidate is null or pairing.challenge is distinct from p->>'challenge' then
      raise exception 'PAIRING REQUEST EXPIRED';
    end if;
    if operation='approve' then
      if pairing.candidate_legacy is not null and not exists (
        select 1 from starship_private.books b where b.id=device.book and b.legacy_owner=pairing.candidate_legacy
      ) then raise exception 'LEGACY ACCOUNT MISMATCH'; end if;
      insert into starship_private.devices(book,secret) values (device.book,pairing.candidate);
    end if;
    delete from starship_private.pairings s where s.source=device.id;
  elsif operation = 'revoke' then
    update starship_private.devices d set revoked_at=now() where d.book=device.book and d.id<>device.id
      and d.id::text=p->>'device' and d.revoked_at is null;
    delete from starship_private.pairings s using starship_private.devices d where d.id=s.source and d.revoked_at is not null;
  elsif operation = 'sync' then
    if p->>'generation' is null and log_generation<>0 then raise exception 'LOGBOOK RESET RELOAD EFB'; end if;
    if coalesce(p->>'generation','0') is distinct from log_generation::text then
      return jsonb_build_object('book',device.book,'generation',log_generation,'performanceGeneration',perf_generation,'reset',true,'rows','[]'::jsonb);
    end if;
    if jsonb_typeof(p->'changes') is distinct from 'array' or jsonb_array_length(p->'changes')>25 then
      raise exception 'INVALID SYNC BATCH';
    end if;
    insert into starship_private.changes(book,change_id,report_key,payload)
      select device.book,c.change_id,c.report_key,c.payload
      from jsonb_to_recordset(p->'changes') as c(change_id uuid,report_key uuid,payload jsonb)
      on conflict do nothing;
    select coalesce(jsonb_agg(to_jsonb(rows) order by rows.sequence),'[]'::jsonb) into result
      from (select c.sequence,c.payload from starship_private.changes c
        where c.book=device.book and c.sequence>coalesce((p->>'cursor')::bigint,0) order by c.sequence limit 100) rows;
    return jsonb_build_object('book',device.book,'generation',log_generation,'performanceGeneration',perf_generation,'rows',result);
  elsif operation not in ('create','recover','claim','status') then
    raise exception 'INVALID ACTION';
  end if;

  select s.* into pairing from starship_private.pairings s where s.source=device.id and s.expires_at>now();
  return jsonb_build_object('book',device.book,'generation',log_generation,'performanceGeneration',perf_generation,'code',pairing.code,'challenge',pairing.challenge,
    'expires',pairing.expires_at,'devices',(select coalesce(jsonb_agg(jsonb_build_object(
      'id',d.id,'created',d.created_at,'current',d.id=device.id) order by d.created_at),'[]'::jsonb)
      from starship_private.devices d where d.book=device.book and d.revoked_at is null));
end;
$$;
revoke all on function public.starship_logbook_device(jsonb) from public;
grant execute on function public.starship_logbook_device(jsonb) to anon, authenticated;

create or replace function public.starship_aircraft_performance(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_book uuid;
  v_tail text := p->>'tail';
  v_action text := p->>'action';
  v_factor numeric;
  v_offset integer := coalesce((p->>'offset')::integer,0);
  v_revision bigint;
  v_rows jsonb;
  v_flight text := p->>'flight';
  v_stage text := p->>'stage';
  v_clock integer;
  v_fuel numeric;
  v_off_clock integer;
  v_elapsed integer;
  v_points jsonb;
  v_prev text;
  v_start integer;
  v_end integer;
  v_key text;
  v_next jsonb;
  v_previous_elapsed integer;
  v_previous_fuel numeric;
  v_generation bigint;
begin
  if coalesce(p->>'secret','') !~ '^[a-f0-9]{64}$' or coalesce(v_tail,'') !~ '^[A-Z0-9][A-Z0-9-]{0,15}$'
      or v_offset < 0 then raise exception 'INVALID PERFORMANCE REQUEST'; end if;
  select d.book into v_book from starship_private.devices d
    where d.secret=sha256(convert_to(p->>'secret','UTF8')) and d.revoked_at is null;
  if v_book is null then raise exception 'DEVICE NOT LINKED'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_book::text,0));
  if not exists (select 1 from starship_private.devices d where d.book=v_book and
      d.secret=sha256(convert_to(p->>'secret','UTF8')) and d.revoked_at is null) then
    raise exception 'DEVICE REVOKED';
  end if;
  select b.performance_generation into v_generation from starship_private.books b where b.id=v_book;
  -- Before the first full reset, unchanged older clients remain compatible.
  -- After a full reset, reject all stale writes under the same per-book lock.
  if v_action in ('phase-set','phase-correct','save','factor','factor-master-reset')
    and coalesce(p->>'performanceGeneration','0') is distinct from v_generation::text then
    if not (p ? 'performanceGeneration') then raise exception 'PERFORMANCE RESET RELOAD EFB'; end if;
    return jsonb_build_object('performanceReset',true,'performanceGeneration',v_generation);
  end if;
  if v_action = 'aircraft-list' then
    return jsonb_build_object('performanceGeneration',v_generation,'tails',(select coalesce(jsonb_agg(t.tail order by t.tail),'[]'::jsonb) from (
      select f.tail from starship_private.performance_flights f where f.book=v_book
      union select s.tail from starship_private.performance_samples s where s.book=v_book
      union select f.tail from starship_private.performance_factors f where f.book=v_book
      union select r.tail from starship_private.performance_factor_resets r where r.book=v_book
    ) t));
  end if;
  select f.percent,f.revision into v_factor,v_revision from starship_private.performance_factors f
    where f.book=v_book and f.tail=v_tail order by f.revision desc limit 1;
  if v_revision is null then
    select r.revision into v_revision from starship_private.performance_factor_resets r
      where r.book=v_book and r.tail=v_tail;
  end if;
  if v_action = 'aircraft-flights' then
    return jsonb_build_object('performanceGeneration',v_generation,'factor',coalesce(v_factor,0),'flights',(select coalesce(jsonb_agg(to_jsonb(f) order by f.flight desc),'[]'::jsonb) from (
      select v.flight,v.points,v.reference from starship_private.performance_flights v
      where v.book=v_book and v.tail=v_tail order by v.flight desc limit 100 offset v_offset
    ) f));
  end if;
  if v_action = 'factor-master-reset' then
    delete from starship_private.performance_factors f where f.book=v_book and f.tail=v_tail;
    if found then
      -- Advance the same revision sequence so a factor edit from another device cannot undo the reset.
      v_revision := nextval(pg_get_serial_sequence('starship_private.performance_factors','revision')::regclass);
      insert into starship_private.performance_factor_resets(book,tail,revision)
        values (v_book,v_tail,v_revision)
        on conflict (book,tail) do update set revision=excluded.revision;
    end if;
    v_factor := 0;
  end if;
  if v_action in ('phase-read','phase-set','phase-correct','save') then
    if v_action = 'save' then v_flight := p#>>'{sample,flight}'; end if;
    if coalesce(v_flight,'') !~ '^[0-9]{1,16}/[A-Z]{4}/[A-Z]{4}/[A-Z0-9][A-Z0-9-]{0,15}$'
       or split_part(v_flight,'/',4) is distinct from v_tail then raise exception 'INVALID FLIGHT ID'; end if;
    select f.points into v_points from starship_private.performance_flights f
      where f.book=v_book and f.tail=v_tail and f.flight=v_flight;
    v_points := coalesce(v_points,'{}'::jsonb);
  end if;
  if v_action = 'phase-read' then
    return jsonb_build_object('points',v_points,'performanceGeneration',v_generation);
  elsif v_action = 'phase-correct' then
    if v_stage not in ('off','toc','tod','on') or v_stage is null
      or coalesce(p#>>'{point,utc}','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
      or coalesce(p#>>'{point,fuel}','') !~ '^[0-9]{1,5}$' then raise exception 'INVALID UTC OR FUEL'; end if;
    if not v_points ? v_stage then raise exception 'POINT NOT CONFIRMED'; end if;
    -- A retry after a lost response is harmless; otherwise reject stale edits.
    v_fuel := (p#>>'{point,fuel}')::numeric;
    if v_points#>>array[v_stage,'utc'] = p#>>'{point,utc}'
      and (v_points#>>array[v_stage,'fuel'])::numeric = v_fuel then
      return jsonb_build_object('points',v_points,'performanceGeneration',v_generation);
    end if;
    if (v_points->v_stage) is distinct from (p->'expected') then
      raise exception 'FLIGHT POINT CHANGED';
    end if;
    -- Preserve event flags and all other checkpoint data.
    v_points := jsonb_set(v_points,array[v_stage],(v_points->v_stage) ||
      jsonb_build_object('utc',p#>>'{point,utc}','fuel',v_fuel),false);
    v_off_clock := starship_private.perf_clock(v_points#>>'{off,utc}');
    v_prev := null;
    foreach v_key in array array['off','toc','tod','on'] loop
      v_next := v_points->v_key;
      if v_next is null then
        v_prev := null;
        continue;
      end if;
      if v_key<>'off' and v_prev is null then raise exception 'CONFIRM PREVIOUS POINT FIRST'; end if;
      v_elapsed := (starship_private.perf_clock(v_next->>'utc') - v_off_clock + 1440) % 1440;
      v_fuel := (v_next->>'fuel')::numeric;
      if v_elapsed is null or v_fuel is null or v_elapsed>720
        or (v_prev is not null and v_elapsed<=v_previous_elapsed) then raise exception 'CHECK UTC POINT ORDER'; end if;
      if v_prev is not null and v_fuel>v_previous_fuel then raise exception 'CHECK FOB POINT ORDER'; end if;
      v_prev := v_key;
      v_previous_elapsed := v_elapsed;
      v_previous_fuel := v_fuel;
    end loop;
    if exists (
      select 1 from starship_private.performance_samples s
      where s.book=v_book and s.tail=v_tail and s.sample->>'flight'=v_flight
        and (v_points ? 'toc')
        and (
          (starship_private.perf_clock(s.sample->>'start') - v_off_clock + 1440) % 1440
            < (starship_private.perf_clock(v_points#>>'{toc,utc}') - v_off_clock + 1440) % 1440
          or (starship_private.perf_clock(s.sample->>'end') - v_off_clock + 1440) % 1440
            <= (starship_private.perf_clock(s.sample->>'start') - v_off_clock + 1440) % 1440
          or (starship_private.perf_clock(s.sample->>'end') - v_off_clock + 1440) % 1440 > 720
          or ((v_points ? 'tod') and (starship_private.perf_clock(s.sample->>'end') - v_off_clock + 1440) % 1440
            > (starship_private.perf_clock(v_points#>>'{tod,utc}') - v_off_clock + 1440) % 1440)
        )
    ) then raise exception 'CORRECTION CONFLICTS WITH CRUISE SAMPLE UTC'; end if;
    if exists (
      select 1 from starship_private.performance_samples s
      where s.book=v_book and s.tail=v_tail and s.sample->>'flight'=v_flight
        and (
          ((v_points ? 'toc') and (s.sample->>'startFuel')::numeric > (v_points#>>'{toc,fuel}')::numeric)
          or ((v_points ? 'tod') and (s.sample->>'endFuel')::numeric < (v_points#>>'{tod,fuel}')::numeric)
        )
    ) then raise exception 'CORRECTION CONFLICTS WITH CRUISE SAMPLE FOB'; end if;
    update starship_private.performance_flights f set points=v_points
      where f.book=v_book and f.tail=v_tail and f.flight=v_flight;
    return jsonb_build_object('points',v_points,'performanceGeneration',v_generation);
  elsif v_action = 'phase-set' then
    if v_stage not in ('off','toc','tod','on') or v_stage is null
      or coalesce(p#>>'{point,utc}','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
      or coalesce(p#>>'{point,fuel}','') !~ '^[0-9]{1,5}$' then raise exception 'INVALID UTC OR FUEL'; end if;
    v_clock := starship_private.perf_clock(p#>>'{point,utc}');
    v_fuel := (p#>>'{point,fuel}')::numeric;
    if v_points ? v_stage then
      if v_points#>>array[v_stage,'utc'] = p#>>'{point,utc}'
        and (v_points#>>array[v_stage,'fuel'])::numeric = v_fuel
        and coalesce((v_points#>>array[v_stage,'event'])::boolean,false)=coalesce((p#>>'{point,event}')::boolean,false) then
        return jsonb_build_object('points',v_points,'performanceGeneration',v_generation);
      end if;
      raise exception 'POINT ALREADY CONFIRMED';
    end if;
    v_prev := case v_stage when 'toc' then 'off' when 'tod' then 'toc' when 'on' then 'tod' end;
    if v_prev is not null then
      if not v_points ? v_prev then raise exception 'CONFIRM PREVIOUS POINT FIRST'; end if;
      v_off_clock := starship_private.perf_clock(v_points#>>'{off,utc}');
      v_elapsed := (v_clock - v_off_clock + 1440) % 1440;
      if v_elapsed <= (starship_private.perf_clock(v_points#>>array[v_prev,'utc']) - v_off_clock + 1440) % 1440
        or v_elapsed > 720 then raise exception 'CHECK UTC POINT ORDER'; end if;
      if v_fuel > (v_points#>>array[v_prev,'fuel'])::numeric then raise exception 'FOB EXCEEDS PREVIOUS POINT'; end if;
    end if;
    if v_stage='tod' and exists (
      select 1 from starship_private.performance_samples s where s.book=v_book and s.tail=v_tail
        and s.sample->>'flight'=v_flight and s.sample?'tocUtc'
        and (starship_private.perf_clock(s.sample->>'end') - v_off_clock + 1440) % 1440 > v_elapsed
    ) then raise exception 'TOD PRECEDES LAST CRUISE SAMPLE'; end if;
    v_points := v_points || jsonb_build_object(v_stage,jsonb_build_object('utc',p#>>'{point,utc}','fuel',v_fuel,
      'event',coalesce((p#>>'{point,event}')::boolean,false)));
    insert into starship_private.performance_flights (book,tail,flight,points,reference)
      values (v_book,v_tail,v_flight,v_points,coalesce(p->'reference','{}'::jsonb))
      on conflict (book,tail,flight) do update set points=excluded.points;
    return jsonb_build_object('points',v_points,'performanceGeneration',v_generation);
  elsif v_action = 'save' then
    if p#>>'{sample,tail}' is distinct from v_tail then raise exception 'INVALID SAMPLE TAIL'; end if;
    if not exists (select 1 from starship_private.performance_samples s where s.book=v_book
        and s.tail=v_tail and s.id=(p->>'id')::uuid) then
      if not v_points ? 'toc' then raise exception 'CONFIRM TOC FIRST'; end if;
      if v_points ? 'tod' then raise exception 'CRUISE CLOSED BY TOD'; end if;
      v_off_clock := starship_private.perf_clock(v_points#>>'{off,utc}');
      v_start := (starship_private.perf_clock(p#>>'{sample,start}') - v_off_clock + 1440) % 1440;
      v_end := (starship_private.perf_clock(p#>>'{sample,end}') - v_off_clock + 1440) % 1440;
      if v_start is null or v_end is null or v_start < (starship_private.perf_clock(v_points#>>'{toc,utc}') - v_off_clock + 1440) % 1440
        or v_end <= v_start or v_end > 720 then raise exception 'CHECK CRUISE CHECKPOINT ORDER'; end if;
      insert into starship_private.performance_samples(book,tail,id,sample)
        values (v_book,v_tail,(p->>'id')::uuid,(p->'sample') || jsonb_build_object('tocUtc',v_points#>>'{toc,utc}'));
    end if;
  elsif v_action = 'factor' then
    if coalesce(v_revision,0) is distinct from coalesce((p->>'revision')::bigint,0) then raise exception 'REFRESH ACTIVE FACTOR'; end if;
    insert into starship_private.performance_factors(book,tail,percent)
      values (v_book,v_tail,(p->>'percent')::numeric) returning percent,revision into v_factor,v_revision;
  elsif v_action not in ('read','factor-master-reset') or v_action is null then
    raise exception 'INVALID PERFORMANCE ACTION';
  end if;
  select coalesce(jsonb_agg(to_jsonb(r) order by r.captured_at desc,r.id),'[]'::jsonb) into v_rows from (
    select s.id,s.captured_at,s.sample from starship_private.performance_samples s
    where s.book=v_book and s.tail=v_tail order by s.captured_at desc,s.id limit 100 offset v_offset
  ) r;
  return jsonb_build_object('performanceGeneration',v_generation,'factor',coalesce(v_factor,0),'revision',coalesce(v_revision,0),'rows',v_rows,
    'flights',(select coalesce(jsonb_agg(to_jsonb(f)),'[]'::jsonb) from (
      select v.flight,v.points,v.reference from starship_private.performance_flights v
      where v.book=v_book and v.tail=v_tail order by v.flight desc limit 100 offset v_offset
    ) f));
end;
$$;
revoke all on function public.starship_aircraft_performance(jsonb) from public;
grant execute on function public.starship_aircraft_performance(jsonb) to anon, authenticated;
