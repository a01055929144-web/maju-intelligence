-- DOWN requires every catalog to be visible so an intentional hidden-price policy is not silently lost.
begin;
set local lock_timeout = '3s';
set local statement_timeout = '20s';
-- Keep the usage check and column removal in one exclusive section. Without this,
-- a concurrent save could enable hiding after the check and lose that policy.
lock table public.margin_templates in access exclusive mode;
do $$ begin
  if not exists(select 1 from information_schema.columns where table_schema='public' and table_name='margin_templates' and column_name='hide_prices') then
    raise exception 's3_catalog_price_visibility_not_applied';
  end if;
  if exists(select 1 from public.margin_templates where hide_prices) then
    raise exception 's3_catalog_price_visibility_in_use';
  end if;
end $$;
drop function public.catalog_price_visible_v1(uuid,uuid);
alter table public.margin_templates drop column hide_prices;
notify pgrst,'reload schema';
commit;
