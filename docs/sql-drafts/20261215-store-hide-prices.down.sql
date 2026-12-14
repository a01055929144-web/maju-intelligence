-- 되돌리기: 함수를 카탈로그 기준만으로 되돌리고 매장 칸을 지운다. 숨김을 켠 매장이 있으면 멈춘다(정책이 조용히 사라지지 않게).
begin;
set local lock_timeout = '3s';
set local statement_timeout = '20s';
lock table public.normalized_customers in share row exclusive mode;
do $$ begin
  if exists(select 1 from information_schema.columns where table_schema='public' and table_name='normalized_customers' and column_name='hide_prices')
     and exists(select 1 from public.normalized_customers where hide_prices) then
    raise exception 'store_hide_prices_in_use';
  end if;
end $$;
create or replace function public.catalog_price_visible_v1(p_company uuid,p_customer uuid) returns boolean
language sql stable security invoker set search_path=public,pg_temp as $$
  select coalesce((
    select not m.hide_prices
      from public.normalized_customers c
      left join public.margin_templates m
        on m.company_id=c.company_id and m.id=c.margin_template_id and m.archived_at is null
     where c.company_id=p_company and c.id=p_customer
  ),true)
$$;
revoke all on function public.catalog_price_visible_v1(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.catalog_price_visible_v1(uuid,uuid) to service_role;
alter table public.normalized_customers drop column if exists hide_prices;
notify pgrst,'reload schema';
commit;
