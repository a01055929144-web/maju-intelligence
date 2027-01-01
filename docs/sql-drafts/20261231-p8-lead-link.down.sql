begin;
set local lock_timeout='3s';
set local statement_timeout='30s';
do $$ begin
  if exists(select from public.lead_customer_links) then raise exception 'preserve linked records before rollback'; end if;
end $$;
drop function public.link_lead_customers_v2(uuid,uuid,uuid[],uuid,text);
drop function public.lead_customer_candidates_v2(uuid,uuid);
drop function public.read_lead_customer_links_v2(uuid,uuid,uuid);
drop table public.lead_customer_links;
notify pgrst,'reload schema';
insert into public.admin_audit_logs(action,target_type,target_id,metadata)
values('db_migration_reverted','table',null,jsonb_build_object('file','20261231-p8-lead-link.down.sql','actor',session_user,'before',true,'after',false,'reason','P-8'));
commit;
