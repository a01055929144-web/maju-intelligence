-- CX-162 DRAFT ONLY. Do not apply without representative approval.
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

create table public.delivery_route_import_batches (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  file_hash text not null check(file_hash ~ '^[a-f0-9]{64}$'),
  original_filename text not null check(length(original_filename) between 1 and 255),
  delivery_date date not null,
  mapping jsonb not null,
  status text not null default 'review' check(status in('review','confirmed')),
  change_count integer not null default 0 check(change_count>=0),
  route_applied boolean not null default false,
  created_by uuid references public.app_users(id) on delete set null,
  created_at timestamptz not null default now(),
  confirmed_at timestamptz,
  unique(company_id,file_hash,delivery_date),
  unique(company_id,id)
);

create table public.delivery_route_import_rows (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  batch_id uuid not null,
  row_number integer not null check(row_number > 0),
  row_key text not null,
  raw_data jsonb not null,
  customer_id uuid,
  match_key text not null,
  match_method text not null check(match_method in('business_number','customer_code','phone','name','memory','unmatched')),
  match_status text not null check(match_status in('matched','needs_review')),
  delivery_date date not null,
  document_key text,
  document_summary_only boolean not null default false,
  product_key text,
  product_name text,
  specification text,
  quantity numeric,
  unit text,
  unit_price text,
  vat text,
  supply_amount text,
  total_amount text,
  quantity_mode text check(quantity_mode is null or quantity_mode='additional'),
  memo text check(memo is null or length(memo) <= 1000),
  created_at timestamptz not null default now(),
  unique(company_id,batch_id,row_key),
  foreign key(company_id,batch_id) references public.delivery_route_import_batches(company_id,id) on delete cascade,
  foreign key(company_id,customer_id) references public.normalized_customers(company_id,id) on delete restrict
);

create table public.delivery_route_import_match_memory (
  company_id uuid not null references public.companies(id) on delete cascade,
  match_key text not null,
  customer_id uuid not null,
  updated_by uuid references public.app_users(id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key(company_id,match_key),
  foreign key(company_id,customer_id) references public.normalized_customers(company_id,id) on delete cascade
);

do $$ begin
  if exists(
    select r.company_id,r.route_date,customer.id
    from public.route_plan_confirmations r,jsonb_array_elements_text(r.customer_ids) customer(id)
    group by r.company_id,r.route_date,customer.id having count(*)>1
  ) then raise exception 'duplicate_route_plan_customer_assignment_exists'; end if;
end $$;
create table public.route_plan_customer_assignments (
  company_id uuid not null references public.companies(id) on delete cascade,
  route_date date not null,
  customer_id uuid not null,
  driver_name text not null,
  updated_at timestamptz not null default now(),
  primary key(company_id,route_date,customer_id),
  foreign key(company_id,customer_id) references public.normalized_customers(company_id,id) on delete restrict
);
insert into public.route_plan_customer_assignments(company_id,route_date,customer_id,driver_name,updated_at)
select r.company_id,r.route_date,customer.id::uuid,r.driver_name,r.updated_at
from public.route_plan_confirmations r,jsonb_array_elements_text(r.customer_ids) customer(id);

create index delivery_route_import_rows_review_idx on public.delivery_route_import_rows(company_id,batch_id,match_status,row_number);
create index delivery_route_import_rows_customer_idx on public.delivery_route_import_rows(company_id,delivery_date,customer_id) where customer_id is not null;

alter table public.delivery_route_import_batches enable row level security;
alter table public.delivery_route_import_rows enable row level security;
alter table public.delivery_route_import_match_memory enable row level security;
alter table public.route_plan_customer_assignments enable row level security;
revoke all on public.delivery_route_import_batches,public.delivery_route_import_rows,public.delivery_route_import_match_memory,public.route_plan_customer_assignments from public,anon,authenticated;
grant select,insert,update on public.delivery_route_import_batches,public.delivery_route_import_rows,public.delivery_route_import_match_memory to service_role;
grant select,insert,update,delete on public.route_plan_customer_assignments to service_role;

create function public.write_route_plan_confirmation(
  p_company_id uuid,p_driver_name text,p_route_date date,p_customer_ids jsonb,p_confirmed_by text,p_append boolean default false
) returns void language plpgsql security invoker set search_path='' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(p_company_id::text||':'||p_route_date::text,0));
  if btrim(p_driver_name)='' or jsonb_typeof(p_customer_ids)<>'array'
    or (select count(*) from jsonb_array_elements_text(p_customer_ids))
      <> (select count(distinct id) from jsonb_array_elements_text(p_customer_ids) ids(id))
    or exists(select 1 from jsonb_array_elements_text(p_customer_ids) ids(id)
      left join public.normalized_customers c on c.company_id=p_company_id and c.id=ids.id::uuid where c.id is null) then
    raise exception 'invalid_route_plan_confirmation';
  end if;
  if not p_append then
    delete from public.route_plan_customer_assignments assignment
    where assignment.company_id=p_company_id and assignment.route_date=p_route_date and assignment.driver_name=btrim(p_driver_name)
      and not exists(select 1 from jsonb_array_elements_text(p_customer_ids) incoming(id) where incoming.id=assignment.customer_id::text);
  end if;
  insert into public.route_plan_customer_assignments(company_id,route_date,customer_id,driver_name,updated_at)
  select p_company_id,p_route_date,id::uuid,btrim(p_driver_name),now() from jsonb_array_elements_text(p_customer_ids) ids(id)
  on conflict(company_id,route_date,customer_id) do update set driver_name=excluded.driver_name,updated_at=now();

  update public.route_plan_confirmations route set customer_ids=coalesce((
    select jsonb_agg(existing.id order by existing.position)
    from jsonb_array_elements_text(route.customer_ids) with ordinality existing(id,position)
    where not exists(select 1 from jsonb_array_elements_text(p_customer_ids) incoming(id) where incoming.id=existing.id)
  ),'[]'::jsonb),updated_at=now()
  where route.company_id=p_company_id and route.route_date=p_route_date and route.driver_name<>btrim(p_driver_name)
    and exists(select 1 from jsonb_array_elements_text(route.customer_ids) existing(id)
      join jsonb_array_elements_text(p_customer_ids) incoming(id) using(id));

  update public.route_plan_confirmations route set customer_ids=coalesce((
    select jsonb_agg(existing.id order by existing.position)
    from jsonb_array_elements_text(route.customer_ids) with ordinality existing(id,position)
    where not exists(select 1 from jsonb_array_elements_text(p_customer_ids) incoming(id) where incoming.id=existing.id)
  ),'[]'::jsonb),updated_at=now()
  where route.company_id=p_company_id and route.route_date=p_route_date;

  insert into public.route_plan_confirmations(company_id,driver_name,route_date,customer_ids,confirmed_by,updated_at)
  values(p_company_id,btrim(p_driver_name),p_route_date,p_customer_ids,p_confirmed_by,now())
  on conflict(company_id,driver_name,route_date) do update set
    customer_ids=case when p_append then (select jsonb_agg(id order by first_seen) from (
      select id,min(position) first_seen from jsonb_array_elements_text(public.route_plan_confirmations.customer_ids||excluded.customer_ids)
        with ordinality ids(id,position) group by id
    ) merged) else excluded.customer_ids end,
    confirmed_by=excluded.confirmed_by,updated_at=now();
