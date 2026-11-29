\set ON_ERROR_STOP on

create role anon;
create role authenticated;
create role service_role;

create table public.companies(id uuid primary key);
create table public.delivery_territories(
  id uuid not null,
  company_id uuid not null,
  primary key(company_id, id)
);
create table public.normalized_customers(
  id uuid not null,
  company_id uuid not null,
  delivery_territory_id uuid,
  primary key(company_id, id)
);
create table public.store_account_members(
  id uuid not null,
  company_id uuid not null,
  primary key(company_id, id)
);
create table public.store_order_holidays(
  id uuid primary key,
  company_id uuid not null,
  territory_id uuid,
  kind text not null check(kind in ('weekly','fixed','date')),
  weekday smallint,
  month smallint,
  day smallint,
  holiday_date date,
  source text not null check(source in ('manual','public_holiday','garak')),
  label text not null,
  constraint store_order_holidays_shape_check check(
    (kind = 'weekly' and weekday between 0 and 6 and month is null and day is null and holiday_date is null)
    or (kind = 'fixed' and weekday is null and month between 1 and 12 and day between 1 and 31 and holiday_date is null)
    or (kind = 'date' and weekday is null and month is null and day is null and holiday_date is not null)
  )
);
create table public.store_orders(
  id uuid primary key,
  company_id uuid not null,
  customer_id uuid not null,
  delivery_date date not null,
  status text not null
);

insert into public.companies values ('00000000-0000-0000-0000-000000000001');
insert into public.delivery_territories values
  ('00000000-0000-0000-0000-000000000010', '00000000-0000-0000-0000-000000000001');
insert into public.normalized_customers values
  ('00000000-0000-0000-0000-000000000101', '00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000010'),
  ('00000000-0000-0000-0000-000000000102', '00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000010');
insert into public.store_account_members values
  ('00000000-0000-0000-0000-000000000201', '00000000-0000-0000-0000-000000000001');
insert into public.store_order_holidays(id, company_id, territory_id, kind, weekday, source, label)
values ('00000000-0000-0000-0000-000000000301', '00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000010', 'weekly', 2, 'manual', '기존 권역 휴무');

\ir 2026-11-29-store-customer-weekly-holiday.sql

do $$
begin
  if not exists (
    select 1 from public.store_order_holidays
    where id = '00000000-0000-0000-0000-000000000301'
      and customer_id is null and created_by_member_id is null and created_by_user_id is null
  ) then raise exception 'existing territory holiday was not preserved'; end if;
end
$$;

insert into public.store_order_holidays(
  id, company_id, customer_id, kind, weekday, source, label, created_by_member_id
) values (
  '00000000-0000-0000-0000-000000000302', '00000000-0000-0000-0000-000000000001',
  '00000000-0000-0000-0000-000000000101', 'weekly', 1, 'manual', '매장 월요일 휴무',
  '00000000-0000-0000-0000-000000000201'
);
insert into public.store_order_holidays(
  id, company_id, customer_id, kind, weekday, source, label, created_by_user_id
) values (
  '00000000-0000-0000-0000-000000000303', '00000000-0000-0000-0000-000000000001',
  '00000000-0000-0000-0000-000000000102', 'weekly', 3, 'manual', '회사 설정 수요일 휴무',
  '00000000-0000-0000-0000-000000000901'
);

do $$
begin
  begin
    insert into public.store_order_holidays(id, company_id, customer_id, kind, weekday, source, label, created_by_user_id)
    values ('00000000-0000-0000-0000-000000000304', '00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000101', 'weekly', 1, 'manual', '중복', '00000000-0000-0000-0000-000000000901');
    raise exception 'duplicate customer weekday was accepted';
  exception when unique_violation then null; end;

  begin
    insert into public.store_order_holidays(id, company_id, customer_id, territory_id, kind, weekday, source, label, created_by_user_id)
    values ('00000000-0000-0000-0000-000000000305', '00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000101', '00000000-0000-0000-0000-000000000010', 'weekly', 4, 'manual', '잘못된 범위', '00000000-0000-0000-0000-000000000901');
    raise exception 'customer and territory were both accepted';
  exception when check_violation then null; end;

  begin
    insert into public.store_order_holidays(id, company_id, customer_id, kind, holiday_date, source, label, created_by_user_id)
    values ('00000000-0000-0000-0000-000000000306', '00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000101', 'date', date '2026-11-30', 'manual', '후속 범위', '00000000-0000-0000-0000-000000000901');
    raise exception 'customer date holiday was accepted in PR1';
  exception when check_violation then null; end;
end
$$;

insert into public.store_orders values
  ('00000000-0000-0000-0000-000000000401', '00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000101', date '2026-11-30', 'submitted'),
  ('00000000-0000-0000-0000-000000000402', '00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000101', date '2026-12-02', 'submitted'),
  ('00000000-0000-0000-0000-000000000403', '00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000102', date '2026-11-30', 'submitted'),
  ('00000000-0000-0000-0000-000000000404', '00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000101', date '2026-11-30', 'cancelled'),
  ('00000000-0000-0000-0000-000000000405', '00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000102', date '2026-12-01', 'received');

do $$
begin
  if (select count(*) from public.store_order_holiday_review_required_v1) <> 2 then
    raise exception 'unexpected review-required row count';
  end if;
  if not exists (select 1 from public.store_order_holiday_review_required_v1 where order_id = '00000000-0000-0000-0000-000000000401' and holiday_scope = 'customer') then
    raise exception 'customer closure did not flag existing order';
  end if;
  if not exists (select 1 from public.store_order_holiday_review_required_v1 where order_id = '00000000-0000-0000-0000-000000000405' and holiday_scope = 'territory') then
    raise exception 'territory closure did not flag existing order';
  end if;
  if exists (select 1 from public.store_order_holiday_review_required_v1 where order_id in ('00000000-0000-0000-0000-000000000402','00000000-0000-0000-0000-000000000403','00000000-0000-0000-0000-000000000404')) then
    raise exception 'nonmatching or inactive order was flagged';
  end if;
  if (select count(*) from public.store_orders) <> 5 then raise exception 'orders were mutated'; end if;
end
$$;

delete from public.store_order_holidays where customer_id is not null;
\ir 2026-11-29-store-customer-weekly-holiday.down.sql

do $$
begin
  if to_regclass('public.store_order_holiday_review_required_v1') is not null then raise exception 'view survived rollback'; end if;
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'store_order_holidays' and column_name = 'customer_id') then raise exception 'customer_id survived rollback'; end if;
  if not exists (select 1 from public.store_order_holidays where id = '00000000-0000-0000-0000-000000000301') then raise exception 'existing holiday was lost during rollback'; end if;
end
$$;
