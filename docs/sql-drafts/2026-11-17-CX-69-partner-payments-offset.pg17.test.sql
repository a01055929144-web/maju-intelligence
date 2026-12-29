\set ON_ERROR_STOP on
drop schema if exists public cascade; create schema public;
do $$ begin create role anon; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated; exception when duplicate_object then null; end $$;
do $$ begin create role service_role; exception when duplicate_object then null; end $$;
create table public.normalized_customers(id uuid,company_id uuid,business_registration_number text,primary key(company_id,id));
create table public.product_suppliers(id uuid,company_id uuid,business_number text,linked_customer_id uuid,primary key(company_id,id));
create table public.business_documents(id uuid,company_id uuid,status text,document_type text,customer_id uuid,supplier_id uuid,original_document_id uuid,total_amount bigint not null,primary key(company_id,id));
create table public.partner_ledger_entries(id uuid primary key default gen_random_uuid(),company_id uuid,partner_type text,customer_id uuid,supplier_id uuid,entry_date date,entry_type text,amount bigint,supply_amount bigint default 0,tax_amount bigint default 0,source_document_id uuid,payment_method text,idempotency_key text,reverses_entry_id uuid,memo text,created_by_user_id uuid,created_by_name text not null,created_at timestamptz default now(),unique(company_id,idempotency_key),unique(company_id,id));

\ir 2026-11-17-CX-64-document-cancellation-guards.sql

\ir 2026-11-17-CX-69-partner-payments-offset.sql

insert into public.normalized_customers values('00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-0000000000c1','1234567890','001');
insert into public.product_suppliers values('00000000-0000-0000-0000-0000000000b1','00000000-0000-0000-0000-0000000000c1','1234567890','00000000-0000-0000-0000-0000000000a1','001');
insert into public.business_documents values('00000000-0000-0000-0000-0000000000d1','00000000-0000-0000-0000-0000000000c1','confirmed','sale','00000000-0000-0000-0000-0000000000a1',null,null,1000);
insert into public.business_documents values('00000000-0000-0000-0000-0000000000d2','00000000-0000-0000-0000-0000000000c1','confirmed','sale','00000000-0000-0000-0000-0000000000a1',null,null,1000);
insert into public.partner_ledger_entries(company_id,partner_type,customer_id,entry_date,entry_type,amount,idempotency_key,created_by_name) values('00000000-0000-0000-0000-0000000000c1','customer','00000000-0000-0000-0000-0000000000a1',current_date,'sale',5000,'sale-1','PG17');
insert into public.partner_ledger_entries(company_id,partner_type,supplier_id,entry_date,entry_type,amount,idempotency_key,created_by_name) values('00000000-0000-0000-0000-0000000000c1','supplier','00000000-0000-0000-0000-0000000000b1',current_date,'purchase',4000,'purchase-1','PG17');

select public.record_partner_payment_v2('00000000-0000-0000-0000-0000000000c1','customer','00000000-0000-0000-0000-0000000000a1',current_date,1000,'bank','pay-1',null,'PG17','연결 입금','00000000-0000-0000-0000-0000000000d1');
select public.record_partner_payment_v2('00000000-0000-0000-0000-0000000000c1','customer','00000000-0000-0000-0000-0000000000a1',current_date,1000,'bank','pay-1',null,'PG17','연결 입금','00000000-0000-0000-0000-0000000000d1');
do $$ begin assert (select count(*) from public.partner_ledger_entries where idempotency_key='pay-1')=1; assert (select count(*) from public.business_document_payment_allocations)=1; end $$;
do $$ begin begin perform public.record_partner_payment_v2('00000000-0000-0000-0000-0000000000c1','customer','00000000-0000-0000-0000-0000000000a1',current_date,1001,'bank','pay-1',null,'PG17',null,null); raise exception 'expected conflict'; exception when others then assert sqlerrm='payment idempotency conflict',sqlerrm; end; end $$;
do $$ begin begin perform public.record_partner_payment_v2('00000000-0000-0000-0000-0000000000c1','customer','00000000-0000-0000-0000-0000000000a1',current_date,1000,'bank','pay-1',null,'PG17','연결 입금','00000000-0000-0000-0000-0000000000d2'); raise exception 'expected document conflict'; exception when others then assert sqlerrm='payment idempotency conflict',sqlerrm; end; end $$;
do $$ begin begin perform public.record_partner_payment_v2('00000000-0000-0000-0000-0000000000c1','customer','00000000-0000-0000-0000-0000000000a1',current_date,1,'bank','pay-2',null,'PG17',null,'00000000-0000-0000-0000-0000000000d1'); raise exception 'expected balance guard'; exception when others then assert sqlerrm='payment exceeds document balance',sqlerrm; end; end $$;

