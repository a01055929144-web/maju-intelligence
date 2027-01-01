begin;
set local lock_timeout = '5s';
lock table public.store_order_lines in access exclusive mode;
do $$ begin
  if exists (select 1 from public.store_order_lines where catalog_price_source is not null)
    then raise exception 'Preserve catalog price sources before rollback'; end if;
end $$;
alter table public.store_order_lines drop constraint store_order_lines_catalog_price_check, drop column catalog_price_source;
insert into public.admin_audit_logs(action, target_type, target_id, metadata)
values ('db_migration_reverted', 'store_order_lines', null,
  jsonb_build_object('file','20261231-erp-s2-price-source.down.sql','column','catalog_price_source'));
commit;
