begin;
set local lock_timeout='3s';
drop function public.manage_partner_benefit_v1(uuid,uuid,text,text,uuid,uuid,text);
insert into public.admin_audit_logs(action,target_type,metadata)
values('db_migration_reverted','function','{"file":"20270102-r32-partner.down.sql"}');
commit;
