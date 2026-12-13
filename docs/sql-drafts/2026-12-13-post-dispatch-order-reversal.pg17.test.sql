\set ON_ERROR_STOP on
do $$ begin
  if current_setting('server_version_num')::int not between 170000 and 179999 then
    raise exception 'PostgreSQL 17 required';
  end if;
end $$;
do $roles$ begin
  if not exists(select 1 from pg_roles where rolname='service_role') then
    create role service_role nologin bypassrls;
  end if;
  if not exists(select 1 from pg_roles where rolname='anon') then
    create role anon nologin;
  end if;
  if not exists(select 1 from pg_roles where rolname='authenticated') then
    create role authenticated nologin;
  end if;
end $roles$;
create extension if not exists pgcrypto;

create table public.company_members(
  id uuid primary key default gen_random_uuid(), company_id uuid not null, user_id uuid,
  status text not null, role text not null, permission_role text
);
create table public.store_orders(
  id uuid primary key, company_id uuid not null, customer_id uuid not null,
  status text not null, revision integer not null, updated_at timestamptz not null default now()
);
create table public.business_documents(
  id uuid primary key, company_id uuid not null, customer_id uuid, document_type text not null,
  source_type text, source_id uuid, source_key text, status text not null,
  original_document_id uuid, tax_invoice_locked_at timestamptz, cancelled_at timestamptz,
  unique(company_id, id)
);
create table public.partner_ledger_entries(
  id uuid primary key default gen_random_uuid(), company_id uuid not null, source_document_id uuid,
  entry_type text not null, amount bigint not null, reverses_entry_id uuid, idempotency_key text,
  unique(company_id, idempotency_key)
);
create table public.inventory_movements(
  id uuid primary key default gen_random_uuid(), company_id uuid not null, source_document_id uuid,
  quantity numeric not null, movement_type text not null
);
create table public.business_document_payment_allocations(
  id uuid primary key default gen_random_uuid(), company_id uuid not null, document_id uuid not null
);
create table public.tax_invoice_documents(
  company_id uuid not null, tax_invoice_id uuid not null, document_id uuid not null
);
create table public.admin_audit_logs(
  id uuid primary key default gen_random_uuid(), actor_user_id uuid, company_id uuid not null,
  action text not null, target_type text, target_id uuid, metadata jsonb not null default '{}',
  created_at timestamptz not null default now()
);

create function public.cancel_business_document(
  p_company_id uuid, p_document_id uuid, p_actor_user_id uuid, p_actor_name text, p_reason text
) returns public.business_documents language plpgsql security invoker set search_path = '' as $$
declare v_document public.business_documents%rowtype;
begin
  select * into v_document from public.business_documents
  where company_id=p_company_id and id=p_document_id for update;
  if not found or v_document.status<>'confirmed' then raise exception 'document_not_confirmed'; end if;
  update public.business_documents set status='cancelled',cancelled_at=clock_timestamp()
  where company_id=p_company_id and id=p_document_id returning * into v_document;
  insert into public.partner_ledger_entries(company_id,source_document_id,entry_type,amount,reverses_entry_id,idempotency_key)
  select p_company_id,p_document_id,'reversal',-amount,id,'document:'||p_document_id||':cancel'
  from public.partner_ledger_entries
  where company_id=p_company_id and source_document_id=p_document_id and entry_type='sale';
  insert into public.inventory_movements(company_id,source_document_id,quantity,movement_type)
  select p_company_id,p_document_id,-quantity,'reversal'
  from public.inventory_movements
  where company_id=p_company_id and source_document_id=p_document_id and movement_type='sale';
  return v_document;
end $$;

\ir 2026-12-13-post-dispatch-order-reversal.sql

insert into public.company_members(company_id,user_id,status,role) values
  ('00000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','active','owner'),
  ('00000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002','inactive','manager'),
  ('00000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000003','active','owner');
insert into public.store_orders values
  ('20000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','in_delivery',3,now()),
  ('20000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','delivered',4,now()),
  ('20000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','in_delivery',2,now()),
  ('20000000-0000-4000-8000-000000000004','00000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','in_delivery',2,now()),
  ('20000000-0000-4000-8000-000000000005','00000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','in_delivery',2,now()),
  ('20000000-0000-4000-8000-000000000006','00000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','in_delivery',2,now());
