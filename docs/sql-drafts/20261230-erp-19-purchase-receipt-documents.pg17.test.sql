-- ERP-19 PG17 synthetic test. 모든 데이터는 가짜다(회사·매입처·상품 이름 포함).
-- 스키마: 운영(fcmdvveqmcgtioelzqun)에서 2026-12-30 읽은 열·제약 중 이 RPC와 의존 함수가 쓰는 것만 옮겼다.
-- 함수: 운영 pg_get_functiondef 본문을 그대로 복사했다. 단순화한 것은 아래 둘뿐이다.
--   * refresh_purchase_price_from_receipts: 매입가 갱신 본체 대신 호출 기록만 남기는 대역(E2 가드 검증용).
--   * pricing_p0_command: no-op 대역.
--   * snapshot_business_document_payment_due 는 매출 전표에서만 동작하므로 store_order_customer_rules 없이 그대로 복사.
\set ON_ERROR_STOP 1
set client_min_messages = warning;

do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin; end if;
end $$;
grant usage on schema public to anon, authenticated, service_role;

create table public.product_catalog (
  id uuid primary key default gen_random_uuid(), company_id uuid not null,
  purchase_unit text, purchase_price numeric, sales_unit text, product_code text, tax_type text,
  unique (company_id, id));

create table public.product_suppliers (
  id uuid primary key default gen_random_uuid(), company_id uuid not null, name text not null,
  aliases text[] not null default '{}', is_active boolean not null default true,
  business_number text, representative_name text, contact_phone text, address text, address_detail text,
  unique (company_id, id), unique (company_id, name),
  constraint product_suppliers_name_check check (length(btrim(name)) > 0));

create table public.supplier_products (
  id uuid primary key default gen_random_uuid(), company_id uuid not null, supplier_id uuid not null,
  supplier_code text, raw_name text not null, is_active boolean not null default true,
  unique (company_id, id));

create table public.supplier_product_matches (
  id uuid primary key default gen_random_uuid(), company_id uuid not null,
  supplier_product_id uuid not null, product_catalog_id uuid not null, match_status text not null,
  confirmed_at timestamptz,
  constraint supplier_product_matches_match_status_check check (match_status in ('candidate','auto','confirmed','rejected')),
  unique (company_id, supplier_product_id, product_catalog_id));
create unique index supplier_product_one_active_match_uq on public.supplier_product_matches (company_id, supplier_product_id)
  where match_status in ('auto','confirmed');

create table public.purchase_receipt_lines (
  id uuid primary key default gen_random_uuid(), company_id uuid not null, receipt_date date not null,
  dedupe_key text not null, line_key text not null, product_catalog_id uuid, supplier_name text, erp_code text,
  product_name text not null, spec text, unit text, quantity numeric, unit_price numeric not null,
  price_includes_vat boolean not null default false, tax_type text, unit_cost_ex_vat numeric not null,
  supply_amount numeric, vat_amount numeric, total_amount numeric, file_name text, source_row_number integer,
  raw_values jsonb not null default '[]', created_by_name text, created_at timestamptz not null default now(),
  purchase_cost_date_batch_id uuid, source text not null default 'upload', business_document_id uuid,
  invalidated_at timestamptz, invalidated_reason text, hold_reason text, released_at timestamptz, released_by_name text);
create unique index purchase_receipt_lines_dedupe on public.purchase_receipt_lines (company_id, dedupe_key);
create index purchase_receipt_lines_date_idx on public.purchase_receipt_lines (company_id, receipt_date desc);

create table public.business_documents (
  id uuid primary key default gen_random_uuid(), company_id uuid not null, document_type text not null,
  document_number text not null, document_date date not null default ((now() at time zone 'Asia/Seoul'))::date,
  status text not null default 'draft', customer_id uuid, supplier_id uuid, original_document_id uuid,
  partner_name_snapshot text not null, partner_business_number_snapshot text, partner_representative_snapshot text,
  partner_address_snapshot text, partner_contact_snapshot text, source_type text not null default 'manual',
  source_id uuid, source_key text, assigned_staff_member_id uuid, assigned_staff_name_snapshot text,
  territory_id uuid, territory_name_snapshot text,
  taxable_supply_amount bigint not null default 0, exempt_supply_amount bigint not null default 0,
  tax_amount bigint not null default 0, total_amount bigint not null default 0, memo text,
  created_by_user_id uuid, created_by_name text not null, confirmed_by_user_id uuid, confirmed_by_name text,
  confirmed_at timestamptz, cancelled_by_user_id uuid, cancelled_by_name text, cancelled_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  revision integer not null default 0, last_revised_at timestamptz, last_revised_by_name text,
  tax_invoice_locked_at timestamptz, payment_due_rule_snapshot text, payment_due_date date,
  unique (company_id, id), constraint business_documents_number_uq unique (company_id, document_number),
  constraint business_documents_document_type_check check (document_type in ('sale','purchase','sale_return','purchase_return')),
  constraint business_documents_status_check check (status in ('draft','confirmed','cancelled')),
  constraint business_documents_source_type_check check (source_type in ('manual','order','quote','upload','legacy_import')),
  constraint business_documents_partner_check check (
    (document_type in ('sale','sale_return') and customer_id is not null and supplier_id is null)
    or (document_type in ('purchase','purchase_return') and supplier_id is not null and customer_id is null)),
  constraint business_documents_total_check check (total_amount = taxable_supply_amount + exempt_supply_amount + tax_amount),
  constraint business_documents_total_amount_check check (total_amount >= 0),
  constraint business_documents_tax_amount_check check (tax_amount >= 0),
  constraint business_documents_taxable_supply_amount_check check (taxable_supply_amount >= 0),
  constraint business_documents_exempt_supply_amount_check check (exempt_supply_amount >= 0),
  constraint business_documents_return_origin_check check (document_type in ('sale_return','purchase_return') or original_document_id is null));
create unique index business_documents_source_key_uq on public.business_documents (company_id, source_type, source_key)
  where source_key is not null;

create table public.business_document_lines (
  id uuid primary key default gen_random_uuid(), company_id uuid not null, document_id uuid not null,
  sort_order integer not null default 0, product_catalog_id uuid, supplier_product_id uuid,
  product_code_snapshot text, product_name_snapshot text not null, specification_snapshot text,
  unit_snapshot text not null, tax_type_snapshot text not null, quantity numeric not null, unit_price bigint not null,
  memo text, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  price_includes_tax_snapshot boolean not null default false,
  supply_amount bigint generated always as (CASE
    WHEN (price_includes_tax_snapshot AND (tax_type_snapshot = 'taxable'::text)) THEN (round((round((quantity * (unit_price)::numeric)) / 1.1)))::bigint
    ELSE (round((quantity * (unit_price)::numeric)))::bigint END) stored,
  tax_amount bigint generated always as (CASE
    WHEN (tax_type_snapshot = 'exempt'::text) THEN (0)::bigint
    WHEN price_includes_tax_snapshot THEN ((round((quantity * (unit_price)::numeric)) - round((round((quantity * (unit_price)::numeric)) / 1.1))))::bigint
    ELSE (round((round((quantity * (unit_price)::numeric)) * 0.1)))::bigint END) stored,
  total_amount bigint generated always as (CASE
    WHEN (tax_type_snapshot = 'exempt'::text) THEN (round((quantity * (unit_price)::numeric)))::bigint
    WHEN price_includes_tax_snapshot THEN (round((quantity * (unit_price)::numeric)))::bigint
    ELSE ((round((quantity * (unit_price)::numeric)) + round((round((quantity * (unit_price)::numeric)) * 0.1))))::bigint END) stored,
  source_order_line_id uuid,
  unique (company_id, id),
  constraint business_document_lines_quantity_check check (quantity > 0),
  constraint business_document_lines_sort_order_check check (sort_order >= 0),
  constraint business_document_lines_tax_type_snapshot_check check (tax_type_snapshot in ('taxable','exempt')),
  constraint business_document_lines_unit_price_check check (unit_price >= 0));

