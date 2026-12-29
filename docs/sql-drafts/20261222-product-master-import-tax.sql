-- 격리 검토용. 기존 마스터 RPC만 교체. 실행 권한과 이력 테이블 유지.
begin;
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
         nullif(btrim(r.supplier), '') as supplier, r."productId" as product_id, r."taxType" as tax_type
    from jsonb_to_recordset(p_rows) as r(code text, "sourceName" text, name text, spec text, unit text, supplier text, "productId" uuid, "taxType" text);

  if exists (select 1 from master_rows where tax_type not in ('taxable', 'exempt') or coalesce(code, '') = '' or length(code) > 80 or code ~ '^P-[0-9]{6,}$' or coalesce(name, '') = '' or coalesce(source_name, '') = '') then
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
           'defaultSupplierId', p.default_supplier_id, 'taxFilled', p.tax_type is null and m.tax_type is not null, 'appliedTax', m.tax_type) order by m.code), '[]'::jsonb)
    into v_before
    from master_rows m
    join public.product_catalog p on p.company_id = p_company and p.id = m.product_id
    left join public.product_suppliers s on s.company_id = p_company and s.name = m.supplier
   where (p.tax_type is null and m.tax_type is not null) or p.product_code is distinct from m.code or (s.id is not null and p.default_supplier_id is distinct from s.id);

  update public.product_catalog p
     set tax_type = coalesce(p.tax_type, m.tax_type), product_code = m.code, default_supplier_id = coalesce(s.id, p.default_supplier_id)
    from master_rows m
    left join public.product_suppliers s on s.company_id = p_company and s.name = m.supplier
   where p.company_id = p_company and p.id = m.product_id
     and ((p.tax_type is null and m.tax_type is not null) or p.product_code is distinct from m.code or (s.id is not null and p.default_supplier_id is distinct from s.id));
  get diagnostics v_updated = row_count;

  with made as (
    insert into public.product_catalog(company_id, source, source_key, product_code, canonical_name, purchase_product_name,
      purchase_spec, sales_spec, purchase_unit, sales_unit, tax_type, purchase_price, match_status, is_active, auto_activate, default_supplier_id, created_by_name)
    select p_company, 'erp_master', 'erp:' || m.code, m.code, m.name, m.source_name, m.spec, m.spec,
           coalesce(m.unit, 'EA'), m.unit, m.tax_type, 0, 'matched', false, true, s.id, nullif(btrim(p_actor), '')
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
     set tax_type = case when b."taxFilled" and p.tax_type = b."appliedTax" then null else p.tax_type end,
         product_code = b."productCode",
         default_supplier_id = (select s.id from public.product_suppliers s where s.company_id = p_company and s.id = b."defaultSupplierId")
    from jsonb_to_recordset(v_row.before_rows) as b(id uuid, "productCode" text, "newCode" text, "defaultSupplierId" uuid, "taxFilled" boolean, "appliedTax" text)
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
notify pgrst, 'reload schema';
commit;
