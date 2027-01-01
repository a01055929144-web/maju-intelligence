-- S-2 심사용. 기존 주문은 출처를 소급 추정하지 않는다.
begin;
set local lock_timeout = '5s';
alter table public.store_order_lines
  add column catalog_price_source text,
  add constraint store_order_lines_catalog_price_check check (
    catalog_price_source is null or (
      catalog_price_source in ('agreement','catalog','base')
      and unit_price is not null and unit_price > 0 and not is_market_price
    )
  );
insert into public.admin_audit_logs(action, target_type, target_id, metadata)
values ('db_migration_applied', 'store_order_lines', null,
  jsonb_build_object('file','20261231-erp-s2-price-source.sql','column','catalog_price_source'));
commit;
