-- ERP-35 / R18 검토 초안. 실행·배포 대상 아님. ERP-37 입고·전표·원장 쓰기 없음.
begin;
-- 과거 order-and-purchasing-foundation.sql은 참고 초안이다. 기존 테이블이 있으면 덮어쓰지 않는다.
create unique index erp35_supplier_product_scope_uq
  on public.supplier_products(company_id,supplier_id,id);

create table public.purchase_orders (
  id uuid primary key,
  company_id uuid not null references public.companies(id) on delete restrict,
  supplier_id uuid not null,
  order_date date not null,
  expected_receipt_date date,
  status text not null default 'draft'
    check (status in ('draft','ordered','partially_received','received','cancelled')),
  source_type text not null check (source_type in ('purchase_sheet','supplier_order')),
  source_key text not null check (length(btrim(source_key)) between 1 and 200),
  revision integer not null default 1 check (revision > 0),
  memo text not null default '' check (length(memo) <= 1000),
  created_by_name text not null,
  updated_by_name text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  ordered_at timestamptz,
  cancelled_at timestamptz,
  last_request_hash bytea not null,
  unique(company_id,id,supplier_id),
  unique(company_id,supplier_id,source_type,source_key),
  foreign key(company_id,supplier_id) references public.product_suppliers(company_id,id) on delete restrict,
  check (expected_receipt_date is null or expected_receipt_date >= order_date),
  check ((status = 'cancelled') = (cancelled_at is not null)),
  check (status = 'cancelled' or (status = 'draft') = (ordered_at is null))
);
create index erp35_purchase_orders_list on public.purchase_orders(company_id,order_date desc,id desc);
create table public.purchase_order_lines (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  purchase_order_id uuid not null,
  supplier_id uuid not null,
  line_no integer not null check (line_no between 1 and 5000),
  supplier_product_id uuid not null,
  quantity numeric(14,3) not null check (quantity > 0 and quantity <> 'NaN'::numeric),
  unit_price numeric(16,2) not null check (unit_price >= 0 and unit_price <> 'NaN'::numeric),
  unit text not null check (length(btrim(unit)) between 1 and 40),
  received_quantity numeric(14,3) not null default 0 check (received_quantity between 0 and quantity),
  unique(company_id,purchase_order_id,line_no),
  unique(company_id,id),
  foreign key(company_id,purchase_order_id,supplier_id)
    references public.purchase_orders(company_id,id,supplier_id) on delete cascade,
  foreign key(company_id,supplier_id,supplier_product_id)
    references public.supplier_products(company_id,supplier_id,id) on delete restrict
);
create index erp35_purchase_lines_supplier on public.purchase_order_lines(company_id,supplier_id,supplier_product_id);
alter table public.purchase_orders enable row level security;
alter table public.purchase_order_lines enable row level security;
revoke all on public.purchase_orders, public.purchase_order_lines from public, anon, authenticated, service_role;
grant select on public.purchase_orders, public.purchase_order_lines to service_role;