create table public.business_document_events (
  id uuid primary key default gen_random_uuid(), company_id uuid not null, document_id uuid not null,
  event_type text not null, from_customer_id uuid, from_supplier_id uuid, from_partner_name text,
  to_customer_id uuid, to_supplier_id uuid, to_partner_name text, before_total bigint, after_total bigint,
  reason text, actor_user_id uuid, actor_name text not null, created_at timestamptz not null default now());

create table public.business_document_payment_allocations (
  id uuid primary key default gen_random_uuid(), company_id uuid not null, document_id uuid not null,
  ledger_entry_id uuid not null, allocated_amount bigint not null, created_at timestamptz not null default now(),
  created_by_user_id uuid, created_by_name text not null);

create table public.tax_invoice_documents (
  company_id uuid not null, tax_invoice_id uuid not null, document_id uuid not null, invoice_kind text not null);

create table public.erp_number_counters (
  company_id uuid not null, sequence_kind text not null, fiscal_year integer not null, last_value bigint not null default 0,
  primary key (company_id, sequence_kind, fiscal_year));

create table public.partner_ledger_entries (
  id uuid primary key default gen_random_uuid(), company_id uuid not null, partner_type text not null,
  customer_id uuid, supplier_id uuid, entry_date date not null default ((now() at time zone 'Asia/Seoul'))::date,
  entry_type text not null, amount bigint not null, supply_amount bigint not null default 0,
  tax_amount bigint not null default 0, source_document_id uuid, payment_method text, idempotency_key text not null,
  reverses_entry_id uuid, memo text, created_by_user_id uuid, created_by_name text not null,
  created_at timestamptz not null default now(),
  constraint partner_ledger_entries_idempotency_uq unique (company_id, idempotency_key),
  constraint partner_ledger_entries_amount_sign_check check (
    (entry_type in ('sale','purchase') and amount > 0)
    or (entry_type in ('receipt','payment','sale_return','purchase_return') and amount < 0)
    or (entry_type in ('adjustment','reversal') and amount <> 0)),
  constraint partner_ledger_entries_partner_check check (
    (partner_type = 'customer' and customer_id is not null and supplier_id is null)
    or (partner_type = 'supplier' and supplier_id is not null and customer_id is null)));

create table public.inventory_balances (
  company_id uuid not null, product_catalog_id uuid not null, on_hand_quantity numeric not null default 0,
  inventory_value numeric not null default 0, average_unit_cost numeric, negative_cost_estimate boolean not null default false,
  updated_at timestamptz not null default now(), primary key (company_id, product_catalog_id),
  constraint inventory_balances_cost_check check (average_unit_cost is null or average_unit_cost >= 0));

create table public.inventory_movements (
  id uuid primary key default gen_random_uuid(), company_id uuid not null, product_catalog_id uuid not null,
  movement_type text not null, quantity_delta numeric not null, value_delta numeric not null default 0,
  unit_cost numeric, business_date date not null, source_document_id uuid, source_document_number_snapshot text,
  stocktake_id uuid, reason text, actor_name text, idempotency_key text not null,
  created_at timestamptz not null default now(),
  constraint inventory_movements_idempotency_uq unique (company_id, idempotency_key),
  constraint inventory_movements_quantity_check check (
    (movement_type in ('purchase_in','sale_return_in') and quantity_delta > 0)
    or (movement_type in ('sale_out','purchase_return_out') and quantity_delta < 0)
    or (movement_type = 'adjustment' and quantity_delta <> 0)
    or (movement_type = 'revision' and (quantity_delta <> 0 or value_delta <> 0))));

create table public.inventory_document_positions (
  company_id uuid not null, source_document_id uuid not null, product_catalog_id uuid not null,
  applied_base_quantity numeric not null default 0, applied_value numeric not null default 0,
  updated_at timestamptz not null default now(), primary key (company_id, source_document_id, product_catalog_id));

create table public.product_inventory_settings (
  company_id uuid not null, product_catalog_id uuid not null, tracking_enabled boolean not null default true,
  primary key (company_id, product_catalog_id));

create table public.product_unit_conversions (
  id uuid primary key default gen_random_uuid(), company_id uuid not null, product_catalog_id uuid not null,
  unit_name text not null, base_quantity numeric not null, is_confirmed boolean not null default false);

create table public.admin_audit_logs (
  id uuid primary key default gen_random_uuid(), actor_user_id uuid, company_id uuid, action text not null,
  target_type text, target_id uuid, metadata jsonb not null default '{}', created_at timestamptz not null default now());

-- 운영 인덱스(이 흐름이 쓰는 것)
create index inventory_movements_document_idx on public.inventory_movements (company_id, source_document_id, created_at);
create index business_documents_company_date_idx on public.business_documents (company_id, document_date desc, id);
create index business_document_lines_document_idx on public.business_document_lines (company_id, document_id, sort_order, id);
create index supplier_product_matches_catalog_idx on public.supplier_product_matches (company_id, product_catalog_id, match_status);
create index business_document_payment_allocations_document_idx on public.business_document_payment_allocations (company_id, document_id);
create unique index tax_invoice_documents_kind_uq on public.tax_invoice_documents (company_id, document_id, invoice_kind);

-- 대역: 매입가 갱신은 호출만 기록한다.
create table public.test_price_refresh_calls (company_id uuid, products uuid[], called_at timestamptz default now());
create function public.refresh_purchase_price_from_receipts(p_company uuid, p_products uuid[])
returns integer language sql set search_path = pg_catalog, public as $$
  insert into public.test_price_refresh_calls(company_id, products) values (p_company, p_products) returning 0
$$;
create function public.pricing_p0_command(p_company uuid, p_command jsonb)
returns jsonb language sql set search_path = pg_catalog, public as $$ select '{}'::jsonb $$;

-- ===== 운영 함수 원문 복사 =====
-- prod: public.purchase_variance_hold_percent
CREATE OR REPLACE FUNCTION public.purchase_variance_hold_percent()
 RETURNS numeric
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'pg_catalog'
AS $function$ select 20::numeric $function$;

-- prod: public.reject_append_only_mutation
CREATE OR REPLACE FUNCTION public.reject_append_only_mutation()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  raise exception '% is append-only', tg_table_name;
end;
$function$;

-- prod: public.next_erp_number
CREATE OR REPLACE FUNCTION public.next_erp_number(p_company_id uuid, p_sequence_kind text, p_business_date date DEFAULT ((now() AT TIME ZONE 'Asia/Seoul'::text))::date)
 RETURNS text
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_value bigint;
  v_prefix text;
begin
  if p_sequence_kind not in ('sale', 'purchase', 'sale_return', 'purchase_return') then
    raise exception 'unsupported sequence kind';
  end if;
  v_prefix := case p_sequence_kind
    when 'sale' then 'S'
    when 'purchase' then 'P'
    when 'sale_return' then 'SR'
    else 'PR'
  end;
  insert into public.erp_number_counters(company_id, sequence_kind, fiscal_year, last_value)
  values (p_company_id, p_sequence_kind, extract(year from p_business_date)::integer, 1)
  on conflict (company_id, sequence_kind, fiscal_year)
  do update set last_value = public.erp_number_counters.last_value + 1
  returning last_value into v_value;
  return v_prefix || '-' || to_char(p_business_date, 'YYYY') || '-' || lpad(v_value::text, 6, '0');
end;
$function$;

-- prod: public.validate_business_document_line
CREATE OR REPLACE FUNCTION public.validate_business_document_line()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_document_type text;
  v_status text;
  v_locked_at timestamptz;
  v_company_id uuid;
  v_document_id uuid;
