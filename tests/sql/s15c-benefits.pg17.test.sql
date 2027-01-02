\set ON_ERROR_STOP on
do $$ begin assert current_database()='s15c_synthetic' and current_setting('server_version_num')::int/10000=17; end $$;
create role anon;
create role authenticated;
create role service_role;
create table admin_audit_logs(action text,target_type text,target_id uuid,metadata jsonb);
create table partner_memberships(id uuid primary key,company_id uuid,status text,region text,category text,starts_on date,ends_on date);
create table ad_region_groups(id uuid primary key,districts text[],company_ids uuid[],all_dongs boolean);
create table ad_store_benefits(id uuid primary key,region_group_id uuid,title text,starts_at timestamptz,ends_at timestamptz,enabled boolean,approved_at timestamptz);
grant select on ad_store_benefits to anon,authenticated;
grant select on ad_store_benefits,ad_region_groups,partner_memberships to service_role;
insert into ad_store_benefits values(gen_random_uuid(),null,'합성기존',now(),now()+interval '1 day',true,now());
\ir ../../docs/sql-drafts/20270102-s15c-benefits.sql
do $$
declare co uuid:=gen_random_uuid(); m uuid:=gen_random_uuid(); g uuid:=gen_random_uuid(); zone text:='합성도 합성시';
begin
 assert has_table_privilege('anon','ad_store_benefits','select') and has_table_privilege('authenticated','ad_store_benefits','select');
 assert not has_function_privilege('authenticated','list_partner_benefits_v1(uuid,text)','execute');
 assert exists(select from ad_store_benefits where partner_membership_id is null and condition_text is null);
 insert into partner_memberships values(m,co,'active',zone,'oil',current_date-2,null);
 insert into ad_region_groups values(g,array[zone],array[co],true);
 insert into ad_store_benefits select gen_random_uuid(),g,'합성',now()-interval '1 day',case when n=1 then now() else now()+interval '1 day' end,true,now(),m,repeat('가',80) from generate_series(1,2)n;
 assert (select count(*)=1 from list_partner_benefits_v1(co,zone));
 assert not exists(select from list_partner_benefits_v1(co,'합성도 다른시'));
 assert not exists(select from list_partner_benefits_v1(gen_random_uuid(),zone));
 begin update ad_store_benefits set condition_text=repeat('가',81); assert false; exception when check_violation then null; end;
 begin update ad_store_benefits set condition_text=E'가\n나'; assert false; exception when check_violation then null; end;
 update partner_memberships set status='paused';
 assert not exists(select from list_partner_benefits_v1(co,zone));
 delete from partner_memberships;
 assert not exists(select from ad_store_benefits where partner_membership_id is not null);
 update ad_store_benefits set condition_text=null;
end $$;
\ir ../../docs/sql-drafts/20270102-s15c-benefits.down.sql
do $$ begin
 assert (select count(*)=3 from ad_store_benefits);
 assert (select count(*)=2 from admin_audit_logs);
end $$;
