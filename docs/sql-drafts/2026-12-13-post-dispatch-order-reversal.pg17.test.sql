\set ON_ERROR_STOP on
\ir 2026-12-13-post-dispatch-order-reversal.pg17.fixture.sql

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
  assert (select sum(quantity_delta)=0 from public.inventory_movements where source_document_id='40000000-0000-4000-8000-000000000001');
  assert (select count(*)=1 from public.inventory_movements
    where source_document_id='40000000-0000-4000-8000-000000000001'
      and movement_type='sale_out' and quantity_delta=-3);
  assert (select count(*)=1 from public.inventory_movements
    where source_document_id='40000000-0000-4000-8000-000000000001'
      and movement_type='revision' and quantity_delta=3);
  assert (select applied_base_quantity=0 from public.inventory_document_positions
    where source_document_id='40000000-0000-4000-8000-000000000001'
      and product_catalog_id='80000000-0000-4000-8000-000000000001');
  assert (select on_hand_quantity=10 and inventory_value=8000 from public.inventory_balances
    where company_id='00000000-0000-4000-8000-000000000001'
      and product_catalog_id='80000000-0000-4000-8000-000000000001');
  assert (select count(*)=1 from public.business_document_events
    where document_id='40000000-0000-4000-8000-000000000001' and event_type='delete');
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
