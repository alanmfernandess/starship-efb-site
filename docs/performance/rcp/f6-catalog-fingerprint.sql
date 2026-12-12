-- PostgreSQL 17 application catalog only; no application rows, secrets or sequence values.
-- Explicit text for UNION object keys prevents truncation to PostgreSQL name (63 bytes).
-- Deparse names with identical search_path in production and disposable CI.
SET search_path TO pg_catalog;
WITH rel AS (
 SELECT c.*,n.nspname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
 WHERE (n.nspname='starship_private' OR (n.nspname='public' AND left(c.relname,9)='starship_'))
 AND c.relkind IN ('r','p','v','m','S','f')
), funcs AS (
 SELECT p.*,n.nspname FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
 WHERE n.nspname='starship_private' OR (n.nspname='public' AND left(p.proname,9)='starship_')
), objects AS (
 SELECT 'schema' AS kind,n.nspname::text AS object,jsonb_build_array(pg_get_userbyid(n.nspowner)) AS payload
 FROM pg_namespace n WHERE n.nspname='starship_private'
 UNION ALL
 SELECT 'schema_acl',n.nspname::text,jsonb_build_array(
 has_schema_privilege('anon',n.oid,'USAGE'),has_schema_privilege('anon',n.oid,'CREATE'),
 has_schema_privilege('authenticated',n.oid,'USAGE'),has_schema_privilege('authenticated',n.oid,'CREATE'),
 (SELECT coalesce(jsonb_agg(privilege_type ORDER BY privilege_type),'[]'::jsonb)
 FROM aclexplode(coalesce(n.nspacl,acldefault('n',n.nspowner))) WHERE grantee=0))
 FROM pg_namespace n WHERE n.nspname='starship_private'
 UNION ALL
 SELECT 'relation',r.nspname||'.'||r.relname,jsonb_build_array(r.relkind,pg_get_userbyid(r.relowner),r.relrowsecurity,r.relforcerowsecurity,
 CASE WHEN r.relkind IN ('v','m') THEN pg_get_viewdef(r.oid,false) END,r.reloptions)
 FROM rel r
 UNION ALL
 SELECT 'relation_acl',r.nspname||'.'||r.relname,jsonb_build_array(
 CASE WHEN r.relkind='S' THEN
 (SELECT jsonb_agg(jsonb_build_array(k,v,has_sequence_privilege(k,r.oid,v)) ORDER BY k,v)
 FROM unnest(ARRAY['anon','authenticated']) k CROSS JOIN unnest(ARRAY['USAGE','SELECT','UPDATE']) v)
 ELSE
 (SELECT jsonb_agg(jsonb_build_array(k,v,has_table_privilege(k,r.oid,v)) ORDER BY k,v)
 FROM unnest(ARRAY['anon','authenticated']) k CROSS JOIN unnest(ARRAY['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER','MAINTAIN']) v)
 END,
 (SELECT coalesce(jsonb_agg(privilege_type ORDER BY privilege_type),'[]'::jsonb)
 FROM aclexplode(coalesce(r.relacl,acldefault(CASE WHEN r.relkind='S' THEN 's'::"char" ELSE 'r'::"char" END,r.relowner))) WHERE grantee=0))
 FROM rel r
 UNION ALL
 SELECT 'column',r.nspname||'.'||r.relname||'.'||a.attname,jsonb_build_array(a.attnum,format_type(a.atttypid,a.atttypmod),a.attnotnull,a.attidentity,a.attgenerated,pg_get_expr(d.adbin,d.adrelid))
 FROM rel r JOIN pg_attribute a ON a.attrelid=r.oid LEFT JOIN pg_attrdef d ON d.adrelid=r.oid AND d.adnum=a.attnum
 WHERE r.relkind<>'S' AND a.attnum>0 AND NOT a.attisdropped
 UNION ALL
 SELECT 'column_acl',r.nspname||'.'||r.relname||'.'||a.attname,
 (SELECT jsonb_agg(jsonb_build_array(k,v,has_column_privilege(k,r.oid,a.attnum,v)) ORDER BY k,v)
 FROM unnest(ARRAY['anon','authenticated']) k CROSS JOIN unnest(ARRAY['SELECT','INSERT','UPDATE','REFERENCES']) v)
 FROM rel r JOIN pg_attribute a ON a.attrelid=r.oid WHERE r.relkind<>'S' AND a.attnum>0 AND NOT a.attisdropped
 UNION ALL
 SELECT 'constraint',r.nspname||'.'||r.relname||'.'||c.conname,jsonb_build_array(pg_get_constraintdef(c.oid,false),c.convalidated,c.condeferrable,c.condeferred)
 FROM rel r JOIN pg_constraint c ON c.conrelid=r.oid
 UNION ALL
 SELECT 'index',r.nspname||'.'||i.relname,jsonb_build_array(pg_get_indexdef(x.indexrelid),x.indisvalid,x.indisready)
 FROM rel r JOIN pg_index x ON x.indrelid=r.oid JOIN pg_class i ON i.oid=x.indexrelid
 UNION ALL
 SELECT 'sequence',r.nspname||'.'||r.relname,jsonb_build_array(format_type(s.seqtypid,NULL),s.seqstart,s.seqincrement,s.seqmax,s.seqmin,s.seqcache,s.seqcycle)
 FROM rel r JOIN pg_sequence s ON s.seqrelid=r.oid
 UNION ALL
 SELECT 'policy',r.nspname||'.'||r.relname||'.'||x.polname,jsonb_build_array(x.polcmd,x.polpermissive,
 (SELECT jsonb_agg(CASE WHEN roleid=0 THEN 'PUBLIC' ELSE pg_get_userbyid(roleid) END ORDER BY CASE WHEN roleid=0 THEN 'PUBLIC' ELSE pg_get_userbyid(roleid) END) FROM unnest(x.polroles) roleid),
 pg_get_expr(x.polqual,x.polrelid),pg_get_expr(x.polwithcheck,x.polrelid))
 FROM rel r JOIN pg_policy x ON x.polrelid=r.oid
 UNION ALL
 SELECT 'trigger',r.nspname||'.'||r.relname||'.'||t.tgname,jsonb_build_array(pg_get_triggerdef(t.oid,false),t.tgenabled)
 FROM rel r JOIN pg_trigger t ON t.tgrelid=r.oid WHERE NOT t.tgisinternal
 UNION ALL
 SELECT 'function',f.nspname||'.'||f.proname||'('||pg_get_function_identity_arguments(f.oid)||')',jsonb_build_array(pg_get_functiondef(f.oid),pg_get_userbyid(f.proowner))
 FROM funcs f
 UNION ALL
 SELECT 'function_acl',f.nspname||'.'||f.proname||'('||pg_get_function_identity_arguments(f.oid)||')',jsonb_build_array(
 has_function_privilege('anon',f.oid,'EXECUTE'),has_function_privilege('authenticated',f.oid,'EXECUTE'),
 (SELECT coalesce(jsonb_agg(privilege_type ORDER BY privilege_type),'[]'::jsonb)
 FROM aclexplode(coalesce(f.proacl,acldefault('f',f.proowner))) WHERE grantee=0))
 FROM funcs f
)
SELECT kind,count(*)::integer AS count,md5(string_agg(object||':'||md5(payload::text),E'\n' ORDER BY object)) AS fingerprint,
 jsonb_object_agg(object,md5(payload::text)) AS objects
FROM objects GROUP BY kind ORDER BY kind;
