-- 1/1 대표: "카카오톡으로 가입하면 전체 상품의 단가도 검색해서 주문할 수 있어야" → 유통사별 '가입 즉시 가격 공개'.
-- 켠 유통사: 사용 중(active) 매장은 사업자 확인·가격 공개 확인 전이어도 가격이 보이고 주문 가능.
-- 끈 유통사(기본): 지금 규칙 그대로(사업자 확인 + 유통사 가격 공개 확인).
begin;
set local lock_timeout = '5s';

create table public.company_store_price_policy (
  company_id uuid primary key references public.companies(id) on delete cascade,
  open_on_signup boolean not null default false,
  updated_at timestamptz not null default now(),
  note text
);
alter table public.company_store_price_policy enable row level security;
revoke all on public.company_store_price_policy from anon, authenticated;
grant select, insert, update on public.company_store_price_policy to service_role;

create or replace function public.store_price_visible_v1(p_company uuid, p_store_account uuid)
returns boolean language sql stable set search_path to 'public', 'pg_temp' as $function$
  select exists(select 1 from public.store_accounts a
    where a.company_id=p_company and a.id=p_store_account and a.status='active'
      and (
        (a.business_status<>'registration_pending' and a.price_visibility_status='confirmed')
        or exists(select 1 from public.company_store_price_policy p where p.company_id=a.company_id and p.open_on_signup)
      ))
$function$;
revoke all on function public.store_price_visible_v1(uuid,uuid) from public, anon, authenticated;
grant execute on function public.store_price_visible_v1(uuid,uuid) to service_role;

-- 파일럿 두 곳 켜기(제이에스리테일 · 중앙식자재)
insert into public.company_store_price_policy(company_id, open_on_signup, note) values
  ('04ebb7bb-8da0-4723-8211-f2a947939344', true, '2027-01-01 대표 지시: 카카오 가입 즉시 가격 공개'),
  ('b880a864-621f-4b9c-8b1d-5dab71cae51b', true, '2027-01-01 대표 지시: 카카오 가입 즉시 가격 공개');

insert into public.admin_audit_logs(action, target_type, target_id, metadata)
values ('store_price_open_on_signup_enabled', 'company_store_price_policy', null,
  jsonb_build_object('companies', jsonb_build_array('04ebb7bb-8da0-4723-8211-f2a947939344','b880a864-621f-4b9c-8b1d-5dab71cae51b'), 'source', '20270101-store-price-open-on-signup.sql'));
commit;
