#!/usr/bin/env bash
# CI-local rehearsal only. Scope: the three F6 tables, synthetic records,
# with books/devices/generations and legacy data retained. Not a full production backup.
set -euo pipefail
[[ "${GITHUB_ACTIONS:-}" == true ]] || { echo 'CI only'; exit 1; }
case "${DB_URL:-}" in postgresql://*@127.0.0.1:*/*|postgresql://*@localhost:*/*) ;; *) echo 'Non-local database refused'; exit 1;; esac
umask 077
work=$(mktemp -d "${RUNNER_TEMP:?}/f6-backup.XXXXXXXX")
trap 'rm -rf "$work"' EXIT
# No credentials, source data or backups in CI artifacts/logs.
psql "$DB_URL" -X -q -v ON_ERROR_STOP=1 <<SQL
begin;
lock table starship_private.f6_waypoint_archives,starship_private.f6_waypoint_mutations,starship_private.f6_historical_confirmations in access exclusive mode;
create temp table f6_before as select
 (select count(*) from starship_private.f6_waypoint_archives) as archives,
 (select count(*) from starship_private.f6_waypoint_mutations) as mutations,
 (select count(*) from starship_private.f6_historical_confirmations) as history,
 (select count(*) from starship_private.f6_historical_confirmations where confirmation?'phaseReplay') as v2,
 (select md5(coalesce(string_agg(to_jsonb(t)::text,E'\\n' order by book,tail,flight),'')) from starship_private.f6_waypoint_archives t) as archive_hash,
 (select md5(coalesce(string_agg(to_jsonb(t)::text,E'\\n' order by book,tail,flight,revision),'')) from starship_private.f6_waypoint_mutations t) as mutation_hash,
 (select md5(coalesce(string_agg(to_jsonb(t)::text,E'\\n' order by book,tail,flight,revision),'')) from starship_private.f6_historical_confirmations t) as history_hash,
 (select md5(coalesce(string_agg(to_jsonb(t)::text,E'\\n' order by id),'')) from starship_private.books t) as book_hash;
do \$\$ begin
 if exists(select 1 from f6_before where archives=0 or mutations=0 or history=0 or v2=0) then raise exception 'NONEMPTY SYNTHETIC F6 FIXTURE REQUIRED';end if;
end \$\$;
\copy starship_private.f6_waypoint_archives to '$work/archives.csv' with (format csv)
\copy starship_private.f6_waypoint_mutations to '$work/mutations.csv' with (format csv)
\copy starship_private.f6_historical_confirmations to '$work/history.csv' with (format csv)
delete from starship_private.f6_waypoint_archives;
do \$\$ begin
 if exists(select 1 from starship_private.f6_waypoint_archives) or exists(select 1 from starship_private.f6_waypoint_mutations) or exists(select 1 from starship_private.f6_historical_confirmations) then raise exception 'ISOLATED RESTORE REHEARSAL NOT EMPTY';end if;
end \$\$;
\copy starship_private.f6_waypoint_archives from '$work/archives.csv' with (format csv)
\copy starship_private.f6_waypoint_mutations from '$work/mutations.csv' with (format csv)
\copy starship_private.f6_historical_confirmations from '$work/history.csv' with (format csv)
do \$\$ declare s record;begin
 select * into s from f6_before;
 if s.archives<>(select count(*) from starship_private.f6_waypoint_archives)
 or s.mutations<>(select count(*) from starship_private.f6_waypoint_mutations)
 or s.history<>(select count(*) from starship_private.f6_historical_confirmations)
 or s.v2<>(select count(*) from starship_private.f6_historical_confirmations where confirmation?'phaseReplay')
 or s.archive_hash is distinct from (select md5(coalesce(string_agg(to_jsonb(t)::text,E'\\n' order by book,tail,flight),'')) from starship_private.f6_waypoint_archives t)
 or s.mutation_hash is distinct from (select md5(coalesce(string_agg(to_jsonb(t)::text,E'\\n' order by book,tail,flight,revision),'')) from starship_private.f6_waypoint_mutations t)
 or s.history_hash is distinct from (select md5(coalesce(string_agg(to_jsonb(t)::text,E'\\n' order by book,tail,flight,revision),'')) from starship_private.f6_historical_confirmations t)
 or s.book_hash is distinct from (select md5(coalesce(string_agg(to_jsonb(t)::text,E'\\n' order by id),'')) from starship_private.books t)
 then raise exception 'F6 RESTORE MISMATCH';end if;
end \$\$;
rollback;
SQL
echo 'PASS: synthetic private F6 archive, mutation journal and V2 evidence logical backup/restore; row counts and hashes match; rollback'
