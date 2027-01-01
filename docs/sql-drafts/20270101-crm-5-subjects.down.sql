begin;
set local lock_timeout='3s';
set local statement_timeout='30s';
lock table public.crm_notes,public.crm_subject_links in access exclusive mode;
do $$ begin
 if exists(select from public.crm_notes) or exists(select from public.crm_subject_links) then raise exception 'CRM data must be preserved'; end if;
end $$;
drop function public.crm_subject_v1(uuid,uuid,text,uuid,text,text,uuid,uuid,uuid,text,boolean,uuid,text);
drop table public.crm_notes,public.crm_subject_links;
insert into public.admin_audit_logs(action,target_type,target_id,metadata)
values('db_migration_reverted','table',null,jsonb_build_object('file','20270101-crm-5-subjects.down.sql','actor',session_user,'reason','CRM-5 rollback'));
notify pgrst,'reload schema';
commit;
