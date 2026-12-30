-- 격리한 일회용 PG17 전용. 운영 실행 금지.
\set ON_ERROR_STOP on
do $$ begin
  if current_database() <> 'erp35_fixture' or current_setting('server_version_num')::int / 10000 <> 17
    or current_setting('cluster_name') <> 'erp35_synthetic' then raise exception 'isolated_pg17_required'; end if;
end $$;
create role anon;
create role authenticated;
create role service_role bypassrls;
create table public.companies(id uuid primary key);
create table public.product_suppliers(company_id uuid, id uuid, is_active boolean, unique(company_id,id));
create table public.supplier_products(company_id uuid,supplier_id uuid,id uuid,is_active boolean,unique(company_id,id),
  foreign key(company_id,supplier_id) references public.product_suppliers(company_id,id));
insert into public.companies values ('10000000-0000-4000-8000-000000000001'),('10000000-0000-4000-8000-000000000002');
insert into public.product_suppliers select id,'20000000-0000-4000-8000-000000000001',true from public.companies;
insert into public.product_suppliers values ('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000002',true);
insert into public.supplier_products select company_id,id,('30000000-0000-4000-8000-'||right(id::text,12))::uuid,true from public.product_suppliers
where company_id='10000000-0000-4000-8000-000000000001';
insert into public.supplier_products values ('10000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000003',true);
\ir ../../docs/sql-drafts/20261230-erp-35-purchase-orders.sql
set role service_role;
do $$
begin
  begin
    insert into public.purchase_orders(id) values(gen_random_uuid());
    raise exception 'table write bypass';
  exception when insufficient_privilege then null; end;
  begin
    perform public.save_purchase_order(null,null,0,'save','{}','[]','fixture');
    raise exception 'missing scope allowed';
  exception when raise_exception then if sqlerrm<>'purchase_order_invalid' then raise; end if; end;
end $$;
reset role;
do $$
declare
 c uuid := '10000000-0000-4000-8000-000000000001';
 o uuid := '40000000-0000-4000-8000-000000000001';
 h jsonb := '{"supplierId":"20000000-0000-4000-8000-000000000001","orderDate":"2026-12-30","expectedReceiptDate":"2026-12-31","sourceType":"purchase_sheet","sourceKey":"fixture"}';
 lines jsonb := '[{"supplierProductId":"30000000-0000-4000-8000-000000000001","quantity":1.125,"unitPrice":125.25,"unit":"kg"}]';
 bad jsonb;
 result jsonb;
begin
 if has_function_privilege('authenticated','public.save_purchase_order(uuid,uuid,integer,text,jsonb,jsonb,text)','execute')
    or has_table_privilege('service_role','public.purchase_orders','insert')
    or not has_function_privilege('service_role','public.save_purchase_order(uuid,uuid,integer,text,jsonb,jsonb,text)','execute')
    or (select count(*) from pg_class where oid in ('public.purchase_orders'::regclass,'public.purchase_order_lines'::regclass) and relrowsecurity) <> 2
 then raise exception 'permission failure'; end if;
 result:=public.save_purchase_order(c,o,0,'save',h,lines,'합성');
 if result->>'status'<>'draft' or result->>'revision'<>'1' then raise exception 'draft'; end if;
 foreach bad in array array['{"quantity":0}'::jsonb,'{"quantity":-1}','{"quantity":0.0001}','{"unitPrice":-1}',
   '{"unitPrice":1.111}','{"unit":" "}','{"supplierProductId":"30000000-0000-4000-8000-000000000002"}',
   '{"supplierProductId":"30000000-0000-4000-8000-000000000003"}'] loop
   begin
     perform public.save_purchase_order(c,o,1,'save',h,lines||jsonb_build_array((lines->0)||bad),'합성');
     raise exception 'bad row accepted';
   exception when raise_exception then if sqlerrm <> 'purchase_order_invalid_line' then raise; end if; end;
 end loop;
 begin
   perform public.save_purchase_order(c,o,1,'save',h,'[]','합성');
   raise exception 'empty lines accepted';
 exception when raise_exception then if sqlerrm<>'purchase_order_header' then raise; end if; end;
 if (select count(*) from public.purchase_order_lines)<>1 then raise exception 'partial'; end if;
 begin
   perform public.save_purchase_order(c,gen_random_uuid(),0,'confirm',h,lines,'합성');
   raise exception 'duplicate source';
 exception when unique_violation then null; end;
 begin
   perform public.save_purchase_order(c,o,1,'save',h||'{"expectedReceiptDate":"2026-12-29"}',lines,'합성');
   raise exception 'bad date';
 exception when check_violation then null; end;
 result:=public.save_purchase_order(c,o,1,'confirm',h,lines||lines,'합성');
 if result->>'status'<>'ordered' or result->>'lineCount'<>'2' or result->>'revision'<>'2'
   or public.save_purchase_order(c,o,1,'confirm',h,lines||lines,'합성')<>result then raise exception 'confirm replay'; end if;
 begin
   perform public.save_purchase_order(c,o,1,'save',h,lines,'합성');
   raise exception 'stale edit';
 exception when raise_exception then if sqlerrm<>'purchase_order_stale' then raise; end if; end;
 begin
   perform public.save_purchase_order(c,o,2,'save',h,lines,'합성');
   raise exception 'locked edit';
 exception when raise_exception then if sqlerrm<>'purchase_order_locked' then raise; end if; end;
 begin
   update public.purchase_order_lines set supplier_product_id='30000000-0000-4000-8000-000000000002';
   raise exception 'supplier mismatch';
 exception when foreign_key_violation then null; end;
 begin
   update public.purchase_order_lines set received_quantity=quantity+1;
   raise exception 'excess receipt';
 exception when check_violation then null; end;
 update public.purchase_order_lines set received_quantity=0.5 where line_no=1;
 begin
   perform public.save_purchase_order(c,o,2,'cancel','{}','[]','합성');
   raise exception 'partial cancellation';
 exception when raise_exception then if sqlerrm<>'purchase_order_cancel_blocked' then raise; end if; end;
 update public.purchase_order_lines set received_quantity=0;
 result:=public.save_purchase_order(c,o,2,'cancel','{}','[]','합성');
 if result->>'status'<>'cancelled' or result<>public.save_purchase_order(c,o,2,'cancel','{}','[]','합성') then raise exception 'cancel'; end if;
 result:=public.save_purchase_order(c,gen_random_uuid(),0,'confirm',h||'{"sourceType":"supplier_order"}',lines,'합성');
 if result->>'status'<>'ordered' then raise exception 'direct'; end if;
end $$;
-- 합성 데이터만 정리한 뒤 down/재실행 확인
delete from public.purchase_orders;
\ir ../../docs/sql-drafts/20261230-erp-35-purchase-orders.down.sql
do $$ begin
 if to_regclass('public.purchase_orders') is not null or to_regclass('public.purchase_order_lines') is not null
    or to_regclass('public.erp35_supplier_product_scope_uq') is not null or (select count(*) from public.supplier_products)<>3
 then raise exception 'rollback failed'; end if;
end $$;
\ir ../../docs/sql-drafts/20261230-erp-35-purchase-orders.sql
\ir ../../docs/sql-drafts/20261230-erp-35-purchase-orders.down.sql
\echo ERP-35 PG17 PASS
