begin;
lock table public.store_order_lines in access exclusive mode;
do $$ begin
  if exists (select 1 from public.store_order_lines where catalog_price_source is not null)
    then raise exception 'Preserve catalog price sources before rollback'; end if;
end $$;
alter table public.store_order_lines drop constraint store_order_lines_catalog_price_check, drop column catalog_price_source;
commit;
