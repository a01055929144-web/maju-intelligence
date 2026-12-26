-- 12/22 ERP 품목 마스터: ERP 품목코드를 MAJU 품목코드로 쓰고, 마스터에만 있는 상품은 숨김으로 등록한다.
-- * 자동 번호(P-000001)만 ERP 코드로 한 번 바꿀 수 있다. ERP 코드가 된 뒤에는 지금처럼 바꿀 수 없다.
-- * 숨김으로 등록한 상품은 매입 이력에 처음 들어올 때 사용 상태로 바뀐다. 사람이 직접 숨긴 상품은 켜지 않는다.
-- * 주문·이력·매입처 연결은 상품 id로 묶여 있어 바뀌지 않는다. 발행한 전표의 코드도 그대로다.
-- 이 파일은 구조와 함수만 만든다. 상품 데이터는 화면에서 미리보기를 확인하고 저장할 때 바뀐다.
-- Draft only; do not run without DB approval.
begin;
set local lock_timeout = '5s';

alter table public.product_catalog
  add column if not exists default_supplier_id uuid,
  add column if not exists auto_activate boolean not null default false;
comment on column public.product_catalog.default_supplier_id is 'ERP 마스터의 기본 구매처';
comment on column public.product_catalog.auto_activate is 'true면 매입 이력에 처음 들어올 때 사용 상태로 바꾼다. 사용 상태를 바꾸면 false가 된다';
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'product_catalog_default_supplier_fk') then
    alter table public.product_catalog add constraint product_catalog_default_supplier_fk
      foreign key (company_id, default_supplier_id) references public.product_suppliers(company_id, id)
      on delete set null (default_supplier_id);
  end if;
end $$;
create index if not exists product_catalog_default_supplier_idx on public.product_catalog(company_id, default_supplier_id) where default_supplier_id is not null;

create table if not exists public.product_master_imports (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  file_name text not null check (length(btrim(file_name)) between 1 and 255),
  actor_name text,
  status text not null default 'applied' check (status in ('applied','restored')),
  updated_count integer not null default 0,
  created_count integer not null default 0,
  before_rows jsonb not null default '[]'::jsonb,
  created_ids uuid[] not null default '{}',
  created_at timestamptz not null default now(),
  restored_at timestamptz
);
create index if not exists product_master_imports_company_idx on public.product_master_imports(company_id, created_at desc);
alter table public.product_master_imports enable row level security;
revoke all on public.product_master_imports from public, anon, authenticated;
grant select, insert, update on public.product_master_imports to service_role;

create or replace function public.product_catalog_lock_product_code() returns trigger
language plpgsql set search_path = public as $$
begin
  if old.product_code is null or new.product_code is not distinct from old.product_code then return new; end if;
  if current_setting('maju.product_master_restore', true) = 'on' then return new; end if;
  -- 자동 번호 → ERP 코드만 허용한다.
  if old.product_code ~ '^P-[0-9]{6,}$' and new.product_code is not null and new.product_code !~ '^P-[0-9]{6,}$' then return new; end if;
  raise exception '품목코드는 변경할 수 없습니다 (%).', old.product_code;
end $$;

create or replace function public.product_catalog_clear_auto_activate() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.is_active is distinct from old.is_active then new.auto_activate := false; end if;
  return new;
end $$;
drop trigger if exists product_catalog_clear_auto_activate on public.product_catalog;
create trigger product_catalog_clear_auto_activate before update of is_active on public.product_catalog
  for each row execute function public.product_catalog_clear_auto_activate();

create or replace function public.activate_purchased_master_products() returns trigger
language plpgsql set search_path = public as $$
begin
  update public.product_catalog p set is_active = true, updated_at = now()
   where p.auto_activate and not p.is_active
     and exists (select 1 from new_rows r where r.company_id = p.company_id and r.product_catalog_id = p.id and coalesce(r.quantity, 1) > 0);
  return null;
end $$;
drop trigger if exists activate_purchased_master_products_insert on public.purchase_receipt_lines;
create trigger activate_purchased_master_products_insert after insert on public.purchase_receipt_lines
  referencing new table as new_rows for each statement execute function public.activate_purchased_master_products();
drop trigger if exists activate_purchased_master_products_update on public.purchase_receipt_lines;
create trigger activate_purchased_master_products_update after update on public.purchase_receipt_lines
  referencing new table as new_rows for each statement execute function public.activate_purchased_master_products();