begin
  if tg_op = 'UPDATE' and (
    new.company_id <> old.company_id or new.document_id <> old.document_id
  ) then
    raise exception 'line company and document are immutable';
  end if;
  v_company_id := case when tg_op = 'DELETE' then old.company_id else new.company_id end;
  v_document_id := case when tg_op = 'DELETE' then old.document_id else new.document_id end;
  select document_type, status, tax_invoice_locked_at into v_document_type, v_status, v_locked_at
  from public.business_documents
  where company_id = v_company_id and id = v_document_id
  for update;
  if not found and tg_op = 'DELETE' then return old; end if;
  if v_locked_at is not null then
    raise exception 'tax invoiced document lines are immutable';
  end if;
  if not (
    v_status = 'draft'
    or (v_status = 'confirmed'
        and coalesce(current_setting('app.erp_document_transition', true), '') = 'revise')
  ) then
    raise exception 'finalized document lines are immutable';
  end if;
  if tg_op <> 'DELETE' and (
    (v_document_type in ('sale', 'sale_return') and new.supplier_product_id is not null)
    or (v_document_type in ('purchase', 'purchase_return') and new.product_catalog_id is not null)
  ) then raise exception 'product reference does not match document type'; end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$function$;

-- prod: public.guard_business_document_mutation
CREATE OR REPLACE FUNCTION public.guard_business_document_mutation()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_flag text := coalesce(current_setting('app.erp_document_transition', true), '');
  v_revise_keys text[] := array['updated_at','document_date','memo','taxable_supply_amount','exempt_supply_amount',
    'tax_amount','total_amount','revision','last_revised_at','last_revised_by_name',
    'customer_id','supplier_id','partner_name_snapshot','partner_business_number_snapshot',
    'partner_representative_snapshot','partner_address_snapshot','partner_contact_snapshot'];
  v_cancel_keys text[] := array['updated_at','status','cancelled_by_user_id','cancelled_by_name','cancelled_at'];
begin
  if tg_op = 'DELETE' then
    if old.status <> 'draft' then
      raise exception 'finalized documents cannot be deleted';
    end if;
    return old;
  end if;

  if new.company_id <> old.company_id or new.document_type <> old.document_type then
    raise exception 'company and document type are immutable';
  end if;
  if old.tax_invoice_locked_at is not null then
    raise exception 'tax invoiced documents are immutable';
  end if;

  if old.status = 'draft' then
    if new.status is distinct from old.status
       and not (new.status = 'confirmed' and v_flag = 'confirm') then
      raise exception 'document status can only change through confirm_business_document or cancel_business_document';
    end if;
    if new.tax_invoice_locked_at is not null then
      raise exception 'only confirmed documents can be tax invoice locked';
    end if;
    return new;
  end if;

  if old.status = 'cancelled' then
    raise exception 'cancelled documents are immutable';
  end if;

  if v_flag = 'cancel' and new.status = 'cancelled' then
    if (to_jsonb(new) - v_cancel_keys) is distinct from (to_jsonb(old) - v_cancel_keys) then
      raise exception 'confirmed document contents are immutable';
    end if;
    return new;
  elsif v_flag = 'revise' and new.status = 'confirmed' then
    if (to_jsonb(new) - v_revise_keys) is distinct from (to_jsonb(old) - v_revise_keys) then
      raise exception 'confirmed document revision changed a protected field';
    end if;
    return new;
  elsif v_flag = 'tax_lock' and new.status = 'confirmed' then
    if (to_jsonb(new) - array['updated_at','tax_invoice_locked_at'])
       is distinct from (to_jsonb(old) - array['updated_at','tax_invoice_locked_at']) then
      raise exception 'tax invoice lock can only set the lock time';
    end if;
    return new;
  end if;

  raise exception 'confirmed documents can only change through revise, cancel or tax invoice functions';
end;
$function$;

-- prod: public.guard_business_document_cancellation_cx64
CREATE OR REPLACE FUNCTION public.guard_business_document_cancellation_cx64()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_returns integer;
  v_payments integer;
begin
  if old.status <> 'confirmed' or new.status <> 'cancelled' then
    return new;
  end if;

  select count(*) into v_returns
  from public.business_documents
  where company_id = old.company_id
    and original_document_id = old.id
    and status = 'confirmed';
  if v_returns > 0 then
    raise exception 'business_document_return_linked:%', v_returns;
  end if;

  select count(distinct ledger_entry_id) into v_payments
  from public.business_document_payment_allocations
  where company_id = old.company_id and document_id = old.id;
  if v_payments > 0 then
    raise exception 'business_document_payment_linked:%', v_payments;
  end if;

  return new;
end;
$function$;

-- prod: public.snapshot_business_document_payment_due
CREATE OR REPLACE FUNCTION public.snapshot_business_document_payment_due()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare v_rule text;
begin
  if old.status = 'draft' and new.status = 'confirmed' and old.confirmed_at is null
    and new.document_type = 'sale' and new.customer_id is not null then
    select r.payment_due_rule into v_rule
    from public.store_order_customer_rules r
    where r.company_id = new.company_id and r.customer_id = new.customer_id;
    if v_rule not in ('7일', '15일', '월말') then
      raise exception 'unsupported_payment_due_rule';
    end if;
    new.payment_due_rule_snapshot := v_rule;
    new.payment_due_date := case v_rule
      when '7일' then new.document_date + 7
      when '15일' then new.document_date + 15
      when '월말' then (date_trunc('month', new.document_date) + interval '1 month - 1 day')::date
    end;
  end if;
  return new;
end $function$;

-- prod: public.inventory_post_movement
CREATE OR REPLACE FUNCTION public.inventory_post_movement(p_company_id uuid, p_product_id uuid, p_type text, p_quantity numeric, p_value numeric, p_business_date date, p_document_id uuid, p_document_number text, p_stocktake_id uuid, p_reason text, p_actor_name text, p_idempotency_key text)
 RETURNS boolean
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_inserted uuid;
  v_new_qty numeric;
  v_new_value numeric;
  v_avg numeric;
begin
  insert into public.inventory_balances(company_id, product_catalog_id)
  values (p_company_id, p_product_id) on conflict do nothing;
  perform 1 from public.inventory_balances
  where company_id = p_company_id and product_catalog_id = p_product_id for update;

  insert into public.inventory_movements(
    company_id, product_catalog_id, movement_type, quantity_delta, value_delta, unit_cost,
    business_date, source_document_id, source_document_number_snapshot, stocktake_id,
    reason, actor_name, idempotency_key
  ) values (
    p_company_id, p_product_id, p_type, p_quantity, round(p_value, 2),
    case when p_quantity <> 0 then abs(p_value / p_quantity) end,
    p_business_date, p_document_id, p_document_number, p_stocktake_id,
    p_reason, p_actor_name, p_idempotency_key
  ) on conflict (company_id, idempotency_key) do nothing
  returning id into v_inserted;
  if v_inserted is null then return false; end if;

  select on_hand_quantity + p_quantity, inventory_value + round(p_value, 2), average_unit_cost
    into v_new_qty, v_new_value, v_avg
  from public.inventory_balances where company_id = p_company_id and product_catalog_id = p_product_id;

  if v_new_qty > 0 then
    v_avg := greatest(v_new_value, 0) / v_new_qty;
  else
    v_new_value := round(v_new_qty * coalesce(v_avg, 0), 2);
  end if;

  update public.inventory_balances set
    on_hand_quantity = v_new_qty,
    inventory_value = v_new_value,
    average_unit_cost = v_avg,
    negative_cost_estimate = v_new_qty < 0,
    updated_at = now()
  where company_id = p_company_id and product_catalog_id = p_product_id;
  return true;
end;
$function$;

