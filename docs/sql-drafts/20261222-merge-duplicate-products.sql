-- 12/22 제이에스리테일 중복 상품 9묶음 합치기 (대표 확인: 2026-12-22 14:07 KST).
-- 합칠 상품 13개의 매입처 연결과 매입 이력을 남길 상품으로 옮기고, 합칠 상품은 판매중지로 바꾼다. 상품 행은 지우지 않는다.
-- 현재 매입가·판매가·주문·재고·견적은 바꾸지 않는다. 합칠 상품을 쓰는 다른 표가 하나라도 있으면 전체를 중단한다.
-- '혼다시(다시노모도)'와 '혼다시(아지노모도)'는 다른 상품이므로 서로 합치지 않는다.
-- 바꾸기 전 값은 백업 표에 남기며 down으로 되돌릴 수 있다. 다시 실행해도 바뀌는 것이 없다.
-- Draft only; do not run without DB approval.
begin;
set local lock_timeout = '5s';

create table if not exists public.product_merge_backup_20261222 (
  kind text not null check (kind in ('product','match_moved','match_deleted','receipt','supplier_cost')),
  row_id uuid not null,
  company_id uuid not null,
  before_row jsonb not null,
  kept_product_id uuid,
  backed_up_at timestamptz not null default now(),
  primary key (kind, row_id)
);
alter table public.product_merge_backup_20261222 enable row level security;
revoke all on public.product_merge_backup_20261222 from public, anon, authenticated;
grant select, insert, delete on public.product_merge_backup_20261222 to service_role;

do $merge$
declare
  v_company constant uuid := '04ebb7bb-8da0-4723-8211-f2a947939344';
  v_ref record;
  v_count bigint;
begin
  if exists (select 1 from public.product_merge_backup_20261222) then
    raise notice 'product merge 20261222 already applied';
    return;
  end if;
  -- 매입가 저장·되돌리기 함수와 같은 회사 행을 잠가 동시에 실행되지 않게 한다.
  perform 1 from public.companies where id = v_company for update;
  if not found then raise exception 'company_not_found'; end if;

  create temp table merge_map on commit drop as
  select o.id as old_id, k.id as keep_id, m.old_code
    from (values
      ('P-000770','P-000874','한련화(야채)'), ('P-000773','P-000874','한련화(야채)'), ('P-000781','P-000874','한련화(야채)'),
      ('P-000755','P-000843','춘장(진미/짜장)'), ('P-000776','P-000843','춘장(진미/짜장)'),
      ('P-000774','P-000758','생/캐슈넛/베트남'), ('P-000777','P-000758','생/캐슈넛/베트남'),
      ('P-000775','P-000757','혼다시(다시노모도)'),
      ('P-000766','P-000894','혼다시(아지노모도)'),
      ('P-000866','P-000892','피칸홀'),
      ('P-000068','P-000771','비타민(2kg)'),
      ('P-000067','P-000772','적근대(2kg)'),
      ('P-000789','P-000935','스파게티(데체코/12번)')
    ) as m(old_code, keep_code, name_prefix)
    join public.product_catalog o on o.company_id = v_company and o.product_code = m.old_code
      and o.is_active and starts_with(o.canonical_name, m.name_prefix)
    join public.product_catalog k on k.company_id = v_company and k.product_code = m.keep_code
      and k.is_active and starts_with(k.canonical_name, m.name_prefix)
      and k.tax_type is not distinct from o.tax_type;
  if (select count(*) from merge_map) <> 13 then
    raise exception 'merge_products_changed: expected 13, found %', (select count(*) from merge_map);
  end if;

  -- 주문·재고·견적·약속가 등 옮기지 않는 표에서 쓰기 시작했으면 중단한다.
  for v_ref in
    select c.conrelid::regclass as tbl, a.attname as col
      from pg_constraint c
      join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any (c.conkey)
     where c.contype = 'f' and c.confrelid = 'public.product_catalog'::regclass and a.attname <> 'company_id'
       and c.conrelid not in ('public.supplier_product_matches'::regclass, 'public.purchase_receipt_lines'::regclass, 'public.pricing_items'::regclass)
  loop
    execute format('select count(*) from %s where %I in (select old_id from merge_map)', v_ref.tbl, v_ref.col) into v_count;
    if v_count > 0 then raise exception 'merge_product_in_use: %.% (%)', v_ref.tbl, v_ref.col, v_count; end if;
  end loop;

  insert into public.product_merge_backup_20261222(kind, row_id, company_id, before_row, kept_product_id)
  select 'product', p.id, p.company_id, jsonb_build_object('isActive', p.is_active), m.keep_id
    from public.product_catalog p join merge_map m on m.old_id = p.id
  union all
  select 'match_moved', s.id, s.company_id, to_jsonb(s), m.keep_id
    from public.supplier_product_matches s join merge_map m on m.old_id = s.product_catalog_id
   where s.company_id = v_company and s.match_status in ('auto','confirmed')
  union all
  select 'receipt', r.id, r.company_id, jsonb_build_object('productCatalogId', r.product_catalog_id), m.keep_id
    from public.purchase_receipt_lines r join merge_map m on m.old_id = r.product_catalog_id
   where r.company_id = v_company;

  -- 판매중지될 상품을 가리키는 후보, 그리고 옮길 연결과 겹치는 후보를 지운다.
  insert into public.product_merge_backup_20261222(kind, row_id, company_id, before_row)
  select 'match_deleted', s.id, s.company_id, to_jsonb(s)
    from public.supplier_product_matches s
   where s.company_id = v_company and s.match_status not in ('auto','confirmed')
     and (s.product_catalog_id in (select old_id from merge_map)
       or exists (select 1 from public.product_merge_backup_20261222 b
                   where b.kind = 'match_moved' and b.kept_product_id = s.product_catalog_id
                     and (b.before_row->>'supplier_product_id')::uuid = s.supplier_product_id));
  delete from public.supplier_product_matches s
   using public.product_merge_backup_20261222 b
   where b.kind = 'match_deleted' and b.row_id = s.id;

  update public.supplier_product_matches s
     set product_catalog_id = b.kept_product_id, updated_at = now()
    from public.product_merge_backup_20261222 b
   where b.kind = 'match_moved' and b.row_id = s.id;

  update public.purchase_receipt_lines r
     set product_catalog_id = b.kept_product_id
    from public.product_merge_backup_20261222 b
   where b.kind = 'receipt' and b.row_id = r.id;

  -- 비타민·적근대의 11월 초 단가가 남길 상품의 '최저 매입가 후보'로 다시 제안되지 않게 확정만 해제한다. 단가 값은 그대로 둔다.
  insert into public.product_merge_backup_20261222(kind, row_id, company_id, before_row)
  select 'supplier_cost', sp.id, sp.company_id, jsonb_build_object('costConfirmed', sp.cost_confirmed)
    from public.supplier_products sp
    join public.product_merge_backup_20261222 b on b.kind = 'match_moved' and (b.before_row->>'supplier_product_id')::uuid = sp.id
    join merge_map m on m.old_id = (b.before_row->>'product_catalog_id')::uuid
   where sp.company_id = v_company and m.old_code in ('P-000068','P-000067') and sp.cost_confirmed;
  update public.supplier_products sp
     set cost_confirmed = false, updated_at = now()
    from public.product_merge_backup_20261222 b
   where b.kind = 'supplier_cost' and b.row_id = sp.id;

  update public.product_catalog p
     set is_active = false, updated_at = now()
    from merge_map m
   where p.company_id = v_company and p.id = m.old_id;
end
$merge$;

commit;