create function public.save_purchase_order(
  p_company_id uuid, p_order_id uuid, p_expected_revision integer, p_action text,
  p_header jsonb, p_lines jsonb, p_actor_name text
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  prior public.purchase_orders%rowtype;
  saved public.purchase_orders%rowtype;
  supplier uuid;
  request_hash bytea;
  actor text := btrim(p_actor_name);
  n integer;
begin
  if p_company_id is null or p_order_id is null or p_expected_revision is null or p_expected_revision < 0
     or p_action is null or p_action not in ('save','confirm','cancel')
     or jsonb_typeof(p_header) is distinct from 'object' or jsonb_typeof(p_lines) is distinct from 'array'
     or coalesce(length(actor),0) not between 1 and 100 then
    raise exception 'purchase_order_invalid';
  end if;
  request_hash := sha256(convert_to(jsonb_build_array(p_expected_revision,p_action,p_header,p_lines)::text, 'UTF8'));
  -- 최초 생성과 동일 요청 재시도를 같은 회사·주문 단위로 직렬화한다.
  perform pg_advisory_xact_lock(hashtextextended(p_company_id::text || ':' || p_order_id::text, 0));
  select * into prior from public.purchase_orders where company_id=p_company_id and id=p_order_id for update;
  if prior.last_request_hash=request_hash then
    saved := prior;
  elsif coalesce(prior.revision,0) <> p_expected_revision then
    raise exception 'purchase_order_stale';
  elsif p_action='cancel' then
    if prior.id is null or prior.status not in ('draft','ordered') or exists (
      select 1 from public.purchase_order_lines where company_id=p_company_id and purchase_order_id=p_order_id and received_quantity>0
    ) then raise exception 'purchase_order_cancel_blocked'; end if;
    update public.purchase_orders set status='cancelled', cancelled_at=now(), updated_at=now(),
      updated_by_name=actor, revision=revision+1, last_request_hash=request_hash
    where company_id=p_company_id and id=p_order_id returning * into saved;
  else
    if prior.id is not null and prior.status <> 'draft' then raise exception 'purchase_order_locked'; end if;
    supplier := (p_header->>'supplierId')::uuid;
    if jsonb_array_length(p_lines) not between 1 and 5000
       or not exists (select 1 from public.product_suppliers where company_id=p_company_id and id=supplier and is_active)
       or (prior.id is not null and (prior.supplier_id<>supplier or prior.source_type is distinct from p_header->>'sourceType'
         or prior.source_key is distinct from btrim(p_header->>'sourceKey'))) then
      raise exception 'purchase_order_header';
    end if;
    select count(*) into n from jsonb_array_elements(p_lines) x
    join public.supplier_products sp on sp.company_id=p_company_id and sp.supplier_id=supplier
      and sp.id=(x->>'supplierProductId')::uuid and sp.is_active
    where jsonb_typeof(x->'quantity')='number' and (x->>'quantity')::numeric>0
      and (x->>'quantity')::numeric=round((x->>'quantity')::numeric,3)
      and jsonb_typeof(x->'unitPrice')='number' and (x->>'unitPrice')::numeric>=0
      and (x->>'unitPrice')::numeric=round((x->>'unitPrice')::numeric,2)
      and jsonb_typeof(x->'unit')='string' and length(btrim(x->>'unit')) between 1 and 40;
    if n<>jsonb_array_length(p_lines) then raise exception 'purchase_order_invalid_line'; end if;

    insert into public.purchase_orders as po(id,company_id,supplier_id,order_date,expected_receipt_date,
      source_type,source_key,status,ordered_at,memo,created_by_name,updated_by_name,last_request_hash)
    values(p_order_id,p_company_id,supplier,(p_header->>'orderDate')::date,nullif(p_header->>'expectedReceiptDate','')::date,
      p_header->>'sourceType',btrim(p_header->>'sourceKey'),case when p_action='confirm' then 'ordered' else 'draft' end,
      case when p_action='confirm' then now() end,coalesce(p_header->>'memo',''),actor,actor,request_hash)
    on conflict(id) do update set order_date=excluded.order_date,expected_receipt_date=excluded.expected_receipt_date,
      status=excluded.status,ordered_at=excluded.ordered_at,memo=excluded.memo,updated_by_name=actor,updated_at=now(),
      last_request_hash=request_hash,revision=po.revision+1
    where po.company_id=p_company_id and po.status='draft' and po.revision=p_expected_revision
    returning * into saved;
    if not found then raise exception 'purchase_order_stale'; end if;

    delete from public.purchase_order_lines where company_id=p_company_id and purchase_order_id=p_order_id;
    insert into public.purchase_order_lines(company_id,purchase_order_id,supplier_id,line_no,supplier_product_id,quantity,unit_price,unit)
    select p_company_id,p_order_id,supplier,ord,(x->>'supplierProductId')::uuid,
           (x->>'quantity')::numeric,(x->>'unitPrice')::numeric,btrim(x->>'unit')
    from jsonb_array_elements(p_lines) with ordinality as lines(x,ord);
  end if;
  return jsonb_build_object('orderId',saved.id,'status',saved.status,'revision',saved.revision,'lineCount',
    (select count(*) from public.purchase_order_lines where company_id=p_company_id and purchase_order_id=p_order_id));
end $$;
revoke all on function public.save_purchase_order(uuid,uuid,integer,text,jsonb,jsonb,text) from public,anon,authenticated;
grant execute on function public.save_purchase_order(uuid,uuid,integer,text,jsonb,jsonb,text) to service_role;
commit;