-- p_rows: [{code, sourceName, name, spec, unit, supplier, productId|null}]. productId가 있으면 기존 상품에 코드를 넣고, 없으면 숨김 상품을 만든다.
create or replace function public.apply_product_master(p_company uuid, p_file_name text, p_actor text, p_rows jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare
  v_import uuid := gen_random_uuid();
  v_before jsonb;
  v_created uuid[];
  v_updated integer;
  v_bad text;
begin
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) not between 1 and 5000 then
    raise exception 'product_master_invalid_rows';
  end if;
  -- 매입가 저장과 같은 회사 행을 잠가 동시에 실행되지 않게 한다.
  perform 1 from public.companies where id = p_company for update;
  if not found then raise exception 'product_master_company_missing'; end if;

  drop table if exists pg_temp.master_rows;
  create temp table master_rows on commit drop as
  select btrim(r.code) as code, btrim(r."sourceName") as source_name, btrim(r.name) as name,
         nullif(btrim(r.spec), '') as spec, nullif(btrim(r.unit), '') as unit,
         nullif(btrim(r.supplier), '') as supplier, r."productId" as product_id
    from jsonb_to_recordset(p_rows) as r(code text, "sourceName" text, name text, spec text, unit text, supplier text, "productId" uuid);

  if exists (select 1 from master_rows where coalesce(code, '') = '' or length(code) > 80 or code ~ '^P-[0-9]{6,}$' or coalesce(name, '') = '' or coalesce(source_name, '') = '') then
    raise exception 'product_master_invalid_rows';
  end if;
  select code into v_bad from master_rows group by code having count(*) > 1 limit 1;
  if found then raise exception 'product_master_duplicate_code: %', v_bad; end if;
  if exists (select 1 from master_rows where product_id is not null group by product_id having count(*) > 1) then raise exception 'product_master_duplicate_product'; end if;
  if exists (select 1 from master_rows m where m.product_id is not null and not exists (
      select 1 from public.product_catalog p where p.company_id = p_company and p.id = m.product_id)) then
    raise exception 'product_master_product_missing';
  end if;
  select m.code into v_bad from master_rows m join public.product_catalog p on p.company_id = p_company and p.product_code = m.code
   where p.id is distinct from m.product_id limit 1;
  if found then raise exception 'product_master_code_conflict: %', v_bad; end if;

  insert into public.product_suppliers(company_id, name)
  select distinct p_company, supplier from master_rows where supplier is not null
  on conflict (company_id, name) do nothing;

  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'productCode', p.product_code, 'newCode', m.code,
           'defaultSupplierId', p.default_supplier_id) order by m.code), '[]'::jsonb)
    into v_before
    from master_rows m
    join public.product_catalog p on p.company_id = p_company and p.id = m.product_id
    left join public.product_suppliers s on s.company_id = p_company and s.name = m.supplier
   where p.product_code is distinct from m.code or (s.id is not null and p.default_supplier_id is distinct from s.id);

  update public.product_catalog p
     set product_code = m.code, default_supplier_id = coalesce(s.id, p.default_supplier_id)
    from master_rows m
    left join public.product_suppliers s on s.company_id = p_company and s.name = m.supplier
   where p.company_id = p_company and p.id = m.product_id
     and (p.product_code is distinct from m.code or (s.id is not null and p.default_supplier_id is distinct from s.id));
  get diagnostics v_updated = row_count;

  with made as (
    insert into public.product_catalog(company_id, source, source_key, product_code, canonical_name, purchase_product_name,
      purchase_spec, sales_spec, purchase_unit, sales_unit, purchase_price, match_status, is_active, auto_activate, default_supplier_id, created_by_name)
    select p_company, 'erp_master', 'erp:' || m.code, m.code, m.name, m.source_name, m.spec, m.spec,
           coalesce(m.unit, 'EA'), m.unit, 0, 'matched', false, true, s.id, nullif(btrim(p_actor), '')
      from master_rows m
      left join public.product_suppliers s on s.company_id = p_company and s.name = m.supplier
     where m.product_id is null
    returning id)
  select coalesce(array_agg(id), '{}') into v_created from made;

  if v_updated = 0 and cardinality(v_created) = 0 then
    return jsonb_build_object('importId', null, 'updated', 0, 'created', 0);
  end if;
  insert into public.product_master_imports(id, company_id, file_name, actor_name, updated_count, created_count, before_rows, created_ids)
  values (v_import, p_company, p_file_name, nullif(btrim(p_actor), ''), v_updated, cardinality(v_created), v_before, v_created);
  return jsonb_build_object('importId', v_import, 'updated', v_updated, 'created', cardinality(v_created));
end $$;

-- 가장 최근 반영만 되돌린다. 이미 매입했거나 사람이 켠 상품은 지우지 않고 남긴다.
create or replace function public.restore_product_master_import(p_company uuid, p_import uuid) returns jsonb
language plpgsql set search_path = public as $$
declare v_row public.product_master_imports%rowtype; v_codes integer; v_deleted integer;
begin
  perform 1 from public.companies where id = p_company for update;
  select * into v_row from public.product_master_imports where company_id = p_company and status = 'applied' order by created_at desc, id desc limit 1 for update;
  if not found or v_row.id <> p_import then raise exception 'product_master_restore_not_latest'; end if;
  perform set_config('maju.product_master_restore', 'on', true);
  update public.product_catalog p
     set product_code = b."productCode",
         default_supplier_id = (select s.id from public.product_suppliers s where s.company_id = p_company and s.id = b."defaultSupplierId")
    from jsonb_to_recordset(v_row.before_rows) as b(id uuid, "productCode" text, "newCode" text, "defaultSupplierId" uuid)
   where p.company_id = p_company and p.id = b.id and p.product_code = b."newCode";
  get diagnostics v_codes = row_count;
  perform set_config('maju.product_master_restore', 'off', true);
  delete from public.product_catalog p
   where p.company_id = p_company and p.id = any (v_row.created_ids) and p.auto_activate and not p.is_active
     and not exists (select 1 from public.purchase_receipt_lines r where r.company_id = p_company and r.product_catalog_id = p.id);
  get diagnostics v_deleted = row_count;
  update public.product_master_imports set status = 'restored', restored_at = now() where id = v_row.id;
  return jsonb_build_object('restoredCodes', v_codes, 'deleted', v_deleted, 'kept', cardinality(v_row.created_ids) - v_deleted);
end $$;

revoke all on function public.apply_product_master(uuid, text, text, jsonb), public.restore_product_master_import(uuid, uuid) from public, anon, authenticated;
grant execute on function public.apply_product_master(uuid, text, text, jsonb), public.restore_product_master_import(uuid, uuid) to service_role;
revoke all on function public.product_catalog_clear_auto_activate(), public.activate_purchased_master_products() from public, anon, authenticated;
notify pgrst, 'reload schema';
commit;
