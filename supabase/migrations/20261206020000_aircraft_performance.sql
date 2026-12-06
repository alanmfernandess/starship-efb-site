create table starship_private.performance_samples (
  book uuid not null references starship_private.books,
  tail text not null check (tail ~ '^[A-Z0-9][A-Z0-9-]{0,15}$'),
  id uuid not null,
  captured_at timestamptz not null default now(),
  sample jsonb not null check (jsonb_typeof(sample) = 'object' and octet_length(sample::text) <= 8192),
  primary key (book, tail, id)
);
create index on starship_private.performance_samples (book, tail, captured_at desc, id);
create table starship_private.performance_factors (
  revision bigint generated always as identity primary key,
  book uuid not null references starship_private.books,
  tail text not null check (tail ~ '^[A-Z0-9][A-Z0-9-]{0,15}$'),
  changed_at timestamptz not null default now(),
  percent numeric(3,1) not null check (percent between -5 and 5)
);
create index on starship_private.performance_factors (book, tail, revision desc);
revoke all on starship_private.performance_samples, starship_private.performance_factors from public, anon, authenticated;

create function public.starship_aircraft_performance(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_book uuid;
  v_tail text := p->>'tail';
  v_action text := p->>'action';
  v_factor numeric;
  v_offset integer := coalesce((p->>'offset')::integer,0);
  v_revision bigint;
  v_rows jsonb;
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
  select f.percent,f.revision into v_factor,v_revision from starship_private.performance_factors f
    where f.book=v_book and f.tail=v_tail order by f.revision desc limit 1;
  if v_action = 'save' then
    if p#>>'{sample,tail}' is distinct from v_tail then raise exception 'INVALID SAMPLE TAIL'; end if;
    insert into starship_private.performance_samples(book,tail,id,sample)
      values (v_book,v_tail,(p->>'id')::uuid,p->'sample') on conflict do nothing;
  elsif v_action = 'factor' then
    if coalesce(v_revision,0) is distinct from coalesce((p->>'revision')::bigint,0) then raise exception 'REFRESH ACTIVE FACTOR'; end if;
    insert into starship_private.performance_factors(book,tail,percent)
      values (v_book,v_tail,(p->>'percent')::numeric) returning percent,revision into v_factor,v_revision;
  elsif v_action <> 'read' or v_action is null then
    raise exception 'INVALID PERFORMANCE ACTION';
  end if;
  select coalesce(jsonb_agg(to_jsonb(r) order by r.captured_at desc,r.id),'[]'::jsonb) into v_rows from (
    select s.id,s.captured_at,s.sample from starship_private.performance_samples s
    where s.book=v_book and s.tail=v_tail order by s.captured_at desc,s.id limit 100 offset v_offset
  ) r;
  return jsonb_build_object('factor',coalesce(v_factor,0),'revision',coalesce(v_revision,0),'rows',v_rows);
end;
$$;
revoke all on function public.starship_aircraft_performance(jsonb) from public;
grant execute on function public.starship_aircraft_performance(jsonb) to anon, authenticated;
