begin;
set local lock_timeout='3s';
set local statement_timeout='30s';
lock table public.ad_store_benefits in access exclusive mode;
do $$ begin
 if exists(select from public.ad_store_benefits where partner_membership_id is not null or condition_text is not null) then raise exception 'preserve partner benefit data first'; end if;
end $$;
drop function public.list_partner_benefits_v1(uuid,text);
drop index public.ad_benefits_partner;
alter table public.ad_store_benefits drop column partner_membership_id,drop column condition_text;
notify pgrst,'reload schema';
insert into public.admin_audit_logs(action,target_type,target_id,metadata)
values('db_migration_reverted','table',null,jsonb_build_object('file','20270102-s15c-benefits.down.sql','actor',session_user,'before',true,'after',false,'reason','S-15c'));
commit;
