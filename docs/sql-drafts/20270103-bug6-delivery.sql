begin;
set local lock_timeout='3s';
set local statement_timeout='30s';
create function public.link_delivery_sale_bug6() returns trigger
language plpgsql security invoker set search_path=pg_catalog as $$
begin
  new.sale_document_id := (
    select (array_agg(d.id))[1] from public.business_documents d
    where d.company_id=new.company_id and d.customer_id=new.customer_id
      and d.document_type='sale' and d.source_type='order'
      and d.source_id=new.id and d.source_key='order:' || new.id
      and d.status='confirmed'
    having count(*)=1
  );
  if new.sale_document_id is not null then
    insert into public.admin_audit_logs(company_id,action,target_type,target_id,metadata)
    values(new.company_id,'delivery_sale_linked','store_order',new.id,
      jsonb_build_object('actor',session_user,'before',old.sale_document_id,'after',new.sale_document_id,'reason','delivery_completed'));
  end if;
  return new;
end $$;
revoke all on function public.link_delivery_sale_bug6() from public,anon,authenticated;
create trigger bug6_delivery_sale before update of status on public.store_orders
for each row when (old.status in ('received','in_delivery') and new.status='delivered' and new.sale_document_id is null)
execute function public.link_delivery_sale_bug6();
insert into public.admin_audit_logs(action,target_type,target_id,metadata)
values('db_migration_applied','trigger',null,jsonb_build_object('actor',session_user,'reason','BUG-6','file','20270103-bug6-delivery.sql'));
commit;
