-- Read-only aircraft index. OFP identity is not proof of physical-flight identity.
create function public.starship_f6_history_list_v1(p jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 b uuid; g bigint; t text:=p->>'tail'; c text:=p->>'cursor'; rows jsonb; next_cursor text;
begin
 if not starship_private.f6_keys(p,array['secret','tail','cursor'])
   or coalesce(p->>'secret','') !~ '^[a-f0-9]{64}$'
   or coalesce(t,'') !~ '^[A-Z0-9][A-Z0-9-]{0,15}$'
   or (c is not null and (c !~ '^[0-9]{1,16}/[A-Z]{4}/[A-Z]{4}/[A-Z0-9][A-Z0-9-]{0,15}$' or split_part(c,'/',4) is distinct from t))
   or octet_length(p::text)>1024 then raise exception 'INVALID HISTORICAL LIST REQUEST';end if;
 select d.book into b from starship_private.devices d where d.secret=sha256(convert_to(p->>'secret','UTF8')) and d.revoked_at is null;
 if b is null then raise exception 'DEVICE NOT LINKED';end if;
 perform pg_advisory_xact_lock(hashtextextended(b::text,0));
 if not exists(select 1 from starship_private.devices d where d.book=b and d.secret=sha256(convert_to(p->>'secret','UTF8')) and d.revoked_at is null) then raise exception 'DEVICE REVOKED';end if;
 select performance_generation into g from starship_private.books where id=b;
 with page as (
   select a.flight,a.revision,a.updated_at,
     exists(select 1 from starship_private.performance_samples s where s.book=b and s.tail=t and s.sample->>'flight'=a.flight) as legacy_sample
   from starship_private.f6_waypoint_archives a
   where a.book=b and a.tail=t and a.generation=g and (c is null or a.flight collate "C" < c collate "C")
   order by a.flight collate "C" desc limit 51
 ), numbered as (
   select *,row_number() over(order by flight collate "C" desc) as n from page
 )
 select coalesce(jsonb_agg(jsonb_build_object('flightId',flight,'revision',revision,'updatedAt',updated_at,'legacySample',legacy_sample) order by n) filter(where n<=50),'[]'::jsonb),
   case when count(*)>50 then max(flight) filter(where n=50) else null end
 into rows,next_cursor from numbered;
 return jsonb_build_object('book',b,'performanceGeneration',g,'tail',t,'rows',rows,'nextCursor',next_cursor);
end;
$$;
revoke all on function public.starship_f6_history_list_v1(jsonb) from public,anon,authenticated;
grant execute on function public.starship_f6_history_list_v1(jsonb) to anon,authenticated;
