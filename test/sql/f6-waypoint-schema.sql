-- Disposable PostgreSQL only; minimal compatible tables, not production data.
create role anon;
create role authenticated;
create role service_role;
create schema auth;
create function auth.uid() returns uuid language sql as $$select null::uuid$$;
create schema starship_private;
create table starship_private.books(id uuid primary key default gen_random_uuid(), recovery bytea,legacy_owner uuid unique,log_generation bigint default 0,performance_generation bigint default 0);
create table starship_private.devices(id uuid primary key default gen_random_uuid(),book uuid references starship_private.books(id),secret bytea unique,revoked_at timestamptz,created_at timestamptz default now());
create table starship_private.pairings(code text primary key,source uuid,expires_at timestamptz,candidate bytea,candidate_legacy uuid,challenge text);
create table starship_private.changes(book uuid,sequence bigint,change_id uuid,report_key uuid,payload jsonb);
create table public.starship_logbook_changes(owner_id uuid,sequence bigint,change_id uuid,report_key uuid,payload jsonb);
create table starship_private.performance_samples(book uuid);
create table starship_private.performance_flights(book uuid);
create table starship_private.performance_factors(book uuid);
create table starship_private.performance_factor_resets(book uuid);
