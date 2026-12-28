-- Disposable draft rollback only. Refuse to discard any registered data.
begin;
lock table public.ad_store_events, public.ad_store_benefits, public.ad_region_groups in access exclusive mode;
do $$ begin
  if exists(select from public.ad_store_events) or exists(select from public.ad_store_benefits)
    or exists(select from public.ad_region_groups) then raise exception 'ad_inventory_not_empty'; end if;
end $$;
drop table public.ad_store_events;
drop table public.ad_store_benefits;
drop table public.ad_region_groups;
commit;
