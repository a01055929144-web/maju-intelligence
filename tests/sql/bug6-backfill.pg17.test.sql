\set ON_ERROR_STOP on
do $$ begin
 if current_database()<>'bug6_synthetic' or current_setting('server_version_num')::int/10000<>17 then raise exception 'isolated PG17 only'; end if;
end $$;
create table store_orders(id uuid primary key,company_id uuid,customer_id uuid,status text,sale_document_id uuid,updated_at timestamptz);
create table business_documents(id uuid primary key,company_id uuid,customer_id uuid,document_type text,source_type text,source_id uuid,source_key text,status text);
create table admin_audit_logs(company_id uuid,action text,target_type text,target_id uuid,metadata jsonb);
\ir ../../docs/sql-drafts/20270103-bug6-backfill.sql
insert into store_orders select gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),'delivered',null,now() from generate_series(1,8);
insert into business_documents select gen_random_uuid(),company_id,customer_id,'sale','order',id,'order:'||id,'confirmed' from store_orders;
insert into bug6_review select company_id,source_id,id,gen_random_uuid(),n<>1,n<>2
from (select *,row_number() over(order by id) n from business_documents) s;
update business_documents set company_id=gen_random_uuid() where id=(select id from business_documents order by id offset 2 limit 1);
update business_documents set status='draft' where id=(select id from business_documents order by id offset 3 limit 1);
\ir ../../docs/sql-drafts/20270103-bug6-backfill.sql
\ir ../../docs/sql-drafts/20270103-bug6-backfill.sql
do $$ begin
 assert (select count(sale_document_id)=4 from store_orders);
 assert (select count(*)=4 from admin_audit_logs);
end $$;
update store_orders set updated_at=clock_timestamp() where id=(select id from store_orders where sale_document_id is not null limit 1);
\ir ../../docs/sql-drafts/20270103-bug6-backfill.down.sql
do $$ begin
 assert (select count(sale_document_id)=1 from store_orders);
 assert (select count(*)=7 from admin_audit_logs);
end $$;
