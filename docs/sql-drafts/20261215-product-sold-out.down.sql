-- 되돌리기: 품절로 표시된 상품이 하나라도 있으면 멈춘다(먼저 화면에서 판매 재개).
begin;
set local lock_timeout = '3s';
set local statement_timeout = '20s';
do $$ begin
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'product_catalog' and column_name = 'sold_out_at')
     and exists (select 1 from public.product_catalog where sold_out_at is not null) then
    raise exception 'product_sold_out_in_use';
  end if;
end $$;
alter table public.product_catalog drop column if exists sold_out_at;
notify pgrst, 'reload schema';
commit;
