\set ON_ERROR_STOP on
do $$ begin
  if not exists(select 1 from pg_roles where rolname='anon') then create role anon nologin; end if;
  if not exists(select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin; end if;
  if not exists(select 1 from pg_roles where rolname='service_role') then create role service_role nologin; end if;
end $$;
create table public.normalized_customers(id uuid primary key, company_id uuid not null);
create table public.pricing_documents(id uuid primary key, company_id uuid not null, kind text not null, archived_at timestamptz);
create table public.pricing_document_versions(
  id uuid primary key, company_id uuid not null, document_id uuid not null, content jsonb not null, published_at timestamptz
);
create table public.customer_pricing_document_links(
  id uuid primary key default gen_random_uuid(), company_id uuid not null, customer_id uuid not null,
  document_id uuid not null, document_version_id uuid not null, document_kind text not null,
  price_priority smallint not null, active boolean not null default true,
  linked_at timestamptz not null default clock_timestamp(), ended_at timestamptz
);
create unique index on public.customer_pricing_document_links(company_id,customer_id,document_kind) where active;
create table public.admin_audit_logs(
  id uuid primary key default gen_random_uuid(), actor_user_id uuid, company_id uuid, action text not null,
  target_type text, target_id uuid, metadata jsonb not null default '{}'
);

\ir 2026-12-07-R35-assign-price-sheet.sql

-- 회사 a(…01), b(…02). 거래처 1곳. 문서: 1·2 정상, 3 만료, 4 가격 숨김, 5 견적, 6 보관, 7 다른 회사, 8 미발행
insert into public.normalized_customers values
  ('10000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001');
insert into public.pricing_documents
select ('20000000-0000-4000-8000-00000000000'||n)::uuid,
  case when n = 7 then '00000000-0000-4000-8000-000000000002'::uuid else '00000000-0000-4000-8000-000000000001'::uuid end,
  case when n = 5 then 'quote' else 'sheet' end,
  case when n = 6 then now() end
from generate_series(1,8) n;
insert into public.pricing_document_versions
select ('30000000-0000-4000-8000-00000000000'||right(d.id::text,1))::uuid, d.company_id, d.id,
  jsonb_build_object('validUntil', case when right(d.id::text,1)='3' then '2000-01-01' else '2999-01-01' end,
    'showPrice', right(d.id::text,1)<>'4'),
  case when right(d.id::text,1)<>'8' then now() end
from public.pricing_documents d;
insert into public.customer_pricing_document_links(company_id,customer_id,document_id,document_version_id,document_kind,price_priority) values
  ('00000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001',
   '20000000-0000-4000-8000-000000000005','30000000-0000-4000-8000-000000000005','quote',1);

do $$
declare
  c constant uuid := '00000000-0000-4000-8000-000000000001';
  s constant uuid := '10000000-0000-4000-8000-000000000001';
  actor constant uuid := '40000000-0000-4000-8000-000000000001';
  r jsonb;
  bad record;
begin
  r := public.assign_customer_price_sheet_v1(c, s, '20000000-0000-4000-8000-000000000001', actor, ' 합성 담당 ');
  assert (r->>'changed')::boolean;
  -- 같은 단가표를 다시 지정하면 바뀌지 않고 기록도 늘지 않는다
  r := public.assign_customer_price_sheet_v1(c, s, '20000000-0000-4000-8000-000000000001', actor, '합성 담당');
  assert not (r->>'changed')::boolean;
  assert (select count(*) from public.admin_audit_logs) = 1;
  -- 매장 수락으로 생긴 같은 판 연결은 '지정'으로 다시 만든다
  update public.customer_pricing_document_links set assigned_by_staff = false where document_kind='sheet';
  r := public.assign_customer_price_sheet_v1(c, s, '20000000-0000-4000-8000-000000000001', actor, '합성 담당');
  assert (r->>'changed')::boolean;
  assert (select assigned_by_staff from public.customer_pricing_document_links where document_kind='sheet' and active);
  assert not (select assigned_by_staff from public.customer_pricing_document_links where document_kind='quote');

  r := public.assign_customer_price_sheet_v1(c, s, '20000000-0000-4000-8000-000000000002', actor, '합성 담당');
  assert (select count(*) from public.customer_pricing_document_links where document_kind='sheet' and active) = 1;
  assert (select document_id from public.customer_pricing_document_links where document_kind='sheet' and active)
    = '20000000-0000-4000-8000-000000000002';
  assert exists(select 1 from public.customer_pricing_document_links
    where document_id='20000000-0000-4000-8000-000000000001' and not active and ended_at is not null);
  assert exists(select 1 from public.customer_pricing_document_links where document_kind='quote' and active);
  assert exists(select 1 from public.admin_audit_logs
    where metadata->>'previousDocumentId'='20000000-0000-4000-8000-000000000001' and target_id=s);

  for bad in select * from (values
    ('3','price_sheet_expired'), ('4','price_sheet_hides_price'), ('5','price_sheet_not_available'),
    ('6','price_sheet_not_available'), ('7','price_sheet_not_available'), ('8','price_sheet_not_available')
  ) as t(n, code) loop
    begin
      perform public.assign_customer_price_sheet_v1(c, s, ('20000000-0000-4000-8000-00000000000'||bad.n)::uuid, actor, 'x');
      raise exception 'accepted_bad_document_%', bad.n;
    exception when raise_exception then assert sqlerrm = bad.code, sqlerrm; end;
  end loop;
  begin
    perform public.assign_customer_price_sheet_v1('00000000-0000-4000-8000-000000000002', s,
      '20000000-0000-4000-8000-000000000007', actor, 'x');
    raise exception 'other_company_customer_assigned';
  exception when raise_exception then assert sqlerrm = 'price_sheet_customer_not_found'; end;

  assert (select document_id from public.customer_pricing_document_links where document_kind='sheet' and active)
    = '20000000-0000-4000-8000-000000000002';
  assert not has_function_privilege('anon','public.assign_customer_price_sheet_v1(uuid,uuid,uuid,uuid,text)','execute');
  assert not has_function_privilege('authenticated','public.assign_customer_price_sheet_v1(uuid,uuid,uuid,uuid,text)','execute');
end $$;

\ir 2026-12-07-R35-assign-price-sheet.down.sql
do $$ begin
  assert to_regprocedure('public.assign_customer_price_sheet_v1(uuid,uuid,uuid,uuid,text)') is null;
end $$;