-- prod: public.inventory_resolve_document_lines
CREATE OR REPLACE FUNCTION public.inventory_resolve_document_lines(p_company_id uuid, p_document_id uuid)
 RETURNS TABLE(line_id uuid, product_catalog_id uuid, base_quantity numeric, line_value bigint, resolve_status text)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  with lines as (
    select l.id, l.unit_snapshot, l.quantity, l.supply_amount, d.document_type,
           case when d.document_type in ('sale','sale_return') then l.product_catalog_id
                else (select m.product_catalog_id from public.supplier_product_matches m
                      where m.company_id = l.company_id and m.supplier_product_id = l.supplier_product_id
                        and m.match_status = 'confirmed' limit 1)
           end as product_id
    from public.business_document_lines l
    join public.business_documents d on d.company_id = l.company_id and d.id = l.document_id
    where l.company_id = p_company_id and l.document_id = p_document_id
  )
  select x.id, x.product_id,
         case when x.factor is null then null else x.quantity * x.factor end,
         x.supply_amount,
         case when x.product_id is null and x.document_type in ('purchase','purchase_return') then 'unmapped'
              when x.product_id is null then 'no_product'
              when x.tracking = false then 'untracked'
              when x.factor is null then 'no_conversion'
              else 'ok' end
  from (
    select lines.*,
      coalesce((select s.tracking_enabled from public.product_inventory_settings s
                where s.company_id = p_company_id and s.product_catalog_id = lines.product_id), true) as tracking,
      coalesce(
        (select c.base_quantity from public.product_unit_conversions c
         where c.company_id = p_company_id and c.product_catalog_id = lines.product_id
           and c.is_confirmed and lower(btrim(c.unit_name)) = lower(btrim(lines.unit_snapshot))),
        (select 1::numeric from public.product_catalog p
         where p.company_id = p_company_id and p.id = lines.product_id
           and not exists (select 1 from public.product_unit_conversions c2
                           where c2.company_id = p_company_id and c2.product_catalog_id = lines.product_id)
           and lower(btrim(coalesce(to_jsonb(p)->>'sales_unit', ''))) = lower(btrim(lines.unit_snapshot)))
      ) as factor
    from lines
  ) x;
$function$;