end $$;
revoke all on function public.write_route_plan_confirmation(uuid,text,date,jsonb,text,boolean) from public,anon,authenticated;
grant execute on function public.write_route_plan_confirmation(uuid,text,date,jsonb,text,boolean) to service_role;

create function public.confirm_delivery_route_import(
  p_company_id uuid, p_file_hash text, p_original_filename text, p_delivery_date date,
  p_mapping jsonb, p_rows jsonb, p_confirmations jsonb, p_confirmed_by text
) returns table(result_batch_id uuid,result_row_count integer,result_stop_count integer,result_change_count integer,result_route_applied boolean)
language plpgsql security invoker set search_path='' as $$
declare
  v_batch_id uuid;
  v_confirmation jsonb;
  v_customer_ids jsonb;
  v_driver_name text;
  v_change_count integer;
  v_existing_batch_id uuid;
  v_existing_status text;
  v_route_applied boolean;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_company_id::text||':'||p_delivery_date::text,0));
  if jsonb_typeof(p_rows)<>'array' or jsonb_array_length(p_rows)=0
    or jsonb_typeof(p_confirmations)<>'array' or jsonb_array_length(p_confirmations)=0 then
    raise exception 'delivery_import_rows_and_confirmations_required';
  end if;
  if exists(select 1 from jsonb_array_elements(p_rows) r where not exists(
      select 1 from jsonb_array_elements(p_confirmations) c,jsonb_array_elements_text(c->'customerIds') x(id)
      where x.id=r->>'customer_id'))
    or exists(select 1 from jsonb_array_elements(p_confirmations) c,jsonb_array_elements_text(c->'customerIds') x(id)
      where not exists(select 1 from jsonb_array_elements(p_rows) r where r->>'customer_id'=x.id))
    or (select count(*) from jsonb_array_elements(p_confirmations) c,jsonb_array_elements_text(c->'customerIds'))
      <> (select count(distinct x.id) from jsonb_array_elements(p_confirmations) c,jsonb_array_elements_text(c->'customerIds') x(id)) then
    raise exception 'each_imported_customer_requires_one_route_assignment';
  end if;

  select id,status into v_existing_batch_id,v_existing_status from public.delivery_route_import_batches
  where company_id=p_company_id and file_hash=p_file_hash and delivery_date=p_delivery_date;
  select count(*)::integer into v_change_count from jsonb_array_elements(p_rows) incoming
  left join public.delivery_route_import_rows existing on existing.company_id=p_company_id and existing.batch_id=v_existing_batch_id
    and existing.row_key=incoming->>'row_key' and existing.raw_data=incoming->'raw_data'
  where existing.id is null;
  v_route_applied:=not exists(select 1 from public.route_plan_confirmations
    where company_id=p_company_id and route_date=p_delivery_date);
  if v_route_applied then v_change_count:=0; end if;

  insert into public.delivery_route_import_batches(company_id,file_hash,original_filename,delivery_date,mapping,status,change_count,route_applied,confirmed_at)
  values(p_company_id,p_file_hash,p_original_filename,p_delivery_date,p_mapping,
    case when v_route_applied then 'confirmed' when v_existing_status='review' then 'review'
      when v_change_count=0 then 'confirmed' else 'review' end,v_change_count,v_route_applied,
    case when v_route_applied then now() else null end)
  on conflict(company_id,file_hash,delivery_date) do update set
    original_filename=excluded.original_filename,mapping=excluded.mapping,status=excluded.status,
    change_count=case when public.delivery_route_import_batches.status='review'
      then greatest(public.delivery_route_import_batches.change_count,excluded.change_count) else excluded.change_count end,
    route_applied=public.delivery_route_import_batches.route_applied or excluded.route_applied,
    confirmed_at=coalesce(public.delivery_route_import_batches.confirmed_at,excluded.confirmed_at)
  returning id,change_count into v_batch_id,v_change_count;

  insert into public.delivery_route_import_rows(
    company_id,batch_id,row_number,row_key,raw_data,customer_id,match_key,match_method,match_status,delivery_date,
    document_key,document_summary_only,product_key,product_name,specification,quantity,unit,unit_price,vat,supply_amount,total_amount,quantity_mode,memo
  )
  select p_company_id,v_batch_id,(r->>'row_number')::integer,r->>'row_key',r->'raw_data',(r->>'customer_id')::uuid,
    r->>'match_key',r->>'match_method','matched',p_delivery_date,r->>'document_key',coalesce((r->>'document_summary_only')::boolean,false),
    r->>'product_key',r->>'product_name',r->>'specification',nullif(r->>'quantity','')::numeric,r->>'unit',r->>'unit_price',r->>'vat',
    r->>'supply_amount',r->>'total_amount',r->>'quantity_mode',r->>'memo'
  from jsonb_array_elements(p_rows) r
  on conflict(company_id,batch_id,row_key) do update set
    raw_data=excluded.raw_data,customer_id=excluded.customer_id,match_key=excluded.match_key,match_method=excluded.match_method,
    document_key=excluded.document_key,document_summary_only=excluded.document_summary_only,product_key=excluded.product_key,
    product_name=excluded.product_name,specification=excluded.specification,quantity=excluded.quantity,unit=excluded.unit,
    unit_price=excluded.unit_price,vat=excluded.vat,supply_amount=excluded.supply_amount,total_amount=excluded.total_amount,
    quantity_mode=excluded.quantity_mode,memo=excluded.memo;

  for v_confirmation in select value from jsonb_array_elements(p_confirmations) loop
    v_driver_name:=btrim(v_confirmation->>'driverName');
    v_customer_ids:=v_confirmation->'customerIds';
    if v_driver_name='' or jsonb_typeof(v_customer_ids)<>'array' or jsonb_array_length(v_customer_ids)=0
      or exists(select 1 from jsonb_array_elements_text(v_customer_ids) x(id)
        left join public.normalized_customers c on c.company_id=p_company_id and c.id=x.id::uuid where c.id is null) then
      raise exception 'invalid_delivery_route_confirmation';
    end if;
    if v_route_applied then perform public.write_route_plan_confirmation(p_company_id,v_driver_name,p_delivery_date,v_customer_ids,p_confirmed_by,true); end if;
  end loop;

  return query select v_batch_id,count(*)::integer,count(distinct r.customer_id)::integer,v_change_count,v_route_applied
    from public.delivery_route_import_rows r where r.company_id=p_company_id and r.batch_id=v_batch_id;
end $$;
revoke all on function public.confirm_delivery_route_import(uuid,text,text,date,jsonb,jsonb,jsonb,text) from public,anon,authenticated;
grant execute on function public.confirm_delivery_route_import(uuid,text,text,date,jsonb,jsonb,jsonb,text) to service_role;

comment on table public.delivery_route_import_batches is 'CX-162 file-level idempotency; feature remains OFF until approved.';
comment on table public.delivery_route_import_rows is 'CX-162 row-level idempotency and human-review result. Never creates customers.';
commit;
