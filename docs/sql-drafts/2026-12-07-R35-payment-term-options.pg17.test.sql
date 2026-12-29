\set ON_ERROR_STOP on
do $$ begin
  if not exists(select 1 from pg_roles where rolname='anon') then create role anon nologin; end if;
  if not exists(select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin; end if;
  if not exists(select 1 from pg_roles where rolname='service_role') then create role service_role nologin; end if;
end $$;
create table public.companies(id uuid primary key);
create table public.normalized_customers(
  id uuid primary key,
  company_id uuid not null references public.companies(id) on delete cascade
);
insert into public.companies values ('00000000-0000-4000-8000-000000000001');

\ir 2026-12-07-R35-payment-term-options.sql

insert into public.companies values ('00000000-0000-4000-8000-000000000002');
insert into public.normalized_customers values
  ('10000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001');

do $$
declare
  a constant uuid := '00000000-0000-4000-8000-000000000001';
  b constant uuid := '00000000-0000-4000-8000-000000000002';
begin
  -- 기존 회사와 새 회사 모두 기본 선택지 3개
  assert (select string_agg(label, ',' order by sort_order) from public.company_payment_terms where company_id = a)
    = '선불,주말 결제,월말 결제';
  assert (select count(*) from public.company_payment_terms where company_id = b) = 3;

  update public.normalized_customers set payment_term_id =
    (select id from public.company_payment_terms where company_id = a and label = '선불');
  begin
    update public.normalized_customers set payment_term_id =
      (select id from public.company_payment_terms where company_id = b and label = '선불');
    raise exception 'other_company_term_saved';
  exception when foreign_key_violation then null; end;
  begin
    insert into public.company_payment_terms (company_id, label) values (a, '선불');
    raise exception 'duplicate_label_saved';
  exception when unique_violation then null; end;
  begin
    insert into public.company_payment_terms (company_id, label) values (a, '  ');
    raise exception 'blank_label_saved';
  exception when check_violation then null; end;

  assert not has_table_privilege('anon', 'public.company_payment_terms', 'select');
  assert not has_table_privilege('authenticated', 'public.company_payment_terms', 'select');
  assert not has_table_privilege('service_role', 'public.company_payment_terms', 'delete');

  -- 회사를 지우면 거래처·선택지가 함께 지워진다
  delete from public.companies where id = a;
  assert not exists(select 1 from public.company_payment_terms where company_id = a);
end $$;

\ir 2026-12-07-R35-payment-term-options.down.sql
do $$ begin
  assert to_regclass('public.company_payment_terms') is null;
  assert not exists(select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'normalized_customers' and column_name = 'payment_term_id');
end $$;
