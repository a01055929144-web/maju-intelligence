-- 매장별 단가 노출/숨김(2026-12-14 대표 결정). Draft only; do not run without DB approval.
-- 매장(거래처)마다 기본 설정으로 단가를 숨길 수 있다. 카탈로그 숨김 또는 매장 숨김 중 하나라도 켜면 그 매장 화면에서 단가·주문 금액을 숨긴다.
begin;
set local lock_timeout = '3s';
set local statement_timeout = '20s';

do $$ begin
  if to_regprocedure('public.catalog_price_visible_v1(uuid,uuid)') is null then
    raise exception 'store_hide_prices_requires_s3';
  end if;
end $$;

alter table public.normalized_customers add column if not exists hide_prices boolean not null default false;

create or replace function public.catalog_price_visible_v1(p_company uuid,p_customer uuid) returns boolean
language sql stable security invoker set search_path=public,pg_temp as $$
  select coalesce((
    select not (coalesce(c.hide_prices,false) or coalesce(m.hide_prices,false))
      from public.normalized_customers c
      left join public.margin_templates m
        on m.company_id=c.company_id and m.id=c.margin_template_id and m.archived_at is null
     where c.company_id=p_company and c.id=p_customer
  ),true)
$$;
revoke all on function public.catalog_price_visible_v1(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.catalog_price_visible_v1(uuid,uuid) to service_role;
notify pgrst,'reload schema';
commit;
