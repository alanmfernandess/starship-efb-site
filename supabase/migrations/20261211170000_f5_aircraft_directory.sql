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
  if v_action = 'aircraft-list' then
    return jsonb_build_object('tails',(select coalesce(jsonb_agg(t.tail order by t.tail),'[]'::jsonb) from (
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
    return jsonb_build_object('factor',coalesce(v_factor,0),'flights',(select coalesce(jsonb_agg(to_jsonb(f) order by f.flight desc),'[]'::jsonb) from (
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
    return jsonb_build_object('points',v_points);
  elsif v_action = 'phase-correct' then
    if v_stage not in ('off','toc','tod','on') or v_stage is null
      or coalesce(p#>>'{point,utc}','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
      or coalesce(p#>>'{point,fuel}','') !~ '^[0-9]{1,5}$' then raise exception 'INVALID UTC OR FUEL'; end if;
    if not v_points ? v_stage then raise exception 'POINT NOT CONFIRMED'; end if;
    -- A retry after a lost response is harmless; otherwise reject stale edits.
    v_fuel := (p#>>'{point,fuel}')::numeric;
    if v_points#>>array[v_stage,'utc'] = p#>>'{point,utc}'
      and (v_points#>>array[v_stage,'fuel'])::numeric = v_fuel then
      return jsonb_build_object('points',v_points);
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
    return jsonb_build_object('points',v_points);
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
        return jsonb_build_object('points',v_points);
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
    return jsonb_build_object('points',v_points);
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
  return jsonb_build_object('factor',coalesce(v_factor,0),'revision',coalesce(v_revision,0),'rows',v_rows,
    'flights',(select coalesce(jsonb_agg(to_jsonb(f)),'[]'::jsonb) from (
      select v.flight,v.points,v.reference from starship_private.performance_flights v
      where v.book=v_book and v.tail=v_tail order by v.flight desc limit 100 offset v_offset
    ) f));
end;
$$;
revoke all on function public.starship_aircraft_performance(jsonb) from public;
grant execute on function public.starship_aircraft_performance(jsonb) to anon, authenticated;
