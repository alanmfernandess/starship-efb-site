-- Applied via Supabase migration API 20261213144048. Legacy flights retain eligibility; new OFF/ON confirmations capture F5 opt-in independently.
alter table starship_private.performance_flights add column f5_off boolean not null default true, add column f5_on boolean not null default true;
create or replace function public.starship_aircraft_performance(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_book uuid;
  v_tail text := p->>'tail';
  v_action text := p->>'action';
  v_regime text := coalesce(p->>'regime','MNOP');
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
  v_f5 boolean := coalesce((p->>'recordingF5')::boolean,true);
  v_f6 boolean := coalesce((p->>'recordingF6')::boolean,true);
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
  if (p ? 'recordingF5' or p ? 'recordingF6') and
     (jsonb_typeof(p->'recordingF5') is distinct from 'boolean' or jsonb_typeof(p->'recordingF6') is distinct from 'boolean')
    then raise exception 'INVALID RECORDING MODE';end if;
  if v_action in ('phase-set','phase-correct') and not(v_f5 or v_f6) then raise exception 'FLIGHT POINT RECORDING OFF';end if;
  if v_action in ('save','factor') and not v_f6 then raise exception 'F6 RECORDING OFF';end if;
  if v_regime not in ('MNOP','RCP') then raise exception 'INVALID CALIBRATION REGIME'; end if;
  -- Legacy readers still see the original MNOP history and factor. Phase writes remain compatible.
  -- Legacy calibration writes cannot attest the actual regime and must fail closed after upgrade.
  if v_action in ('save','factor','factor-master-reset') and not (p ? 'regime') then
    raise exception 'UPDATE EFB FOR DUAL REGIME CALIBRATION';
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
    where f.book=v_book and f.tail=v_tail and f.regime=v_regime order by f.revision desc limit 1;
  if v_revision is null then
    select r.revision into v_revision from starship_private.performance_factor_resets r
      where r.book=v_book and r.tail=v_tail and r.regime=v_regime;
  end if;
  if v_action = 'aircraft-flights' then
    return jsonb_build_object('performanceGeneration',v_generation,'factor',coalesce(v_factor,0),'flights',(select coalesce(jsonb_agg(to_jsonb(f) order by f.flight desc),'[]'::jsonb) from (
      select v.flight,v.points,v.reference,v.f5_off as "f5Off",v.f5_on as "f5On" from starship_private.performance_flights v
      where v.book=v_book and v.tail=v_tail order by v.flight desc limit 100 offset v_offset
    ) f));
  end if;
  if v_action = 'factor-master-reset' then
    delete from starship_private.performance_factors f where f.book=v_book and f.tail=v_tail and f.regime=v_regime;
    if found then
      -- Advance the same revision sequence so a factor edit from another device cannot undo the reset.
      v_revision := nextval(pg_get_serial_sequence('starship_private.performance_factors','revision')::regclass);
      insert into starship_private.performance_factor_resets(book,tail,regime,revision)
        values (v_book,v_tail,v_regime,v_revision)
        on conflict (book,tail,regime) do update set revision=excluded.revision;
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
    insert into starship_private.performance_flights (book,tail,flight,points,reference,f5_off,f5_on)
      values (v_book,v_tail,v_flight,v_points,coalesce(p->'reference','{}'::jsonb),v_f5,false)
      on conflict (book,tail,flight) do update set points=excluded.points,
      f5_on=case when v_stage='on' then v_f5 else performance_flights.f5_on end;
    return jsonb_build_object('points',v_points,'performanceGeneration',v_generation);
  elsif v_action = 'save' then
    if p#>>'{sample,tail}' is distinct from v_tail then raise exception 'INVALID SAMPLE TAIL'; end if;
    if p#>>'{sample,regime}' is distinct from v_regime or p#>'{sample,regimeConfirmed}' is distinct from 'true'::jsonb
        or p#>'{sample,stable}' is distinct from 'true'::jsonb
        or p#>>'{sample,profile}' is distinct from 'BLACK SQUARE STARSHIP'
        or p#>>'{sample,rpm}' is distinct from '1600'
        or coalesce(p#>>'{sample,antiIce}','') not in ('off','on') then
      raise exception 'CONFIRM ACTUAL CRUISE REGIME';
    end if;
    if (v_regime='MNOP' and p#>>'{sample,basis}' is distinct from 'BEECHCRAFT MNOP · 1600 RPM · EFB V1')
       or (v_regime='RCP' and (p#>>'{sample,basis}' is distinct from 'BEECHCRAFT RCP · 1600 RPM · EFB V1'
         or p#>>'{sample,referenceVersion}' is distinct from 'RCP_OFFLINE_V1_NOTE2'
         or p#>'{sample,iceAccumulation}' is distinct from 'false'::jsonb
         or (p#>>'{sample,antiIce}'='on' and (p#>'{sample,calibrationEligible}' is distinct from 'false'::jsonb
            or (p#>>'{sample,factor}')::numeric is distinct from 0::numeric)))) then
      raise exception 'INVALID REGIME REFERENCE';
    end if;
    if exists (select 1 from starship_private.performance_samples s where s.book=v_book
        and s.tail=v_tail and s.id=(p->>'id')::uuid
        and (s.regime is distinct from v_regime or (
          (s.sample-'tocUtc') is distinct from ((p->'sample')-'tocUtc') and not (
            v_regime='MNOP' and not (s.sample?'regime') and
            (s.sample-'tocUtc')=((p->'sample')-'tocUtc'-'regime'-'regimeConfirmed')
          )))) then
      raise exception 'SAMPLE ID ALREADY USED';
    end if;
    if not exists (select 1 from starship_private.performance_samples s where s.book=v_book
        and s.tail=v_tail and s.id=(p->>'id')::uuid) then
      if not v_points ? 'toc' then raise exception 'CONFIRM TOC FIRST'; end if;
      if v_points ? 'tod' then raise exception 'CRUISE CLOSED BY TOD'; end if;
      v_off_clock := starship_private.perf_clock(v_points#>>'{off,utc}');
      v_start := (starship_private.perf_clock(p#>>'{sample,start}') - v_off_clock + 1440) % 1440;
      v_end := (starship_private.perf_clock(p#>>'{sample,end}') - v_off_clock + 1440) % 1440;
      if v_start is null or v_end is null or v_start < (starship_private.perf_clock(v_points#>>'{toc,utc}') - v_off_clock + 1440) % 1440
        or v_end <= v_start or v_end > 720 then raise exception 'CHECK CRUISE CHECKPOINT ORDER'; end if;
      -- Disallow double counting an interval, including across different regimes.
      if exists (select 1 from starship_private.performance_samples s where s.book=v_book
          and s.tail=v_tail and s.sample->>'flight'=v_flight
          and (starship_private.perf_clock(s.sample->>'start')-v_off_clock+1440)%1440 < v_end
          and (starship_private.perf_clock(s.sample->>'end')-v_off_clock+1440)%1440 > v_start) then
        raise exception 'CRUISE SAMPLE INTERVAL OVERLAPS';
      end if;
      if (p#>>'{sample,startFuel}')::numeric is null or (p#>>'{sample,endFuel}')::numeric is null
         or (p#>>'{sample,startFuel}')::numeric > (v_points#>>'{toc,fuel}')::numeric
         or (p#>>'{sample,endFuel}')::numeric < 0
         or (p#>>'{sample,startFuel}')::numeric <= (p#>>'{sample,endFuel}')::numeric then
        raise exception 'CHECK CRUISE SAMPLE FOB';
      end if;
      insert into starship_private.performance_samples(book,tail,id,regime,sample)
        values (v_book,v_tail,(p->>'id')::uuid,v_regime,(p->'sample') || jsonb_build_object('tocUtc',v_points#>>'{toc,utc}'));
    end if;
  elsif v_action = 'factor' then
    if coalesce(v_revision,0) is distinct from coalesce((p->>'revision')::bigint,0) then raise exception 'REFRESH ACTIVE FACTOR'; end if;
    insert into starship_private.performance_factors(book,tail,regime,percent)
      values (v_book,v_tail,v_regime,(p->>'percent')::numeric) returning percent,revision into v_factor,v_revision;
  elsif v_action not in ('read','factor-master-reset') or v_action is null then
    raise exception 'INVALID PERFORMANCE ACTION';
  end if;
  select coalesce(jsonb_agg(to_jsonb(r) order by r.captured_at desc,r.id),'[]'::jsonb) into v_rows from (
    select s.id,s.captured_at,s.sample from starship_private.performance_samples s
    where s.book=v_book and s.tail=v_tail and s.regime=v_regime order by s.captured_at desc,s.id limit 100 offset v_offset
  ) r;
  return jsonb_build_object('performanceGeneration',v_generation,'regime',v_regime,'factor',coalesce(v_factor,0),'revision',coalesce(v_revision,0),'rows',v_rows,
    'flights',(select coalesce(jsonb_agg(to_jsonb(f)),'[]'::jsonb) from (
      select v.flight,v.points,v.reference,v.f5_off as "f5Off",v.f5_on as "f5On" from starship_private.performance_flights v
      where v.book=v_book and v.tail=v_tail order by v.flight desc limit 100 offset v_offset
    ) f));
end;
$$;
revoke all on function public.starship_aircraft_performance(jsonb) from public;
grant execute on function public.starship_aircraft_performance(jsonb) to anon, authenticated;

create or replace function public.starship_aircraft_maintenance(p jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 v_book uuid; v_tail text:=p->>'tail'; v_action text:=p->>'action';
 v_gen bigint; v_rev bigint; v_state jsonb; v_summary jsonb; v_snapshot text;
 v_history jsonb; v_existing starship_private.maintenance_revisions%rowtype;
begin
 if coalesce(p->>'secret','') !~ '^[a-f0-9]{64}$' then raise exception 'INVALID MAINTENANCE REQUEST';end if;
 select d.book into v_book from starship_private.devices d
 where d.secret=sha256(convert_to(p->>'secret','UTF8')) and d.revoked_at is null;
 if v_book is null then raise exception 'DEVICE NOT LINKED';end if;
 perform pg_advisory_xact_lock(hashtextextended(v_book::text,0));
 if not exists(select 1 from starship_private.devices d where d.book=v_book and d.secret=sha256(convert_to(p->>'secret','UTF8')) and d.revoked_at is null)
 then raise exception 'DEVICE REVOKED';end if;
 select b.performance_generation into v_gen from starship_private.books b where b.id=v_book;
 if v_action='list' then
  return jsonb_build_object('performanceGeneration',v_gen,'tails',(select coalesce(jsonb_agg(t.tail order by t.tail),'[]'::jsonb) from (
   select f.tail from starship_private.performance_flights f where f.book=v_book
   union select r.tail from starship_private.maintenance_revisions r where r.book=v_book
  ) t));
 end if;
 if coalesce(v_tail,'') !~ '^[A-Z0-9][A-Z0-9-]{0,15}$' or v_action not in ('read','status','append') then raise exception 'INVALID MAINTENANCE REQUEST';end if;
 -- One atomic snapshot under the same lock as F6; OFF/ON UTC difference, midnight and <=720 min.
 with flights as (
  select f.flight,f.points,case when (f.points#>>'{off,utc}')~'^(0[0-9]|1[0-9]|2[0-3]):[0-5][0-9]$'
  and (f.points#>>'{on,utc}')~'^(0[0-9]|1[0-9]|2[0-3]):[0-5][0-9]$'
  then mod((extract(epoch from (f.points#>>'{on,utc}')::time)-extract(epoch from (f.points#>>'{off,utc}')::time))::integer/60+1440,1440) end elapsed
  from starship_private.performance_flights f where f.book=v_book and f.tail=v_tail and f.f5_off and f.f5_on
 ), agg as (
  select count(*) filter(where points ? 'off' and points ? 'on') completed,
  count(*) filter(where elapsed between 1 and 720) timed,
  coalesce(sum(elapsed) filter(where elapsed between 1 and 720),0) minutes,
  md5(coalesce(jsonb_agg(jsonb_build_array(flight,points) order by flight)::text,'[]')) fingerprint from flights
 )
 select jsonb_build_object('completed',completed,'timed',timed,'minutes',minutes),fingerprint
 into v_summary,v_snapshot from agg;
 select r.revision,r.state into v_rev,v_state from starship_private.maintenance_revisions r
 where r.book=v_book and r.tail=v_tail order by revision desc limit 1;
 v_rev:=coalesce(v_rev,0);
 if v_action='append' then
  if coalesce(p->>'performanceGeneration','')<>v_gen::text then raise exception 'MAINTENANCE RELOAD REQUIRED';end if;
  select * into v_existing from starship_private.maintenance_revisions r
  where r.book=v_book and r.tail=v_tail and r.id=(p->>'id')::uuid;
  if found then
   if v_existing.state is distinct from p->'state' or v_existing.entry is distinct from p->'entry' then raise exception 'MAINTENANCE ID CONFLICT';end if;
   return jsonb_build_object('saved',true,'performanceGeneration',v_gen,'revision',v_existing.revision);
  end if;
  if coalesce(p->>'expectedRevision','')<>v_rev::text or coalesce(p->>'snapshot','')<>v_snapshot then raise exception 'MAINTENANCE RECORD CHANGED';end if;
  if coalesce(jsonb_typeof(p->'state'),'')<>'object' or coalesce(jsonb_typeof(p->'entry'),'')<>'object'
   or coalesce(jsonb_typeof(p#>'{state,baseline}'),'')<>'object'
   or coalesce(p#>>'{entry,kind}','') not in ('BASELINE','INSPECTION','CALENDAR','SB')
   or length((p->'state')::text)>12000 or length((p->'entry')::text)>30000
  then raise exception 'INVALID MAINTENANCE RECORD';end if;
  -- Reject stale baseline for all new writes except explicit baseline reconciliation.
  if coalesce(p#>>'{state,baseline,generation}','')<>v_gen::text then raise exception 'MAINTENANCE RELOAD REQUIRED';end if;
  if p#>>'{entry,kind}'<>'BASELINE' and coalesce(v_state#>>'{baseline,generation}','')<>v_gen::text then raise exception 'RECONCILE MAINTENANCE BASELINE';end if;
  perform starship_private.validate_maintenance_transition(v_state,p->'state',p->'entry',v_summary,v_gen);
  insert into starship_private.maintenance_revisions(book,tail,revision,id,state,entry)
  values(v_book,v_tail,v_rev+1,(p->>'id')::uuid,p->'state',p->'entry');
  return jsonb_build_object('saved',true,'performanceGeneration',v_gen,'revision',v_rev+1);
 end if;
 if v_action='status' then
  return jsonb_build_object('performanceGeneration',v_gen,'revision',v_rev,'state',v_state,'summary',v_summary,'snapshot',v_snapshot);
 end if;
 select coalesce(jsonb_agg(jsonb_build_object('revision',r.revision,'entry',r.entry,'createdAt',r.created_at) order by r.revision desc),'[]'::jsonb)
 into v_history from starship_private.maintenance_revisions r where r.book=v_book and r.tail=v_tail;
 return jsonb_build_object('performanceGeneration',v_gen,'revision',v_rev,'state',v_state,'summary',v_summary,'snapshot',v_snapshot,'history',v_history);
end;
$$;
revoke all on function public.starship_aircraft_maintenance(jsonb) from public;
grant execute on function public.starship_aircraft_maintenance(jsonb) to anon, authenticated;
