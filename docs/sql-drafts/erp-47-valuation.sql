-- ERP-47 승인 전 초안. 평가 결과만 고정하고 원장 전기는 유지한다.
create table public.inventory_month_valuations (
  company_id uuid not null references public.companies(id),
  month_start date not null check (extract(day from month_start) = 1),
  items jsonb not null,
  closed_at timestamptz not null default now(),
  closed_by text not null,
  primary key(company_id, month_start)
);
alter table public.inventory_month_valuations enable row level security;
revoke all on public.inventory_month_valuations from public, anon, authenticated, service_role;
grant select, insert on public.inventory_month_valuations to service_role;

create function public.inventory_month_valuation(p_company uuid, p_month date, p_actor text default null)
returns jsonb language plpgsql security invoker set search_path = public, pg_temp as $$
declare
  snapshot public.inventory_month_valuations%rowtype;
  cutoff date := (p_month + interval '1 month')::date;
begin
  if p_month is null or extract(day from p_month) <> 1 then raise exception 'Invalid month'; end if;
  if p_actor is not null then
    if cutoff > (now() at time zone 'Asia/Seoul')::date then raise exception 'Month still open'; end if;
    perform pg_advisory_xact_lock(hashtext(p_company::text), hashtext(p_month::text));
  end if;
  select * into snapshot from public.inventory_month_valuations where company_id=p_company and month_start=p_month;
  if not found then
    with totals as (
      select product_catalog_id, sum(quantity_delta) as qty, sum(value_delta) as amount
      from public.inventory_movements
      where company_id=p_company and business_date < cutoff
      group by product_catalog_id
    )
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', p.id, 'code', coalesce(p.product_code,''), 'name', coalesce(p.canonical_name,p.purchase_product_name),
      'unit', coalesce(u.unit_name,p.sales_unit,'EA'), 'quantity', t.qty,
      'average', round(t.amount / nullif(t.qty,0), 4), 'amount', t.amount
    ) order by p.product_code,p.id),'[]'::jsonb) into snapshot.items
    from totals t join public.product_catalog p on p.company_id=p_company and p.id=t.product_catalog_id
    left join public.product_unit_conversions u on u.company_id=p_company and u.product_catalog_id=p.id and u.is_base and u.is_confirmed;
    if p_actor is not null then
      insert into public.inventory_month_valuations(company_id,month_start,items,closed_by)
      values(p_company,p_month,snapshot.items,p_actor) returning * into snapshot;
    end if;
  end if;
  return jsonb_build_object('items',snapshot.items,'closedAt',snapshot.closed_at,'closedBy',snapshot.closed_by);
end;
$$;
revoke all on function public.inventory_month_valuation(uuid,date,text) from public, anon, authenticated;
grant execute on function public.inventory_month_valuation(uuid,date,text) to service_role;
