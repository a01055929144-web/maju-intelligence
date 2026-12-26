\set ON_ERROR_STOP on
\timing on

do $$ begin
  if current_setting('server_version_num')::int not between 170000 and 179999 then
    raise exception 'isolated_PG17_required';
  end if;
end $$;

create schema sales_route_plan_probe;
set search_path = sales_route_plan_probe, public;

create table business_permit_leads (
  id uuid primary key,
  company_id uuid not null,
  administrative_area text,
  administrative_subarea text,
  latitude double precision,
  merged_into_lead_id uuid,
  is_active boolean,
  matched_customer_id uuid,
  target_type text,
  status text
);
create index business_permit_leads_company_status_idx on business_permit_leads(company_id, status);
create index business_permit_leads_company_area_idx on business_permit_leads(company_id, administrative_area);
create index business_permit_leads_company_subarea_idx on business_permit_leads(company_id, administrative_subarea);

create table delivery_route_stops (
  id bigint generated always as identity primary key,
  company_id uuid not null,
  route_date date not null,
  driver_member_id uuid,
  driver_name_snapshot text,
  stop_order integer not null,
  stop_type text not null,
  status text not null
);
create index delivery_route_stops_route_idx on delivery_route_stops(company_id, route_date, driver_member_id, stop_order);

create table customer_notes (
  id bigint generated always as identity primary key,
  company_id uuid not null,
  customer_id uuid not null,
  note_type text not null,
  created_by_name text,
  created_at timestamptz not null
);
create index idx_customer_notes_customer_created on customer_notes(customer_id, created_at desc);