-- prod: public.apply_inventory_for_document
CREATE OR REPLACE FUNCTION public.apply_inventory_for_document(p_company_id uuid, p_document_id uuid, p_actor_name text, p_reason text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_doc public.business_documents%rowtype;
  v_sign integer;
  v_row record;
  v_avg numeric;
  v_delta numeric;
  v_value_delta numeric;
  v_type text;
  v_seq integer;
begin
  select * into v_doc from public.business_documents
  where company_id = p_company_id and id = p_document_id;
  if not found then return; end if;
  v_sign := case when v_doc.document_type in ('purchase','sale_return') then 1 else -1 end;

  for v_row in
    with targets as (
      select r.product_catalog_id, sum(r.base_quantity) as qty, sum(r.line_value) as val
      from public.inventory_resolve_document_lines(p_company_id, p_document_id) r
      where v_doc.status = 'confirmed' and r.resolve_status = 'ok'
      group by r.product_catalog_id
    ),
    positions as (
      select product_catalog_id, applied_base_quantity, applied_value
      from public.inventory_document_positions
      where company_id = p_company_id and source_document_id = p_document_id
    )
    select coalesce(t.product_catalog_id, p.product_catalog_id) as product_id,
           coalesce(v_sign * t.qty, 0) as target_qty,
           coalesce(v_sign * t.val, 0) as target_value,
           p.product_catalog_id is not null as has_position,
           coalesce(p.applied_base_quantity, 0) as applied_qty,
           coalesce(p.applied_value, 0) as applied_value
    from targets t full join positions p on p.product_catalog_id = t.product_catalog_id
    order by 1
  loop
    v_delta := v_row.target_qty - v_row.applied_qty;
    if v_delta = 0 and not (v_doc.document_type = 'purchase' and v_row.target_value <> v_row.applied_value) then
      continue;
    end if;

    select average_unit_cost into v_avg from public.inventory_balances
    where company_id = p_company_id and product_catalog_id = v_row.product_id;

    if v_doc.document_type = 'purchase' then
      v_value_delta := v_row.target_value - v_row.applied_value;
    else
      v_value_delta := v_delta * coalesce(v_avg, 0);
    end if;

    v_type := case
      when not v_row.has_position then
        case v_doc.document_type when 'purchase' then 'purchase_in' when 'sale' then 'sale_out'
             when 'sale_return' then 'sale_return_in' else 'purchase_return_out' end
      else 'revision' end;

    select count(*) into v_seq from public.inventory_movements
    where company_id = p_company_id and source_document_id = p_document_id
      and product_catalog_id = v_row.product_id;

    perform public.inventory_post_movement(
      p_company_id, v_row.product_id, v_type, v_delta, v_value_delta,
      v_doc.document_date, p_document_id, v_doc.document_number, null,
      coalesce(p_reason, case when v_doc.status = 'cancelled' then '전표 삭제'
                              when v_row.has_position then '전표 수정 ' || v_doc.revision || '차'
                              else '전표 확정' end),
      p_actor_name,
      'doc:' || p_document_id || ':' || v_row.product_id || ':' || v_seq
    );

    insert into public.inventory_document_positions(
      company_id, source_document_id, product_catalog_id, applied_base_quantity, applied_value
    ) values (
      p_company_id, p_document_id, v_row.product_id, v_row.target_qty,
      v_row.applied_value + v_value_delta
    ) on conflict (company_id, source_document_id, product_catalog_id) do update set
      applied_base_quantity = excluded.applied_base_quantity,
      applied_value = excluded.applied_value,
      updated_at = now();
  end loop;
end;
$function$;

-- prod: public.business_documents_inventory_trigger
CREATE OR REPLACE FUNCTION public.business_documents_inventory_trigger()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  perform public.apply_inventory_for_document(
    new.company_id, new.id,
    coalesce(new.last_revised_by_name, new.cancelled_by_name, new.confirmed_by_name, new.created_by_name));
  return null;
end;
$function$;

-- prod: public.resolve_purchase_document_lines
CREATE OR REPLACE FUNCTION public.resolve_purchase_document_lines(p_company uuid, p_document uuid)
 RETURNS TABLE(line_id uuid, product_id uuid, reason text)
 LANGUAGE sql
 STABLE
 SET search_path TO 'pg_catalog', 'public'
AS $function$
  select l.id, r.product_id,
    case when r.product_id is null then 'product_link_required'
         when l.unit_price <= 0 then 'price_invalid'
         when coalesce(nullif(btrim(r.purchase_unit),''), '') <> btrim(l.unit_snapshot) then 'unit_mismatch'
    end
  from public.business_document_lines l
  join public.business_documents d on d.company_id = l.company_id and d.id = l.document_id
  left join lateral (
    select (array_agg(c.id))[1] as product_id, (array_agg(c.purchase_unit))[1] as purchase_unit
    from (
      select pc.id, pc.purchase_unit
      from public.supplier_product_matches m
      join public.product_catalog pc on pc.company_id = m.company_id and pc.id = m.product_catalog_id
      where l.supplier_product_id is not null and m.company_id = l.company_id
        and m.supplier_product_id = l.supplier_product_id and m.match_status in ('auto','confirmed')
      union
      select pc.id, pc.purchase_unit
      from public.supplier_products sp
      join public.supplier_product_matches m on m.company_id = sp.company_id and m.supplier_product_id = sp.id
        and m.match_status in ('auto','confirmed')
      join public.product_catalog pc on pc.company_id = m.company_id and pc.id = m.product_catalog_id
      where l.supplier_product_id is null and nullif(btrim(l.product_code_snapshot),'') is not null
        and sp.company_id = l.company_id and sp.supplier_id = d.supplier_id
        and sp.supplier_code = btrim(l.product_code_snapshot)
    ) c
    having count(*) = 1
  ) r on true
  where l.company_id = p_company and l.document_id = p_document;
$function$;

-- prod: public.confirm_business_document
CREATE OR REPLACE FUNCTION public.confirm_business_document(p_company_id uuid, p_document_id uuid, p_actor_user_id uuid, p_actor_name text)
 RETURNS business_documents
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_document public.business_documents%rowtype;
  v_original public.business_documents%rowtype;
  v_taxable bigint; v_exempt bigint; v_tax bigint; v_total bigint; v_signed_total bigint;
  v_returned_total bigint;
begin
  select * into v_document from public.business_documents
  where company_id = p_company_id and id = p_document_id for update;
  if not found then raise exception 'document not found'; end if;
  if v_document.status <> 'draft' then raise exception 'only draft documents can be confirmed'; end if;
  if v_document.document_number !~ '^[A-Z]+-[0-9]{4}-[0-9]{6}$'
     or substring(v_document.document_number from '^[A-Z]+-([0-9]{4})-')::integer
       <> extract(year from v_document.document_date)::integer then
    raise exception 'document number year does not match document date';
  end if;
  if v_document.document_type in ('sale_return', 'purchase_return') then
    if v_document.original_document_id is null then
      raise exception 'return document requires an original document';
    end if;
    select * into v_original from public.business_documents
    where company_id = p_company_id and id = v_document.original_document_id
    for update;
    if not found
       or v_original.status <> 'confirmed'
       or not (
         (v_document.document_type = 'sale_return' and v_original.document_type = 'sale')
         or (v_document.document_type = 'purchase_return' and v_original.document_type = 'purchase'))
       or v_original.customer_id is distinct from v_document.customer_id
       or v_original.supplier_id is distinct from v_document.supplier_id then
      raise exception 'return must reference a confirmed original document of the same type and partner';
    end if;
  end if;
  select
    coalesce(sum(supply_amount) filter (where tax_type_snapshot = 'taxable'), 0),
    coalesce(sum(supply_amount) filter (where tax_type_snapshot = 'exempt'), 0),
    coalesce(sum(tax_amount), 0), coalesce(sum(total_amount), 0)
  into v_taxable, v_exempt, v_tax, v_total
  from public.business_document_lines
  where company_id = p_company_id and document_id = p_document_id;
  if not exists (select 1 from public.business_document_lines
    where company_id = p_company_id and document_id = p_document_id) then
    raise exception 'document requires at least one line';
  end if;
  if v_document.original_document_id is not null then
    select coalesce(sum(total_amount), 0) into v_returned_total
    from public.business_documents
    where company_id = p_company_id
      and original_document_id = v_document.original_document_id
      and status = 'confirmed';
    if v_returned_total + v_total > v_original.total_amount then
      raise exception 'return total exceeds the remaining amount of the original document';
    end if;
  end if;
  perform set_config('app.erp_document_transition', 'confirm', true);
  update public.business_documents set
    taxable_supply_amount = v_taxable, exempt_supply_amount = v_exempt,
    tax_amount = v_tax, total_amount = v_total, status = 'confirmed',
    confirmed_by_user_id = p_actor_user_id, confirmed_by_name = p_actor_name,
    confirmed_at = now(), updated_at = now()
  where company_id = p_company_id and id = p_document_id returning * into v_document;
  perform set_config('app.erp_document_transition', '', true);
  v_signed_total := case when v_document.document_type in ('sale_return','purchase_return')
    then -v_total else v_total end;
  insert into public.partner_ledger_entries(
    company_id, partner_type, customer_id, supplier_id, entry_date, entry_type,
    amount, supply_amount, tax_amount, source_document_id, idempotency_key,
    created_by_user_id, created_by_name
  ) values (
    p_company_id,
    case when v_document.document_type in ('sale','sale_return') then 'customer' else 'supplier' end,
    v_document.customer_id, v_document.supplier_id, v_document.document_date,
    v_document.document_type, v_signed_total,
    case when v_signed_total < 0 then -(v_taxable + v_exempt) else v_taxable + v_exempt end,
    case when v_signed_total < 0 then -v_tax else v_tax end,
    p_document_id, 'document:' || p_document_id || ':confirm', p_actor_user_id, p_actor_name
  ) on conflict (company_id, idempotency_key) do nothing;
  return v_document;
end;
$function$;

-- prod: public.cancel_business_document
CREATE OR REPLACE FUNCTION public.cancel_business_document(p_company_id uuid, p_document_id uuid, p_actor_user_id uuid, p_actor_name text, p_reason text)
 RETURNS business_documents
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_document public.business_documents%rowtype;
  v_confirm_entry_id uuid;
  v_net record;
begin
  select * into v_document from public.business_documents
  where company_id = p_company_id and id = p_document_id for update;
  if not found then raise exception 'document not found'; end if;
  if v_document.status = 'cancelled' then return v_document; end if;
  if v_document.status <> 'confirmed' then raise exception 'only confirmed documents can be cancelled'; end if;
  if v_document.tax_invoice_locked_at is not null then raise exception 'tax invoiced documents are immutable'; end if;
  if exists (
    select 1 from public.business_documents
    where company_id = p_company_id and original_document_id = p_document_id and status = 'confirmed'
  ) then
    raise exception 'cancel the confirmed return documents of this document first';
  end if;
  if exists (select 1 from public.tax_invoice_documents
             where company_id = p_company_id and document_id = p_document_id) then
    raise exception 'remove this document from its draft tax invoice first';
  end if;
  select id into v_confirm_entry_id from public.partner_ledger_entries
  where company_id = p_company_id and idempotency_key = 'document:' || p_document_id || ':confirm';

  perform set_config('app.erp_document_transition', 'cancel', true);
  update public.business_documents set
    status = 'cancelled', cancelled_by_user_id = p_actor_user_id,
    cancelled_by_name = p_actor_name, cancelled_at = now(), updated_at = now()
  where company_id = p_company_id and id = p_document_id returning * into v_document;
  perform set_config('app.erp_document_transition', '', true);

  for v_net in
    select partner_type, customer_id, supplier_id,
           sum(amount) as amount, sum(supply_amount) as supply_amount, sum(tax_amount) as tax_amount
    from public.partner_ledger_entries
    where company_id = p_company_id and source_document_id = p_document_id
    group by partner_type, customer_id, supplier_id
    having sum(amount) <> 0
  loop
    insert into public.partner_ledger_entries(
      company_id, partner_type, customer_id, supplier_id, entry_date, entry_type,
      amount, supply_amount, tax_amount, source_document_id, idempotency_key,
      reverses_entry_id, memo, created_by_user_id, created_by_name
    ) values (
      p_company_id, v_net.partner_type, v_net.customer_id, v_net.supplier_id,
      (now() at time zone 'Asia/Seoul')::date, 'reversal',
      -v_net.amount, -v_net.supply_amount, -v_net.tax_amount, p_document_id,
      'document:' || p_document_id || ':cancel:' || coalesce(v_net.customer_id, v_net.supplier_id),
      v_confirm_entry_id, coalesce(nullif(btrim(p_reason), ''), '전표 삭제'),
      p_actor_user_id, p_actor_name
    ) on conflict (company_id, idempotency_key) do nothing;
  end loop;

  insert into public.business_document_events(
    company_id, document_id, event_type, from_customer_id, from_supplier_id, from_partner_name,
    before_total, after_total, reason, actor_user_id, actor_name
  ) values (
    p_company_id, p_document_id, 'delete', v_document.customer_id, v_document.supplier_id,
    v_document.partner_name_snapshot, v_document.total_amount, 0, nullif(btrim(p_reason), ''),
    p_actor_user_id, p_actor_name
  );
  return v_document;
end;
$function$;

-- prod: public.record_purchase_document_costs
CREATE OR REPLACE FUNCTION public.record_purchase_document_costs()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare v_products uuid[] := '{}'; v_changed integer := 0;
begin
  if old.status = 'confirmed' and (new.status = 'cancelled' or (new.status = 'confirmed' and new.revision > old.revision)) then
    with inv as (
      update public.purchase_receipt_lines set invalidated_at = now(),
        invalidated_reason = case when new.status = 'cancelled' then 'cancel' else 'revise' end
      where company_id = new.company_id and business_document_id = new.id and invalidated_at is null
      returning product_catalog_id)
    select coalesce(array_agg(distinct product_catalog_id), '{}') into v_products from inv;
  end if;
  if new.status = 'confirmed' and (old.status = 'draft' or new.revision > old.revision) then
    with ins as (
      insert into public.purchase_receipt_lines(
        company_id, receipt_date, dedupe_key, line_key, product_catalog_id, supplier_name, erp_code,
        product_name, spec, unit, quantity, unit_price, price_includes_vat, tax_type, unit_cost_ex_vat,
        supply_amount, vat_amount, total_amount, file_name, source_row_number, raw_values, created_by_name,
        source, business_document_id, hold_reason)
      select new.company_id, new.document_date, 'doc:' || new.id || ':' || new.revision || ':' || l.sort_order,
        x.product_id::text, x.product_id, new.partner_name_snapshot, l.product_code_snapshot,
        l.product_name_snapshot, l.specification_snapshot, l.unit_snapshot, l.quantity, l.unit_price, false,
        l.tax_type_snapshot, l.unit_price, l.supply_amount, l.tax_amount, l.total_amount, new.document_number,
        l.sort_order, '[]'::jsonb, coalesce(new.last_revised_by_name, new.confirmed_by_name),
        'purchase_document', new.id,
        case when pc.purchase_price > 0
              and abs((l.unit_price - pc.purchase_price) / pc.purchase_price * 100) >= public.purchase_variance_hold_percent()
             then 'variance_check' end
      from public.resolve_purchase_document_lines(new.company_id, new.id) x
      join public.business_document_lines l on l.company_id = new.company_id and l.id = x.line_id
      join public.product_catalog pc on pc.company_id = new.company_id and pc.id = x.product_id
      where x.reason is null
      returning product_catalog_id)
    select v_products || coalesce(array_agg(distinct product_catalog_id), '{}') into v_products from ins;
  end if;
  if cardinality(v_products) > 0 then
    v_changed := public.refresh_purchase_price_from_receipts(new.company_id, v_products);
    if v_changed > 0 then perform public.pricing_p0_command(new.company_id, '{"action":"recalculate"}'::jsonb); end if;
  end if;
  return new;
end $function$;

-- ===== 운영 트리거 (주문 매출 전용 2개·상품 활성화 트리거는 이 흐름과 무관해 제외) =====
create trigger business_document_lines_guard_trg before insert or delete or update on public.business_document_lines
  for each row execute function public.validate_business_document_line();
create trigger business_documents_guard_trg before delete or update on public.business_documents
  for each row execute function public.guard_business_document_mutation();
create trigger business_documents_inventory_trg after update on public.business_documents
  for each row when ((old.status is distinct from new.status) or (old.revision is distinct from new.revision))
  execute function public.business_documents_inventory_trigger();
create trigger guard_business_document_cancellation_cx64 before update of status on public.business_documents
  for each row execute function public.guard_business_document_cancellation_cx64();
create trigger record_purchase_document_costs after update of status, revision on public.business_documents
  for each row when ((new.document_type = 'purchase') and ((new.status is distinct from old.status) or (new.revision is distinct from old.revision)))
  execute function public.record_purchase_document_costs();
create trigger snapshot_business_document_payment_due before update of status on public.business_documents
  for each row execute function public.snapshot_business_document_payment_due();
create trigger inventory_movements_append_only before delete or update on public.inventory_movements
  for each row execute function public.reject_append_only_mutation();
create trigger partner_ledger_entries_append_only_trg before delete or update on public.partner_ledger_entries
  for each row execute function public.reject_append_only_mutation();

create table public.test_state (k text primary key, v text);
insert into public.test_state values
  ('rpdc_md5_before', (select md5(pg_get_functiondef('public.record_purchase_document_costs()'::regprocedure))));

-- ===== 초안 적용 =====
\ir 20261230-erp-19-purchase-receipt-documents.sql
do $$ begin
  assert md5(pg_get_functiondef('public.record_purchase_document_costs()'::regprocedure))
    <> (select v from public.test_state where k = 'rpdc_md5_before'), 'guard applied';
  assert to_regclass('public.partner_ledger_entries_source_document_idx') is not null, 'ledger index';
  assert to_regclass('public.business_documents_original_document_idx') is not null, 'return index';
  assert position('purchase-receipt:%' in pg_get_functiondef('public.record_purchase_document_costs()'::regprocedure)) > 0, 'guard text';
end $$;

-- ===== 가짜 데이터 =====
-- 회사 A = 00..0a, 회사 B = 00..0b
insert into public.product_catalog(id, company_id, purchase_unit, purchase_price, sales_unit, product_code, tax_type) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'EA', 1000, 'EA', 'T-001', 'taxable'),
  ('10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000a', 'KG', 2000, 'KG', 'T-002', 'exempt'),
  ('10000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-00000000000a', 'EA', 500,  'EA', 'T-003', null),
  ('10000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-00000000000a', 'EA', 700,  'EA', 'T-004', 'taxable'),
  ('10000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-00000000000b', 'EA', 1000, 'EA', 'T-B01', 'taxable');