insert into public.business_documents(id,company_id,customer_id,document_type,source_type,source_id,source_key,status) values
  ('40000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','sale','order','20000000-0000-4000-8000-000000000001','order:20000000-0000-4000-8000-000000000001','confirmed'),
  ('40000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','sale','order','20000000-0000-4000-8000-000000000002','order:20000000-0000-4000-8000-000000000002','confirmed'),
  ('40000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','sale','order','20000000-0000-4000-8000-000000000003','order:20000000-0000-4000-8000-000000000003','confirmed'),
  ('40000000-0000-4000-8000-000000000004','00000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','sale','order','20000000-0000-4000-8000-000000000004','order:20000000-0000-4000-8000-000000000004','confirmed'),
  ('40000000-0000-4000-8000-000000000005','00000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','sale','order','20000000-0000-4000-8000-000000000005','order:20000000-0000-4000-8000-000000000005','confirmed'),
  ('40000000-0000-4000-8000-000000000006','00000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','sale','order','20000000-0000-4000-8000-000000000006','order:20000000-0000-4000-8000-000000000006','confirmed'),
  ('40000000-0000-4000-8000-000000000007','00000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','sale_return',null,null,null,'confirmed');
update public.business_documents set original_document_id='40000000-0000-4000-8000-000000000003'
where id='40000000-0000-4000-8000-000000000007';
update public.business_documents set tax_invoice_locked_at=now()
where id='40000000-0000-4000-8000-000000000005';
insert into public.business_document_payment_allocations(company_id,document_id) values
  ('00000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000004');
insert into public.tax_invoice_documents values
  ('00000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000005');
insert into public.partner_ledger_entries(company_id,source_document_id,entry_type,amount,idempotency_key) values
  ('00000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000001','sale',11000,'document:40000000-0000-4000-8000-000000000001:confirm');
insert into public.inventory_movements(company_id,source_document_id,quantity,movement_type) values
  ('00000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000001',-3,'sale');

select public.reverse_dispatched_store_order_v1(
  '00000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001',3,'출고 취소',
  '60000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','대표');
select public.reverse_dispatched_store_order_v1(
  '00000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001',3,'출고 취소',
  '60000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','대표');
do $$ begin
  assert (public.reverse_dispatched_store_order_v1(
    '00000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001',3,'출고 취소',
    '60000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','대표')->>'replayed')::boolean;
end $$;
do $$ begin
  assert (select status='cancelled' and revision=4 from public.store_orders where id='20000000-0000-4000-8000-000000000001');
  assert (select status='cancelled' from public.business_documents where id='40000000-0000-4000-8000-000000000001');
  assert (select sum(amount)=0 from public.partner_ledger_entries where source_document_id='40000000-0000-4000-8000-000000000001');
  assert (select sum(quantity)=0 from public.inventory_movements where source_document_id='40000000-0000-4000-8000-000000000001');
  assert (select count(*)=1 from public.admin_audit_logs where action='dispatched_store_order_reversed');
end $$;

do $$ begin
  begin
    perform public.reverse_dispatched_store_order_v1(
      '00000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001',3,'다른 사유',
      '60000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','대표');
    raise exception 'expected_idempotency_conflict';
  exception when others then assert sqlerrm='post_dispatch_order_reversal_idempotency_conflict',sqlerrm; end;
  begin
    perform public.reverse_dispatched_store_order_v1(
      '00000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000006',99,'revision',
      '60000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000001','대표');
    raise exception 'expected_revision_conflict';
  exception when others then assert sqlerrm='post_dispatch_order_reversal_state_conflict',sqlerrm; end;
  begin
    perform public.reverse_dispatched_store_order_v1(
      '00000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000006',2,' ',
      '60000000-0000-4000-8000-000000000003','10000000-0000-4000-8000-000000000001','대표');
    raise exception 'expected_invalid_reason';
  exception when others then assert sqlerrm='post_dispatch_order_reversal_invalid_request',sqlerrm; end;
  begin
    perform public.reverse_dispatched_store_order_v1(
      '00000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000006',2,'다른 회사 actor',
      '60000000-0000-4000-8000-000000000004','10000000-0000-4000-8000-000000000003','타사 대표');
    raise exception 'expected_company_actor_rejection';
  exception when others then assert sqlerrm='post_dispatch_order_reversal_actor_forbidden',sqlerrm; end;
