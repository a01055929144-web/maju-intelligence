-- ERP-28 검토 초안. 기존 ERP-19에서 참조하는 별칭 배열이 없는 경우에만 추가.
alter table public.product_suppliers
  add column if not exists aliases text[] not null default '{}';
