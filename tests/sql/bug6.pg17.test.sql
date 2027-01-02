\set ON_ERROR_STOP on
do $$ begin
 if current_database()<>'bug6_synthetic' or current_setting('server_version_num')::int/10000<>17 then raise exception 'isolated PG17 only'; end if;
end $$;
create role anon;
create role authenticated;
create table store_orders(id uuid primary key,company_id uuid,customer_id uuid,status text,sale_document_id uuid);
create table business_documents(id uuid primary key,company_id uuid,customer_id uuid,document_type text,source_type text,source_id uuid,source_key text,status text);
create table admin_audit_logs(company_id uuid,action text,target_type text,target_id uuid,metadata jsonb);
\ir ../../docs/sql-drafts/20270103-bug6-delivery.sql
do $$
declare
 c uuid:=gen_random_uuid(); buyer uuid:=gen_random_uuid(); o uuid:=gen_random_uuid();
 d uuid:=gen_random_uuid(); prior uuid:=gen_random_uuid();
begin
 insert into store_orders values(o,c,buyer,'received',null);
 insert into business_documents values(d,c,buyer,'sale','order',o,'order:'||o,'draft');
 update store_orders set status='delivered';
 assert (select sale_document_id is null from store_orders);
 update store_orders set status='received';
 update business_documents set status='confirmed',company_id=gen_random_uuid();
 update store_orders set status='delivered';
 assert (select sale_document_id is null from store_orders);
 update business_documents set company_id=c;
 update store_orders set status='received';
 alter table admin_audit_logs add constraint fail_log check(action<>'delivery_sale_linked');
 begin update store_orders set status='delivered'; assert false; exception when check_violation then null; end;
 assert (select status='received' and sale_document_id is null from store_orders);
 alter table admin_audit_logs drop constraint fail_log;
 update store_orders set status='delivered';
 assert (select sale_document_id=d from store_orders);
 update store_orders set status='in_delivery',sale_document_id=prior;
 update store_orders set status='delivered';
 assert (select sale_document_id=prior from store_orders);
 insert into business_documents select gen_random_uuid(),c,buyer,'sale','order',o,'order:'||o,'confirmed';
 update store_orders set status='in_delivery',sale_document_id=null;
 update store_orders set status='delivered';
 assert (select sale_document_id is null from store_orders);
 assert (select count(*)=1 from admin_audit_logs where action='delivery_sale_linked');
end $$;
\ir ../../docs/sql-drafts/20270103-bug6-delivery.down.sql
