begin;
set local lock_timeout='3s';
set local statement_timeout='30s';
drop trigger bug6_delivery_sale on public.store_orders;
drop function public.link_delivery_sale_bug6();
insert into public.admin_audit_logs(action,target_type,target_id,metadata)
values('db_migration_reverted','trigger',null,jsonb_build_object('actor',session_user,'reason','BUG-6','file','20270103-bug6-delivery.down.sql'));
commit;