do $$ begin begin perform public.reverse_partner_payment_v1('00000000-0000-0000-0000-0000000000c1',(select id from public.partner_ledger_entries where idempotency_key='pay-1'),'입금 취소','reverse-1',null,'PG17'); raise exception 'expected linked reversal guard'; exception when others then assert sqlerrm='allocated payment reversal requires separate contract',sqlerrm; end; end $$;
do $$ begin assert (select count(*) from public.business_document_payment_allocations)=1; assert (select count(*) from public.partner_ledger_entries where idempotency_key='reverse-1')=0; end $$;
select public.record_partner_payment_v2('00000000-0000-0000-0000-0000000000c1','customer','00000000-0000-0000-0000-0000000000a1',current_date,100,'cash','pay-unlinked',null,'PG17',null,null);
select public.reverse_partner_payment_v1('00000000-0000-0000-0000-0000000000c1',(select id from public.partner_ledger_entries where idempotency_key='pay-unlinked'),'입금 취소','reverse-unlinked',null,'PG17');

select public.offset_dual_partner_balance_v1('00000000-0000-0000-0000-0000000000c1','00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-0000000000b1',current_date,2000,'겸업 상계','offset-1',null,'PG17');
select public.offset_dual_partner_balance_v1('00000000-0000-0000-0000-0000000000c1','00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-0000000000b1',current_date,2000,'겸업 상계','offset-1',null,'PG17');
do $$ begin assert (select count(*) from public.partner_ledger_entries where idempotency_key like 'offset-1:%')=2; end $$;

do $$ begin begin perform public.offset_dual_partner_balance_v1('00000000-0000-0000-0000-0000000000c1','00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-0000000000b1',current_date,9999,'초과','offset-2',null,'PG17'); raise exception 'expected balance guard'; exception when others then assert sqlerrm='offset exceeds partner balance',sqlerrm; end; end $$;
do $$ begin assert not has_function_privilege('anon','public.record_partner_payment_v2(uuid,text,uuid,date,bigint,text,text,uuid,text,text,uuid)','execute'); assert not has_function_privilege('authenticated','public.offset_dual_partner_balance_v1(uuid,uuid,uuid,date,bigint,text,text,uuid,text)','execute'); end $$;

insert into public.normalized_customers values('00000000-0000-0000-0000-0000000000a2','00000000-0000-0000-0000-0000000000c1','5555555555','002');
insert into public.product_suppliers values('00000000-0000-0000-0000-0000000000b2','00000000-0000-0000-0000-0000000000c1','5555555555','00000000-0000-0000-0000-0000000000a2','002');
insert into public.partner_ledger_entries(company_id,partner_type,customer_id,entry_date,entry_type,amount,idempotency_key,created_by_name) values('00000000-0000-0000-0000-0000000000c1','customer','00000000-0000-0000-0000-0000000000a2',current_date,'sale',100,'sale-race','PG17');
insert into public.partner_ledger_entries(company_id,partner_type,supplier_id,entry_date,entry_type,amount,idempotency_key,created_by_name) values('00000000-0000-0000-0000-0000000000c1','supplier','00000000-0000-0000-0000-0000000000b2',current_date,'purchase',100,'purchase-race','PG17');

