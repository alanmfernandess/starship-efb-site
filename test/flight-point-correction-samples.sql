-- Read-only regression cases for the sample conflict predicates of phase-correct.
-- Run after the existing flight phases migration (perf_clock is required).
with cases(name, off_utc, toc_utc, tod_utc, start_utc, end_utc, toc_fuel, tod_fuel, start_fuel, end_fuel, expected_utc, expected_fob) as (
  values
  ('valid midnight','23:30','00:00','01:00','00:10','00:40',4000,3300,3900,3400,false,false),
  ('TOC later than sample','23:30','00:20','01:00','00:10','00:40',4000,3300,3900,3400,true,false),
  ('TOD earlier than sample end','23:30','00:00','00:35','00:10','00:40',4000,3300,3900,3400,true,false),
  ('TOC fuel below sample','23:30','00:00','01:00','00:10','00:40',3800,3300,3900,3400,false,true),
  ('TOD fuel above sample','23:30','00:00','01:00','00:10','00:40',4000,3500,3900,3400,false,true),
  ('sample at bounds','23:30','00:10','00:40','00:10','00:40',3900,3400,3900,3400,false,false),
  ('cruise still open','23:30','00:00',null,'00:10','00:40',4000,null,3900,3400,false,false),
  ('sample before shifted OFF','00:15','00:20','01:00','00:10','00:40',4000,3300,3900,3400,true,false)
), checks as (
 select *, starship_private.perf_clock(off_utc) as v_off_clock from cases
), results as (
 select name, expected_utc,expected_fob,
 ((starship_private.perf_clock(start_utc)-v_off_clock+1440)%1440 < (starship_private.perf_clock(toc_utc)-v_off_clock+1440)%1440
 or (starship_private.perf_clock(end_utc)-v_off_clock+1440)%1440 <= (starship_private.perf_clock(start_utc)-v_off_clock+1440)%1440
 or (starship_private.perf_clock(end_utc)-v_off_clock+1440)%1440 > 720
 or (tod_utc is not null and (starship_private.perf_clock(end_utc)-v_off_clock+1440)%1440 > (starship_private.perf_clock(tod_utc)-v_off_clock+1440)%1440)) as actual_utc,
 (start_fuel>toc_fuel or (tod_fuel is not null and end_fuel<tod_fuel)) as actual_fob
 from checks
)
select name,actual_utc,actual_fob,(actual_utc=expected_utc and actual_fob=expected_fob) as passed from results;
