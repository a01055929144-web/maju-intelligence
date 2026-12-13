-- Synthetic explicit bulk UPDATE RPC only. Load after post-dispatch-assignment-lock.pg17.fixture.sql.
-- Direct multi-row table writes are deliberately outside this proof.
create function cx62_assignment_lock_fixture.scopes(payload jsonb)
returns table(c uuid,d date,customer uuid) language sql immutable as $scopes$
 select distinct (r->>'company_id')::uuid,(r->>'route_date')::date,v::uuid
 from jsonb_array_elements(payload) rows(r),
 lateral jsonb_array_elements_text(case when r ? 'customer_ids' then r->'customer_ids'
 else jsonb_build_array(r->>'customer_id') end) ids(v)
$scopes$;
create function cx62_assignment_lock_fixture.bulk_update(p_table text,p_changes jsonb)
returns void language plpgsql as $bulk$
declare keys jsonb; change jsonb; current_row jsonb; k record;
begin
 if p_table not in ('stops','assignments','confirmations') or jsonb_typeof(p_changes)<>'array'
  or jsonb_array_length(p_changes) not between 1 and 20 then raise exception 'fixture_bulk_invalid'; end if;
 if exists(select 1 from jsonb_array_elements(p_changes) x
  where jsonb_typeof(x->'expected') is distinct from 'object' or jsonb_typeof(x->'next') is distinct from 'object'
   or x->'expected'->>'id' is null or x->'next'->>'id' is distinct from x->'expected'->>'id')
  or (select count(*) from jsonb_array_elements(p_changes)) <>
   (select count(distinct x->'expected'->>'id') from jsonb_array_elements(p_changes) x)
 then raise exception 'fixture_bulk_invalid'; end if;
 select jsonb_agg(r) into keys from (
  select x->'expected' r from jsonb_array_elements(p_changes) x
  union all select x->'next' from jsonb_array_elements(p_changes) x
 ) payload;
 -- Collect the entire request before taking ANY scope/order lock.
 for k in select distinct c,d from cx62_assignment_lock_fixture.scopes(keys) order by c,d loop
  perform pg_advisory_xact_lock(hashtextextended(k.c::text||':'||k.d::text,0));
 end loop;
 for k in select * from cx62_assignment_lock_fixture.scopes(keys) order by c,d,customer loop
  perform pg_advisory_xact_lock(hashtextextended(k.c::text||':'||k.customer::text||':'||k.d::text,0));
 end loop;
 perform 1 from cx62_assignment_lock_fixture.orders o where exists(
  select 1 from cx62_assignment_lock_fixture.scopes(keys) s
  where s.c=o.company_id and s.customer=o.customer_id and s.d=o.delivery_date
 ) order by o.id for update;
 -- Caller-supplied OLD keys are not trusted: lock and re-read EVERY row before ANY mutation.
 for change in select x from jsonb_array_elements(p_changes) x order by (x->'expected'->>'id')::integer loop
  current_row:=null;
  execute format('select to_jsonb(t) from cx62_assignment_lock_fixture.%I t where id=$1 for update',p_table)
   into current_row using (change->'expected'->>'id')::integer;
  if current_row is distinct from change->'expected' then raise exception 'fixture_bulk_state_conflict'; end if;
 end loop;
 for change in select x from jsonb_array_elements(p_changes) x order by (x->'expected'->>'id')::integer loop
  if p_table='confirmations' then
   update cx62_assignment_lock_fixture.confirmations set company_id=(change->'next'->>'company_id')::uuid,
    route_date=(change->'next'->>'route_date')::date,customer_ids=change->'next'->'customer_ids'
    where id=(change->'expected'->>'id')::integer;
  elsif p_table='stops' then
   update cx62_assignment_lock_fixture.stops set company_id=(change->'next'->>'company_id')::uuid,
    route_date=(change->'next'->>'route_date')::date,customer_id=(change->'next'->>'customer_id')::uuid,
    order_id=(change->'next'->>'order_id')::uuid where id=(change->'expected'->>'id')::integer;
  else
   update cx62_assignment_lock_fixture.assignments set company_id=(change->'next'->>'company_id')::uuid,
    route_date=(change->'next'->>'route_date')::date,customer_id=(change->'next'->>'customer_id')::uuid
    where id=(change->'expected'->>'id')::integer;
  end if;
 end loop;
end $bulk$;