do $$ begin
  begin perform public.offset_dual_partner_balance_v1('00000000-0000-0000-0000-0000000000c1','00000000-0000-0000-0000-0000000000a2','00000000-0000-0000-0000-0000000000b2',current_date,2000,'겸업 상계','offset-1',null,'PG17'); raise exception 'expected partner conflict';
  exception when others then assert sqlerrm='offset idempotency conflict',sqlerrm; end;
  begin perform public.offset_dual_partner_balance_v1('00000000-0000-0000-0000-0000000000c1','00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-0000000000b1',current_date,2001,'겸업 상계','offset-1',null,'PG17'); raise exception 'expected amount conflict';
  exception when others then assert sqlerrm='offset idempotency conflict',sqlerrm; end;
  begin perform public.offset_dual_partner_balance_v1('00000000-0000-0000-0000-0000000000c1','00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-0000000000b1',current_date-1,2000,'겸업 상계','offset-1',null,'PG17'); raise exception 'expected date conflict';
  exception when others then assert sqlerrm='offset idempotency conflict',sqlerrm; end;
  begin perform public.offset_dual_partner_balance_v1('00000000-0000-0000-0000-0000000000c1','00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-0000000000b1',current_date,2000,'바뀐 사유','offset-1',null,'PG17'); raise exception 'expected reason conflict';
  exception when others then assert sqlerrm='offset idempotency conflict',sqlerrm; end;
  assert (select count(*) from public.partner_ledger_entries where idempotency_key like 'offset-1:%')=2;
end $$;

create extension if not exists dblink;
select dblink_connect('cx69_a','host=127.0.0.1 port='||current_setting('port')||' dbname='||current_database()||' user='||current_user||' application_name=cx69_a');
select dblink_connect('cx69_b','host=127.0.0.1 port='||current_setting('port')||' dbname='||current_database()||' user='||current_user||' application_name=cx69_b');
select dblink_exec('cx69_a','begin');
select * from dblink('cx69_a',$q$select count(*) from public.offset_dual_partner_balance_v1('00000000-0000-0000-0000-0000000000c1','00000000-0000-0000-0000-0000000000a2','00000000-0000-0000-0000-0000000000b2',current_date,80,'동시 상계','race-a',null,'PG17')$q$) as t(n bigint);
select dblink_send_query('cx69_b',$q$select count(*) from public.offset_dual_partner_balance_v1('00000000-0000-0000-0000-0000000000c1','00000000-0000-0000-0000-0000000000a2','00000000-0000-0000-0000-0000000000b2',current_date,80,'동시 상계','race-b',null,'PG17')$q$);
do $$ begin
  for i in 1..30 loop
    exit when exists(select 1 from pg_stat_activity where application_name='cx69_b' and wait_event_type='Lock');
    perform pg_sleep(0.1);
  end loop;
  assert exists(select 1 from pg_locks l join pg_stat_activity a on a.pid=l.pid
    where a.application_name='cx69_b' and l.relation='public.partner_ledger_entries'::regclass and not l.granted), 'second offset did not wait for ledger writer lock';
end $$;
select dblink_exec('cx69_a','commit');
select * from dblink_get_result('cx69_b',false) as t(n bigint);
do $$ begin assert position('offset exceeds partner balance' in dblink_error_message('cx69_b'))>0; end $$;
select dblink_disconnect('cx69_a');
select dblink_disconnect('cx69_b');
do $$ begin
  assert (select count(*) from public.partner_ledger_entries where idempotency_key like 'race-a:%')=2;
  assert (select count(*) from public.partner_ledger_entries where idempotency_key like 'race-b:%')=0;
  assert (select sum(amount) from public.partner_ledger_entries where customer_id='00000000-0000-0000-0000-0000000000a2')=20;
  assert (select sum(amount) from public.partner_ledger_entries where supplier_id='00000000-0000-0000-0000-0000000000b2')=20;
end $$;

\ir 2026-11-17-CX-69-partner-payments-offset.down.sql
do $$ begin assert to_regprocedure('public.record_partner_payment_v2(uuid,text,uuid,date,bigint,text,text,uuid,text,text,uuid)') is null; end $$;
\ir 2026-11-17-CX-69-partner-payments-offset.sql
do $$ begin assert to_regprocedure('public.reverse_partner_payment_v1(uuid,uuid,text,text,uuid,text)') is not null; end $$;
