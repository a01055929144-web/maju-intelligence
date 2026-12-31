-- S-2 심사용. 기존 주문은 출처를 소급 추정하지 않는다.
alter table public.store_order_lines
  add column catalog_price_source text,
  add constraint store_order_lines_catalog_price_check check (
    catalog_price_source is null or (
      catalog_price_source in ('agreement','catalog','base')
      and unit_price is not null and unit_price > 0 and not is_market_price
    )
  );
