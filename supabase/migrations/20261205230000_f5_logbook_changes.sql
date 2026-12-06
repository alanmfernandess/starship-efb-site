create table public.starship_logbook_changes (
  sequence bigint generated always as identity primary key,
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  change_id uuid not null,
  report_key uuid not null,
  payload jsonb not null,
  constraint starship_logbook_unique_change unique (owner_id, change_id),
  constraint starship_logbook_payload check (
    jsonb_typeof(payload) = 'object' and payload ->> 'key' is not distinct from report_key::text
      and octet_length(payload::text) <= 1048576
  )
);
create index starship_logbook_owner_sequence on public.starship_logbook_changes (owner_id, sequence);
alter table public.starship_logbook_changes enable row level security;
revoke all on public.starship_logbook_changes from anon, authenticated;
grant select on public.starship_logbook_changes to authenticated;
grant insert (change_id, report_key, payload) on public.starship_logbook_changes to authenticated;
create policy "Read own logbook changes" on public.starship_logbook_changes
  for select to authenticated using ((select auth.uid()) = owner_id);
create policy "Append own logbook changes" on public.starship_logbook_changes
  for insert to authenticated with check ((select auth.uid()) = owner_id);
