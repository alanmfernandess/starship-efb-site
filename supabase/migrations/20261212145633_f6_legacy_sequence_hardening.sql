-- Legacy identity sequence: least privilege, separate from F6 regime partition.
-- Preserve table/column grants, RLS, RPCs and service_role.
DO $guard$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_attribute a
    WHERE a.attrelid = 'public.starship_logbook_changes'::regclass
      AND a.attname = 'sequence' AND a.attidentity = 'a'
      AND pg_catalog.pg_get_serial_sequence('public.starship_logbook_changes', 'sequence')::regclass
          = 'public.starship_logbook_changes_sequence_seq'::regclass
  ) THEN
    RAISE EXCEPTION 'UNEXPECTED LEGACY IDENTITY SEQUENCE';
  END IF;
END
$guard$;

REVOKE ALL PRIVILEGES ON SEQUENCE public.starship_logbook_changes_sequence_seq
  FROM PUBLIC, anon, authenticated;

DO $guard$
BEGIN
  IF pg_catalog.has_sequence_privilege('anon', 'public.starship_logbook_changes_sequence_seq', 'SELECT,USAGE,UPDATE')
     OR pg_catalog.has_sequence_privilege('authenticated', 'public.starship_logbook_changes_sequence_seq', 'SELECT,USAGE,UPDATE')
  THEN
    RAISE EXCEPTION 'LEGACY SEQUENCE PRIVILEGE REMAINS';
  END IF;
END
$guard$;
