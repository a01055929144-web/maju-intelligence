-- ERP-49 draft. Only the service role may call this after company/manager checks.
begin;
create table public.product_master_aliases (
  company_id uuid not null references public.companies(id),
  source_id uuid primary key references public.product_catalog(id),
  target_id uuid not null references public.product_catalog(id),
  old_name text not null,
  created_at timestamptz not null default now(),
  check (source_id <> target_id)
);
create index product_master_alias_target on public.product_master_aliases(company_id,target_id);
alter table public.product_master_aliases enable row level security;
revoke all on public.product_master_aliases from public, anon, authenticated;
grant select, insert on public.product_master_aliases to service_role;

create function public.merge_product_master_v1(p_company uuid, p_source uuid default null, p_target uuid default null,
  p_code text default null, p_old_name text default null, p_target_name text default null)
returns uuid[] language plpgsql security invoker set search_path = public, pg_temp as $$
begin
  -- Company-only probe: exclude retired IDs from hidden-product rematching.
  if p_source is null and p_target is null then
    return array(select source_id from public.product_master_aliases where company_id=p_company);
  end if;
  if p_source is null or p_target is null or p_source = p_target or nullif(btrim(p_code),'') is null
     or p_code ~ '^P-[0-9]{6,}$' then raise exception 'product_master_invalid_pair'; end if;
  perform 1 from public.product_catalog where company_id=p_company and id in (p_source,p_target) order by id for update;
  if not exists (select 1 from public.product_catalog where company_id=p_company and id=p_target and is_active
      and btrim(product_code)=p_code and coalesce(nullif(canonical_name,''),purchase_product_name)=p_target_name)
    or (select count(*) from public.product_catalog where company_id=p_company and btrim(product_code)=p_code) <> 1
    or exists (select 1 from public.product_master_aliases where company_id=p_company and (target_id=p_source or source_id in (p_target,p_source)))
  then raise exception 'product_master_target_changed'; end if;
  update public.product_catalog set is_active=false, updated_at=now()
    where company_id=p_company and id=p_source and is_active
    and (nullif(btrim(product_code),'') is null or btrim(product_code) ~ '^P-[0-9]{6,}$')
    and coalesce(nullif(canonical_name,''),purchase_product_name)=p_old_name and btrim(p_old_name)<>'';
  if not found then raise exception 'product_master_source_changed'; end if;
  insert into public.product_master_aliases(company_id,source_id,target_id,old_name)
    values(p_company,p_source,p_target,p_old_name);
  return array[p_source];
end $$;
revoke all on function public.merge_product_master_v1(uuid,uuid,uuid,text,text,text) from public, anon, authenticated;
grant execute on function public.merge_product_master_v1(uuid,uuid,uuid,text,text,text) to service_role;
commit;