insert into public.product_suppliers(id, company_id, name, aliases, business_number, representative_name, contact_phone, address) values
  ('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', '테스트식자재', '{}', '1234567890', '대표가', '010-0000-0001', '가상시 1'),
  ('20000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000a', '테스트유통', '{"TS유통"}', null, null, null, null),
  ('20000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-00000000000b', '테스트식자재', '{}', null, null, null, null);

insert into public.supplier_products(id, company_id, supplier_id, supplier_code, raw_name) values
  ('30000000-0000-0000-0000-000000000011', '00000000-0000-0000-0000-00000000000a', '20000000-0000-0000-0000-000000000001', 'S1-1', '가짜상품1'),
  ('30000000-0000-0000-0000-000000000012', '00000000-0000-0000-0000-00000000000a', '20000000-0000-0000-0000-000000000001', 'S1-2', '가짜상품2'),
  ('30000000-0000-0000-0000-000000000021', '00000000-0000-0000-0000-00000000000a', '20000000-0000-0000-0000-000000000002', 'S2-1', '가짜상품1'),
  ('30000000-0000-0000-0000-000000000023', '00000000-0000-0000-0000-00000000000a', '20000000-0000-0000-0000-000000000002', 'S2-3', '가짜상품3'),
  ('30000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-00000000000b', '20000000-0000-0000-0000-0000000000b1', 'B-1', '가짜상품B');

insert into public.supplier_product_matches(company_id, supplier_product_id, product_catalog_id, match_status, confirmed_at) values
  ('00000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-000000000011', '10000000-0000-0000-0000-000000000001', 'confirmed', now()),
  ('00000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-000000000012', '10000000-0000-0000-0000-000000000002', 'confirmed', now()),
  ('00000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-000000000021', '10000000-0000-0000-0000-000000000001', 'confirmed', now()),
  ('00000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-000000000023', '10000000-0000-0000-0000-000000000003', 'confirmed', now()),
  ('00000000-0000-0000-0000-00000000000b', '30000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-0000000000b1', 'confirmed', now());
-- 상품 4(T-004)는 확정 연결이 없다 → no_match

create function pg_temp.add_receipt(p_company uuid, p_date date, p_supplier text, p_product uuid, p_unit text,
  p_qty numeric, p_price numeric, p_tax text, p_row integer, p_vat boolean default false) returns void
language sql as $$
  insert into public.purchase_receipt_lines(company_id, receipt_date, dedupe_key, line_key, product_catalog_id,
    supplier_name, erp_code, product_name, unit, quantity, unit_price, price_includes_vat, tax_type,
    unit_cost_ex_vat, source_row_number, source)
  values (p_company, p_date, 'test:' || p_company || ':' || p_date || ':' || p_row, 'line:' || p_row, p_product,
    p_supplier, 'C' || p_row, '가짜상품 ' || p_row, p_unit, p_qty, p_price, p_vat, p_tax, p_price, p_row, 'upload');
$$;

do $$
declare
  a uuid := '00000000-0000-0000-0000-00000000000a';
  b uuid := '00000000-0000-0000-0000-00000000000b';
  d date;
  i integer := 0;
