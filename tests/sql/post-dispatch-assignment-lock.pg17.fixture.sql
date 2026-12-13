-- Synthetic only. Run exclusively in a disposable PostgreSQL 17 database.
create schema cx62_assignment_lock_fixture;
create table cx62_assignment_lock_fixture.orders (
 id uuid primary key, company_id uuid not null, customer_id uuid not null, delivery_date date not null,
 status text not null default 'in_delivery', revision integer not null default 1
);
create table cx62_assignment_lock_fixture.stops (
 id integer primary key, company_id uuid not null, customer_id uuid not null, route_date date not null, order_id uuid
);
create table cx62_assignment_lock_fixture.assignments (
 id integer primary key, company_id uuid not null, customer_id uuid not null, route_date date not null
);
create table cx62_assignment_lock_fixture.confirmations (
 id integer primary key, company_id uuid not null, route_date date not null, customer_ids jsonb not null
);
create function cx62_assignment_lock_fixture.lock_scope(c uuid, customer uuid, d date)
returns void language plpgsql as $lock$
begin
 perform pg_advisory_xact_lock(hashtextextended(c::text||':'||d::text,0));
 perform pg_advisory_xact_lock(hashtextextended(c::text||':'||customer::text||':'||d::text,0));
 perform 1 from cx62_assignment_lock_fixture.orders
 where company_id=c and customer_id=customer and delivery_date=d order by id for update;
end $lock$;
create function cx62_assignment_lock_fixture.guard_assignment()
returns trigger language plpgsql as $guard$
declare n jsonb:=to_jsonb(new); o jsonb; k record;
begin
 if tg_op='UPDATE' then o:=to_jsonb(old); end if;
 -- Both OLD and NEW scopes are locked, in deterministic company/date/customer order.
 for k in
  select distinct (r->>'company_id')::uuid c,(r->>'route_date')::date d,v::uuid customer
  from (select n r union all select o where o is not null) payloads,
  lateral jsonb_array_elements_text(case when r ? 'customer_ids' then r->'customer_ids'
   else jsonb_build_array(r->>'customer_id') end) ids(v)
  order by c,d,customer
 loop
  perform cx62_assignment_lock_fixture.lock_scope(k.c,k.customer,k.d);
 end loop;
 if exists(
  select 1 from cx62_assignment_lock_fixture.orders ord
  where ord.company_id=(n->>'company_id')::uuid and ord.delivery_date=(n->>'route_date')::date
   and (case when n ? 'customer_ids' then n->'customer_ids' else jsonb_build_array(n->>'customer_id') end) ? ord.customer_id::text
   and ord.status='cancelled'
 ) then raise exception 'fixture_cancelled_assignment'; end if;
 if tg_table_name='stops' and n->>'order_id' is not null and not exists(
  select 1 from cx62_assignment_lock_fixture.orders ord where ord.id=(n->>'order_id')::uuid
   and ord.company_id=(n->>'company_id')::uuid and ord.customer_id=(n->>'customer_id')::uuid
   and ord.delivery_date=(n->>'route_date')::date and ord.status<>'cancelled'
 ) then raise exception 'fixture_order_scope_conflict'; end if;
 return new;
end $guard$;
create trigger guard_assignment before insert or update on cx62_assignment_lock_fixture.stops
 for each row execute function cx62_assignment_lock_fixture.guard_assignment();
create trigger guard_assignment before insert or update on cx62_assignment_lock_fixture.assignments
 for each row execute function cx62_assignment_lock_fixture.guard_assignment();
create trigger guard_assignment before insert or update on cx62_assignment_lock_fixture.confirmations
 for each row execute function cx62_assignment_lock_fixture.guard_assignment();
create function cx62_assignment_lock_fixture.reverse_order(p uuid)
returns void language plpgsql as $reverse$
declare initial cx62_assignment_lock_fixture.orders%rowtype; current_order cx62_assignment_lock_fixture.orders%rowtype;
begin
 select * into strict initial from cx62_assignment_lock_fixture.orders where id=p;
 perform cx62_assignment_lock_fixture.lock_scope(initial.company_id,initial.customer_id,initial.delivery_date);
 select * into strict current_order from cx62_assignment_lock_fixture.orders where id=p for update;
 if (current_order.company_id,current_order.customer_id,current_order.delivery_date,current_order.status,current_order.revision)
  is distinct from (initial.company_id,initial.customer_id,initial.delivery_date,'in_delivery'::text,initial.revision)
 then raise exception 'fixture_state_conflict'; end if;
 if exists(select 1 from cx62_assignment_lock_fixture.stops where company_id=initial.company_id
   and customer_id=initial.customer_id and route_date=initial.delivery_date)
 or exists(select 1 from cx62_assignment_lock_fixture.assignments where company_id=initial.company_id
   and customer_id=initial.customer_id and route_date=initial.delivery_date)
 or exists(select 1 from cx62_assignment_lock_fixture.confirmations where company_id=initial.company_id
   and route_date=initial.delivery_date and customer_ids ? initial.customer_id::text)
 then raise exception 'fixture_assigned_conflict'; end if;
 update cx62_assignment_lock_fixture.orders set status='cancelled',revision=revision+1 where id=p;
end $reverse$;