end $$;

do $$
declare c record;
begin
  for c in select * from (values
    ('post_dispatch_order_reversal_state_conflict','20000000-0000-4000-8000-000000000002'::uuid,4,'10000000-0000-4000-8000-000000000001'::uuid,'70000000-0000-4000-8000-000000000001'::uuid),
    ('post_dispatch_order_reversal_return_linked','20000000-0000-4000-8000-000000000003'::uuid,2,'10000000-0000-4000-8000-000000000001'::uuid,'70000000-0000-4000-8000-000000000002'::uuid),
    ('post_dispatch_order_reversal_payment_linked','20000000-0000-4000-8000-000000000004'::uuid,2,'10000000-0000-4000-8000-000000000001'::uuid,'70000000-0000-4000-8000-000000000003'::uuid),
    ('post_dispatch_order_reversal_tax_invoice_linked','20000000-0000-4000-8000-000000000005'::uuid,2,'10000000-0000-4000-8000-000000000001'::uuid,'70000000-0000-4000-8000-000000000004'::uuid),
    ('post_dispatch_order_reversal_actor_forbidden','20000000-0000-4000-8000-000000000006'::uuid,2,'10000000-0000-4000-8000-000000000002'::uuid,'70000000-0000-4000-8000-000000000005'::uuid)
  ) x(message,order_id,revision,actor_id,request_id)
  loop
    begin
      perform public.reverse_dispatched_store_order_v1(
        '00000000-0000-4000-8000-000000000001',c.order_id,c.revision,'거절 확인',c.request_id,c.actor_id,'검증');
      raise exception 'expected_%',c.message;
    exception when others then
      assert sqlerrm=c.message, format('expected %s got %s',c.message,sqlerrm);
    end;
  end loop;
end $$;

create function public.fail_late_order_reversal() returns trigger language plpgsql as $$
begin if old.id='20000000-0000-4000-8000-000000000006' then raise exception 'late_order_failure'; end if; return new; end $$;
create trigger fail_late_order_reversal before update on public.store_orders
for each row execute function public.fail_late_order_reversal();
do $$ begin
  begin
    perform public.reverse_dispatched_store_order_v1(
      '00000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000006',2,'롤백 확인',
      '70000000-0000-4000-8000-000000000006','10000000-0000-4000-8000-000000000001','대표');
    raise exception 'expected_late_order_failure';
  exception when others then assert sqlerrm='late_order_failure',sqlerrm; end;
  assert (select status='confirmed' from public.business_documents where id='40000000-0000-4000-8000-000000000006');
  assert (select status='in_delivery' from public.store_orders where id='20000000-0000-4000-8000-000000000006');
  assert not exists(select 1 from public.admin_audit_logs where metadata->>'requestKey'='70000000-0000-4000-8000-000000000006');
end $$;
drop trigger fail_late_order_reversal on public.store_orders;
drop function public.fail_late_order_reversal();

set role authenticated;
do $$ begin
  assert not has_function_privilege(current_user,'public.reverse_dispatched_store_order_v1(uuid,uuid,integer,text,uuid,uuid,text)','execute');
end $$;
reset role;
set role anon;
do $$ begin
  assert not has_function_privilege(current_user,'public.reverse_dispatched_store_order_v1(uuid,uuid,integer,text,uuid,uuid,text)','execute');
end $$;
reset role;

\set ON_ERROR_STOP off
\ir 2026-12-13-post-dispatch-order-reversal.down.sql
\set ON_ERROR_STOP on
do $$ begin assert to_regprocedure('public.reverse_dispatched_store_order_v1(uuid,uuid,integer,text,uuid,uuid,text)') is not null; end $$;
delete from public.admin_audit_logs where action='dispatched_store_order_reversed';
\ir 2026-12-13-post-dispatch-order-reversal.down.sql
do $$ begin assert to_regprocedure('public.reverse_dispatched_store_order_v1(uuid,uuid,integer,text,uuid,uuid,text)') is null; end $$;
select 'post_dispatch_order_reversal_pg17_pass' as result;