begin
  foreach d in array array['2026-12-01'::date, '2026-12-02'::date] loop
    -- 매입처1(이름 일치): 과세 10EA×1000(단위 빈칸 → 마스터 EA), 면세 5kg×2000(소문자 단위)
    i := i + 1; perform pg_temp.add_receipt(a, d, ' 테스트식자재 ', '10000000-0000-0000-0000-000000000001', '', 10, 1000, 'taxable', i);
    i := i + 1; perform pg_temp.add_receipt(a, d, '테스트식자재', '10000000-0000-0000-0000-000000000002', 'kg', 5, 2000, 'exempt', i);
    -- 매입처1: 확정 연결 없는 상품 → no_match
    i := i + 1; perform pg_temp.add_receipt(a, d, '테스트식자재', '10000000-0000-0000-0000-000000000004', 'EA', 1, 700, 'taxable', i);
    -- 매입처2(별칭 일치): 과세 3EA×1100 부가세 포함, 과세 불명 상품 → tax_unknown
    i := i + 1; perform pg_temp.add_receipt(a, d, 'TS유통', '10000000-0000-0000-0000-000000000001', 'EA', 3, 1100, 'taxable', i, true);
    i := i + 1; perform pg_temp.add_receipt(a, d, 'TS유통', '10000000-0000-0000-0000-000000000003', 'EA', 1, 500, null, i);
    -- 모르는 매입처 → unmapped_supplier
    i := i + 1; perform pg_temp.add_receipt(a, d, '없는상사', '10000000-0000-0000-0000-000000000001', 'EA', 1, 1000, 'taxable', i);
    -- 범위 밖 줄: 수량 0, 무효 처리, 다른 출처
    i := i + 1; perform pg_temp.add_receipt(a, d, '테스트식자재', '10000000-0000-0000-0000-000000000001', 'EA', 0, 1000, 'taxable', i);
    -- 회사 B
    i := i + 1; perform pg_temp.add_receipt(b, d, '테스트식자재', '10000000-0000-0000-0000-0000000000b1', 'EA', 7, 1000, 'taxable', i);
  end loop;
  i := i + 1; perform pg_temp.add_receipt(a, '2026-12-01', '테스트식자재', '10000000-0000-0000-0000-000000000001', 'EA', 99, 1000, 'taxable', i);
  update public.purchase_receipt_lines set invalidated_at = now(), invalidated_reason = 'test' where source_row_number = i;
end $$;

insert into public.test_state values ('receipts_before', (select count(*)::text from public.purchase_receipt_lines));

-- ===== 권한 =====
do $$
begin
  assert not has_function_privilege('anon', 'public.post_purchase_receipt_documents(uuid,date,date,text)', 'execute'), 'anon must not execute';
  assert not has_function_privilege('authenticated', 'public.post_purchase_receipt_documents(uuid,date,date,text)', 'execute'), 'authenticated must not execute';
  assert has_function_privilege('service_role', 'public.post_purchase_receipt_documents(uuid,date,date,text)', 'execute'), 'service_role must execute';
  assert (select prosecdef from pg_proc where oid = 'public.post_purchase_receipt_documents(uuid,date,date,text)'::regprocedure), 'security definer';
end $$;
set role anon;
do $$ begin
  perform public.post_purchase_receipt_documents('00000000-0000-0000-0000-00000000000a', '2026-12-01', '2026-12-02', 'x');
  raise exception 'anon executed the RPC';
exception when insufficient_privilege then null;
end $$;
reset role;
set role authenticated;
do $$ begin
  perform public.post_purchase_receipt_documents('00000000-0000-0000-0000-00000000000a', '2026-12-01', '2026-12-02', 'x');
  raise exception 'authenticated executed the RPC';
exception when insufficient_privilege then null;
end $$;
reset role;

-- 범위 검증
do $$ begin
  perform public.post_purchase_receipt_documents('00000000-0000-0000-0000-00000000000a', '2026-12-01', '2026-12-08', 'x');
  raise exception 'expected range error';
exception when others then
  if sqlerrm not like 'date range is limited%' then raise; end if;
end $$;

-- ===== 1차 실행 (service_role) =====
set role service_role;
select public.post_purchase_receipt_documents('00000000-0000-0000-0000-00000000000a', '2026-12-01', '2026-12-02', '테스트 담당') as r1 \gset
reset role;
\echo run1 :r1

do $$
declare
  a uuid := '00000000-0000-0000-0000-00000000000a';
  r jsonb := (select metadata - 'actor_name' from public.admin_audit_logs order by created_at desc, id desc limit 1);
  v_bal numeric;