insert into business_permit_leads(id, company_id, administrative_area, administrative_subarea, latitude, is_active, target_type)
select ('10000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid,
       '70000000-0000-4000-8000-000000000017'::uuid,
       '합성구 ' || (n % 10), '합성동 ' || (n % 50), 37.5 + n / 10000000.0, true, 'restaurant'
from generate_series(1, 17000) n;

insert into business_permit_leads(id, company_id, administrative_area, administrative_subarea, latitude, is_active, target_type)
select ('20000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid,
       '70000000-0000-4000-8000-000000000030'::uuid,
       '합성구 ' || (n % 10), '합성동 ' || (n % 50), 37.5 + n / 10000000.0, true, 'restaurant'
from generate_series(1, 30000) n;

-- 같은 회사 범위 안의 제외·좌표 없음 행이 결과에 섞이지 않는지 확인한다.
insert into business_permit_leads(id, company_id, administrative_area, administrative_subarea, latitude, is_active, target_type, status)
values
  ('30000000-0000-4000-8000-000000000001', '70000000-0000-4000-8000-000000000017', '제외구', '제외동', 37.5, true, 'restaurant', '제외'),
  ('30000000-0000-4000-8000-000000000002', '70000000-0000-4000-8000-000000000017', '제외구', '제외동', null, true, 'restaurant', null),
  ('30000000-0000-4000-8000-000000000003', '70000000-0000-4000-8000-000000000030', '제외구', '제외동', 37.5, true, 'restaurant', '거절'),
  ('30000000-0000-4000-8000-000000000004', '70000000-0000-4000-8000-000000000030', '제외구', '제외동', null, true, 'restaurant', null);

insert into delivery_route_stops(company_id, route_date, driver_member_id, driver_name_snapshot, stop_order, stop_type, status)
select '70000000-0000-4000-8000-000000000030', date '2026-12-01' + (n % 20),
       ('71000000-0000-4000-8000-' || lpad((n % 20 + 1)::text, 12, '0'))::uuid,
       '합성 직원 ' || (n % 20), n, 'sales', 'completed'
from generate_series(1, 20000) n;

insert into customer_notes(company_id, customer_id, note_type, created_by_name, created_at)
select '70000000-0000-4000-8000-000000000030',
       ('72000000-0000-4000-8000-' || lpad((n % 500 + 1)::text, 12, '0'))::uuid,
       'delivery', '합성 직원 ' || (n % 20), timestamptz '2026-12-01 00:00:00+09' + make_interval(mins => n)
from generate_series(1, 20000) n;

analyze;

create view eligible_leads as
select * from business_permit_leads
where merged_into_lead_id is null
  and is_active is not false
  and matched_customer_id is null
  and (target_type is null or target_type = 'restaurant')
  and (status is null or status not in ('제외', '거절', '기존 거래처', '임시 영업'))
  and latitude is not null;

do $$
declare c17 integer; c30 integer; grouped integer;
begin
  select count(*) into c17 from eligible_leads where company_id = '70000000-0000-4000-8000-000000000017';
  select count(*) into c30 from eligible_leads where company_id = '70000000-0000-4000-8000-000000000030';
  select sum(n) into grouped from (
    select count(*) n from eligible_leads
    where company_id = '70000000-0000-4000-8000-000000000030'
    group by administrative_area, administrative_subarea
  ) grouped_rows;
  if c17 <> 17000 or c30 <> 30000 or grouped <> 30000 then
    raise exception 'eligible_count_mismatch: %, %, %', c17, c30, grouped;
  end if;
  if (select count(*) from delivery_route_stops where company_id='70000000-0000-4000-8000-000000000030' and stop_type='sales' and status='completed' and route_date >= date '2026-12-01') <> 20000 then
    raise exception 'sales_month_count_mismatch';
  end if;
  if (select count(*) from customer_notes where company_id='70000000-0000-4000-8000-000000000030' and note_type='delivery' and created_at >= timestamptz '2026-12-01 00:00:00+09') <> 20000 then
    raise exception 'delivery_note_month_count_mismatch';
  end if;
end $$;

\echo 'BASELINE_LEADS_17K_FIRST'
explain (analyze, buffers) select id, administrative_area, administrative_subarea from eligible_leads
where company_id='70000000-0000-4000-8000-000000000017' order by id limit 1000 offset 0;
\echo 'BASELINE_LEADS_17K_LAST_REPEAT_1'
explain (analyze, buffers) select id, administrative_area, administrative_subarea from eligible_leads
where company_id='70000000-0000-4000-8000-000000000017' order by id limit 1000 offset 16000;
\echo 'BASELINE_LEADS_17K_LAST_REPEAT_2'
explain (analyze, buffers) select id, administrative_area, administrative_subarea from eligible_leads
where company_id='70000000-0000-4000-8000-000000000017' order by id limit 1000 offset 16000;
\echo 'BASELINE_LEADS_30K_FIRST'
explain (analyze, buffers) select id, administrative_area, administrative_subarea from eligible_leads
where company_id='70000000-0000-4000-8000-000000000030' order by id limit 1000 offset 0;
\echo 'BASELINE_LEADS_30K_LAST_REPEAT_1'
explain (analyze, buffers) select id, administrative_area, administrative_subarea from eligible_leads
where company_id='70000000-0000-4000-8000-000000000030' order by id limit 1000 offset 29000;
\echo 'BASELINE_LEADS_30K_LAST_REPEAT_2'
explain (analyze, buffers) select id, administrative_area, administrative_subarea from eligible_leads
where company_id='70000000-0000-4000-8000-000000000030' order by id limit 1000 offset 29000;

\echo 'BASELINE_MONTHLY_SALES_REPEAT_1'
explain (analyze, buffers) select driver_name_snapshot, route_date from delivery_route_stops
where company_id='70000000-0000-4000-8000-000000000030' and stop_type='sales' and status='completed' and route_date >= date '2026-12-01' limit 20000;
\echo 'BASELINE_MONTHLY_SALES_REPEAT_2'
explain (analyze, buffers) select driver_name_snapshot, route_date from delivery_route_stops
where company_id='70000000-0000-4000-8000-000000000030' and stop_type='sales' and status='completed' and route_date >= date '2026-12-01' limit 20000;
\echo 'BASELINE_MONTHLY_DELIVERY_REPEAT_1'
explain (analyze, buffers) select created_by_name, created_at from customer_notes
where company_id='70000000-0000-4000-8000-000000000030' and note_type='delivery' and created_at >= timestamptz '2026-12-01 00:00:00+09' limit 20000;
\echo 'BASELINE_MONTHLY_DELIVERY_REPEAT_2'
explain (analyze, buffers) select created_by_name, created_at from customer_notes
where company_id='70000000-0000-4000-8000-000000000030' and note_type='delivery' and created_at >= timestamptz '2026-12-01 00:00:00+09' limit 20000;

-- 격리 후보 인덱스만 추가해 같은 결과·계획을 비교한다. 제품 SQL에는 적용하지 않는다.
create index probe_eligible_leads_idx on business_permit_leads(company_id, id)
  include(administrative_area, administrative_subarea)
  where merged_into_lead_id is null and is_active is not false and matched_customer_id is null
    and latitude is not null and (target_type is null or target_type='restaurant')
    and (status is null or status not in ('제외', '거절', '기존 거래처', '임시 영업'));
create index probe_monthly_sales_idx on delivery_route_stops(company_id, stop_type, status, route_date)
  include(driver_name_snapshot);
create index probe_monthly_delivery_idx on customer_notes(company_id, note_type, created_at)
  include(created_by_name);
analyze;

\echo 'CANDIDATE_LEADS_30K_LAST'
explain (analyze, buffers) select id, administrative_area, administrative_subarea from eligible_leads
where company_id='70000000-0000-4000-8000-000000000030' order by id limit 1000 offset 29000;
\echo 'CANDIDATE_MONTHLY_SALES'
explain (analyze, buffers) select driver_name_snapshot, route_date from delivery_route_stops
where company_id='70000000-0000-4000-8000-000000000030' and stop_type='sales' and status='completed' and route_date >= date '2026-12-01' limit 20000;
\echo 'CANDIDATE_MONTHLY_DELIVERY'
explain (analyze, buffers) select created_by_name, created_at from customer_notes
where company_id='70000000-0000-4000-8000-000000000030' and note_type='delivery' and created_at >= timestamptz '2026-12-01 00:00:00+09' limit 20000;

select 'sales_route_plan_pg17_pass' result, 17000 eligible_17k, 30000 eligible_30k, 20000 monthly_sales, 20000 monthly_delivery;

