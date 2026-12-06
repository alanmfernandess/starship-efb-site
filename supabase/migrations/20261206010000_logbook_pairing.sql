create schema if not exists starship_private;
revoke all on schema starship_private from public, anon, authenticated;
create table starship_private.books (
  id uuid primary key default gen_random_uuid(),
  recovery bytea not null unique,
  legacy_owner uuid unique
);
create table starship_private.devices (
  id uuid primary key default gen_random_uuid(),
  book uuid not null references starship_private.books,
  secret bytea not null unique,
  created_at timestamptz not null default now(),
  revoked_at timestamptz
);
create table starship_private.pairings (
  code text primary key,
  source uuid not null unique references starship_private.devices,
  expires_at timestamptz not null,
  candidate bytea,
  challenge text,
  candidate_legacy uuid
);
create table starship_private.changes (
  sequence bigint generated always as identity primary key,
  book uuid not null references starship_private.books,
  change_id uuid not null,
  report_key uuid not null,
  payload jsonb not null,
  unique (book, change_id),
  check (jsonb_typeof(payload) = 'object' and payload ->> 'key' is not distinct from report_key::text
    and octet_length(payload::text) <= 1048576)
);
create index on starship_private.changes (book, sequence);

create function public.starship_logbook_device(p jsonb) returns jsonb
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
  if operation = 'generate' then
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
    return jsonb_build_object('book',device.book,'rows',result);
  elsif operation not in ('create','recover','claim','status') then
    raise exception 'INVALID ACTION';
  end if;

  select s.* into pairing from starship_private.pairings s where s.source=device.id and s.expires_at>now();
  return jsonb_build_object('book',device.book,'code',pairing.code,'challenge',pairing.challenge,
    'expires',pairing.expires_at,'devices',(select coalesce(jsonb_agg(jsonb_build_object(
      'id',d.id,'created',d.created_at,'current',d.id=device.id) order by d.created_at),'[]'::jsonb)
      from starship_private.devices d where d.book=device.book and d.revoked_at is null));
end;
$$;
revoke all on function public.starship_logbook_device(jsonb) from public;
grant execute on function public.starship_logbook_device(jsonb) to anon, authenticated;
