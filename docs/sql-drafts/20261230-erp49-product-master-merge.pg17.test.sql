-- Empty synthetic database only. psql -X -v ON_ERROR_STOP=1
do $$ begin
  if current_setting('server_version_num')::int / 10000 <> 17 or to_regclass('public.companies') is not null then
    raise exception 'requires isolated empty PG17';
  end if;
end $$;
create role service_role bypassrls;
create role anon;
create role authenticated;
create table public.companies(id uuid primary key);
create table public.product_catalog(id uuid primary key, company_id uuid, canonical_name text, purchase_product_name text,
  product_code text, is_active boolean default true, updated_at timestamptz default now());
grant select,update on public.product_catalog to service_role;
\ir 20261230-erp49-product-master-merge.sql
begin;
insert into public.companies select md5(i::text)::uuid from generate_series(1,2) i;
insert into public.product_catalog(id,company_id,canonical_name,product_code) values
(md5('a')::uuid,md5('1')::uuid,'Old','P-123456'),
(md5('b')::uuid,md5('1')::uuid,'New','X'),
(md5('c')::uuid,md5('2')::uuid,'Other','X');
create table history(product_id uuid references public.product_catalog);
insert into history values(md5('a')::uuid);
set local role service_role;
do $$
declare co uuid:=md5('1')::uuid; a uuid:=md5('a')::uuid; b uuid:=md5('b')::uuid; c uuid:=md5('c')::uuid;
begin
  assert not has_function_privilege('authenticated','public.merge_product_master_v1(uuid,uuid,uuid,text,text,text)','execute');
  begin
    perform merge_product_master_v1(co,a,c,'X','Old','Other');
    raise exception 'cross tenant accepted';
  exception when raise_exception then if sqlerrm <> 'product_master_target_changed' then raise; end if; end;
  begin
    perform merge_product_master_v1(co,a,b,'X','Changed','New');
    raise exception 'stale accepted';
  exception when raise_exception then if sqlerrm <> 'product_master_source_changed' then raise; end if; end;
  assert cardinality(merge_product_master_v1(co))=0;
  perform merge_product_master_v1(co,a,b,'X','Old','New');
  assert merge_product_master_v1(co)=array[a];
  assert cardinality(merge_product_master_v1(md5('2')::uuid))=0;
  assert exists(select from product_master_aliases where source_id=a and target_id=b and old_name='Old');
  assert exists(select from product_catalog where id=a and not is_active);
  assert exists(select from product_catalog where id=b and is_active and product_code='X');
  begin
    perform merge_product_master_v1(co,a,b,'X','Old','New');
    raise exception 'duplicate accepted';
  exception when raise_exception then if sqlerrm <> 'product_master_target_changed' then raise; end if; end;
end $$;
reset role;
do $$ begin assert (select product_id=md5('a')::uuid from history); end $$;
rollback;
\ir 20261230-erp49-product-master-merge.down.sql
do $$ begin
  assert to_regclass('public.product_master_aliases') is null;
  assert to_regprocedure('public.merge_product_master_v1(uuid,uuid,uuid,text,text,text)') is null;
end $$;
