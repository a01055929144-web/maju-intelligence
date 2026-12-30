-- ERP-35 검토용 down. 데이터가 있으면 삭제하지 않고 중지한다.
begin;
lock table public.purchase_orders, public.purchase_order_lines in access exclusive mode;
do $$
begin
  if exists (select 1 from public.purchase_orders) or exists (select 1 from public.purchase_order_lines) then
    raise exception 'erp35_orders_not_empty';
  end if;
end $$;
drop function public.save_purchase_order(uuid,uuid,integer,text,jsonb,jsonb,text);
drop table public.purchase_order_lines;
drop table public.purchase_orders;
drop index public.erp35_supplier_product_scope_uq;
commit;