begin
  assert (r->>'documents_created')::int = 4, 'documents_created=4 got ' || r;
  assert (r->>'documents_cancelled')::int = 0, 'cancelled 0';
  assert (r->>'lines_posted')::int = 6, 'lines_posted=6 got ' || r;
  assert (r#>>'{skipped,unmapped_supplier}')::int = 2, 'unmapped 2 groups';
  assert (r#>>'{skipped,tax_unknown}')::int = 2, 'tax_unknown 2';
  assert (r#>>'{skipped,no_match}')::int = 2, 'no_match 2';
  assert (r#>>'{skipped,locked}')::int = 0, 'locked 0';
  assert jsonb_array_length(r#>'{samples,unmapped_supplier}') = 2, 'unmapped samples';
  assert (select count(*) from public.business_documents where company_id = a and status = 'confirmed'
          and document_type = 'purchase' and source_type = 'upload') = 4, '4 confirmed docs';
  assert (select count(distinct (document_date, supplier_id)) from public.business_documents where company_id = a) = 4, '2 dates x 2 suppliers';
  assert (select bool_and(document_number ~ '^P-2026-[0-9]{6}$' and source_key like 'purchase-receipt:%:r1:p1')
          from public.business_documents where company_id = a), 'number and source_key';
  assert (select partner_business_number_snapshot from public.business_documents
          where company_id = a and supplier_id = '20000000-0000-0000-0000-000000000001' limit 1) = '1234567890', 'partner snapshot';
  -- 금액: 매입처1 하루 = 과세 10000+1000 + 면세 10000 = 21000, 매입처2 하루 = 3300(부가세 포함)
  assert (select total_amount from public.business_documents where company_id = a
          and supplier_id = '20000000-0000-0000-0000-000000000001' and document_date = '2026-12-01') = 21000, 'S1 total';
  assert (select total_amount from public.business_documents where company_id = a
          and supplier_id = '20000000-0000-0000-0000-000000000002' and document_date = '2026-12-01') = 3300, 'S2 total';
  -- 빈 단위는 마스터 판매단위
  assert (select unit_snapshot from public.business_document_lines l join public.business_documents d on d.id = l.document_id
          where d.company_id = a and d.supplier_id = '20000000-0000-0000-0000-000000000001' and l.tax_type_snapshot = 'taxable' limit 1) = 'EA', 'blank unit -> sales_unit';
  -- 매입처2 줄은 매입처2 자신의 매입처 상품으로 연결
  assert (select bool_and(l.supplier_product_id = '30000000-0000-0000-0000-000000000021') from public.business_document_lines l
          join public.business_documents d on d.id = l.document_id
          where d.company_id = a and d.supplier_id = '20000000-0000-0000-0000-000000000002'), 'same-supplier match preferred';
  -- 재고: 상품1 = (10 + 3) × 2일 = 26, 상품2 = 5 × 2 = 10
  select on_hand_quantity into v_bal from public.inventory_balances where company_id = a and product_catalog_id = '10000000-0000-0000-0000-000000000001';
  assert v_bal = 26, 'P1 balance 26 got ' || coalesce(v_bal::text, 'null');
  select on_hand_quantity into v_bal from public.inventory_balances where company_id = a and product_catalog_id = '10000000-0000-0000-0000-000000000002';
  assert v_bal = 10, 'P2 balance 10 got ' || coalesce(v_bal::text, 'null');
  assert (r->>'inventory_pending_lines')::int = 0, 'all lines resolve to inventory';
  -- 원장: 매입 4건, 합계 = (21000 + 3300) × 2
  assert (select count(*) from public.partner_ledger_entries where company_id = a and entry_type = 'purchase' and partner_type = 'supplier') = 4, '4 ledger rows';
  assert (select sum(amount) from public.partner_ledger_entries where company_id = a) = 48600, 'ledger sum 48600';
  -- E2 가드: 원가 줄 추가 없음, 매입가 갱신 호출 없음
  assert (select count(*)::text from public.purchase_receipt_lines) = (select v from public.test_state where k = 'receipts_before'), 'no new receipt lines';
  assert not exists (select 1 from public.purchase_receipt_lines where source = 'purchase_document'), 'no purchase_document receipts';
  assert not exists (select 1 from public.test_price_refresh_calls), 'no price refresh';
  -- 다른 회사 영향 없음
  assert not exists (select 1 from public.business_documents where company_id = '00000000-0000-0000-0000-00000000000b'), 'company B untouched';
  assert not exists (select 1 from public.inventory_balances where company_id = '00000000-0000-0000-0000-00000000000b'), 'company B balances untouched';
  assert (select count(*) from public.admin_audit_logs where action = 'purchase_documents_posted' and company_id = a and target_id is null) = 1, 'audit row';
end $$;

-- ===== 2차 실행: 같은 기간 재반영 =====
select public.post_purchase_receipt_documents('00000000-0000-0000-0000-00000000000a', '2026-12-01', '2026-12-02', '테스트 담당') as r2 \gset
\echo run2 :r2
do $$
declare
  a uuid := '00000000-0000-0000-0000-00000000000a';
  r jsonb := (select metadata - 'actor_name' from public.admin_audit_logs order by created_at desc, id desc limit 1);
begin
  assert (r->>'documents_cancelled')::int = 4, 'cancelled 4 got ' || r;
  assert (r->>'documents_created')::int = 4, 'created 4';
  assert (select count(*) from public.business_documents where company_id = a and status = 'cancelled') = 4, '4 cancelled';
  assert (select count(*) from public.business_documents where company_id = a and status = 'confirmed') = 4, '4 confirmed';
  assert (select bool_and(source_key like '%:r2:p1') from public.business_documents where company_id = a and status = 'confirmed'), 'revision 2 keys';
  assert (select on_hand_quantity from public.inventory_balances where company_id = a and product_catalog_id = '10000000-0000-0000-0000-000000000001') = 26, 'P1 not doubled';
  assert (select on_hand_quantity from public.inventory_balances where company_id = a and product_catalog_id = '10000000-0000-0000-0000-000000000002') = 10, 'P2 not doubled';
  assert (select sum(amount) from public.partner_ledger_entries where company_id = a) = 48600, 'ledger net not doubled';
  assert (select count(*) from public.partner_ledger_entries where company_id = a and entry_type = 'reversal') = 4, '4 reversals';
  assert not exists (select 1 from public.purchase_receipt_lines where source = 'purchase_document'), 'still no purchase_document receipts';
  assert (select count(*) from public.purchase_receipt_lines where invalidated_at is null) = (select v::int - 1 from public.test_state where k = 'receipts_before'), 'upload receipts untouched';
  assert not exists (select 1 from public.test_price_refresh_calls), 'no price refresh after cancel';
end $$;

-- ===== 3차 실행: 세금계산서 잠금 묶음은 건드리지 않는다 =====
do $$ begin
  perform set_config('app.erp_document_transition', 'tax_lock', true);
  update public.business_documents set tax_invoice_locked_at = now(), updated_at = now()
  where company_id = '00000000-0000-0000-0000-00000000000a' and status = 'confirmed'
    and supplier_id = '20000000-0000-0000-0000-000000000001' and document_date = '2026-12-01';
  perform set_config('app.erp_document_transition', '', true);
end $$;
select public.post_purchase_receipt_documents('00000000-0000-0000-0000-00000000000a', '2026-12-01', '2026-12-02', '테스트 담당') as r3 \gset
\echo run3 :r3
do $$
declare
  a uuid := '00000000-0000-0000-0000-00000000000a';
  r jsonb := (select metadata - 'actor_name' from public.admin_audit_logs order by created_at desc, id desc limit 1);
begin
  assert (r#>>'{skipped,locked}')::int = 1, 'locked 1 got ' || r;
  assert (r->>'documents_cancelled')::int = 3, 'cancelled 3';
  assert (r->>'documents_created')::int = 3, 'created 3';
  assert (r#>>'{samples,locked,0,supplier}') = '테스트식자재', 'locked sample';
  assert (select count(*) from public.business_documents where company_id = a and status = 'confirmed') = 4, 'still 4 confirmed';
  assert (select status from public.business_documents where company_id = a and tax_invoice_locked_at is not null) = 'confirmed', 'locked doc kept';
  assert (select on_hand_quantity from public.inventory_balances where company_id = a and product_catalog_id = '10000000-0000-0000-0000-000000000001') = 26, 'P1 still 26';
  assert (select sum(amount) from public.partner_ledger_entries where company_id = a) = 48600, 'ledger still 48600';
end $$;

-- ===== 500줄 초과 분할 + 금액 0 묶음 =====
do $$
declare i integer;
begin
  for i in 1..501 loop
    perform pg_temp.add_receipt('00000000-0000-0000-0000-00000000000a', '2026-12-03', '테스트식자재',
      '10000000-0000-0000-0000-000000000001', 'EA', 1, 100, 'taxable', 10000 + i);
  end loop;
  perform pg_temp.add_receipt('00000000-0000-0000-0000-00000000000a', '2026-12-03', '테스트유통',
    '10000000-0000-0000-0000-000000000001', 'EA', 2, 0, 'taxable', 20000);
end $$;
select public.post_purchase_receipt_documents('00000000-0000-0000-0000-00000000000a', '2026-12-03', '2026-12-03', '테스트 담당') as r4 \gset
\echo run4 :r4
do $$
declare
  a uuid := '00000000-0000-0000-0000-00000000000a';
  r jsonb := (select metadata - 'actor_name' from public.admin_audit_logs order by created_at desc, id desc limit 1);
begin
  assert (r->>'documents_created')::int = 2, 'split into 2 docs got ' || r;
  assert (r->>'lines_posted')::int = 501, '501 lines';
  assert (r#>>'{skipped,zero_amount}')::int = 1, 'zero amount group skipped';
  assert (select array_agg(c order by c) from (select count(*) c from public.business_document_lines l
          join public.business_documents d on d.id = l.document_id where d.company_id = a and d.document_date = '2026-12-03'
          group by d.id) x) = array[1, 500]::bigint[], '500 + 1';
  assert (select count(*) from public.business_documents where company_id = a and document_date = '2026-12-03'
          and source_key like '%:r1:p_') = 2, 'part suffix';
  assert (select on_hand_quantity from public.inventory_balances where company_id = a and product_catalog_id = '10000000-0000-0000-0000-000000000001') = 527, 'P1 26 + 501';
end $$;

-- ===== 대조군: 수동 매입 전표는 E2 트리거가 그대로 원가 줄을 남긴다 =====
do $$
declare v_id uuid;
begin
  insert into public.business_documents(company_id, document_type, document_number, document_date, supplier_id,
    partner_name_snapshot, source_type, created_by_name)
  values ('00000000-0000-0000-0000-00000000000a', 'purchase', public.next_erp_number('00000000-0000-0000-0000-00000000000a', 'purchase', '2026-12-05'),
    '2026-12-05', '20000000-0000-0000-0000-000000000001', '테스트식자재', 'manual', '테스트 담당')
  returning id into v_id;
  insert into public.business_document_lines(company_id, document_id, supplier_product_id, product_name_snapshot,
    unit_snapshot, tax_type_snapshot, quantity, unit_price)
  values ('00000000-0000-0000-0000-00000000000a', v_id, '30000000-0000-0000-0000-000000000011', '가짜상품1', 'EA', 'taxable', 2, 1000);
  perform public.confirm_business_document('00000000-0000-0000-0000-00000000000a', v_id, null, '테스트 담당');
  assert (select count(*) from public.purchase_receipt_lines where source = 'purchase_document' and business_document_id = v_id) = 1,
    'manual purchase doc still records cost via E2';
  assert exists (select 1 from public.test_price_refresh_calls), 'manual doc refreshes price';
end $$;

-- ===== 되돌리기 =====
\ir 20261230-erp-19-purchase-receipt-documents.down.sql
do $$ begin
  assert to_regprocedure('public.post_purchase_receipt_documents(uuid,date,date,text)') is null, 'rpc dropped';
  assert to_regclass('public.partner_ledger_entries_source_document_idx') is null, 'index dropped';
  assert md5(pg_get_functiondef('public.record_purchase_document_costs()'::regprocedure))
    = (select v from public.test_state where k = 'rpdc_md5_before'), 'E2 trigger function restored byte-identical';
end $$;
\echo ERP-19 PG17 synthetic test passed
