\set ON_ERROR_STOP on
-- Empty synthetic PostgreSQL 17 only.
do $$ begin
  assert current_setting('server_version_num')::int / 10000 = 17;
  assert current_database()='d3_partner_synthetic';
end $$;
create role anon;
create role authenticated;
create role service_role bypassrls;
create table public.companies(id uuid primary key);
create table public.company_members(company_id uuid,user_id uuid,status text);
create table public.admin_audit_logs(id uuid primary key default gen_random_uuid(), action text not null, target_type text, target_id uuid, metadata jsonb not null default '{}', created_at timestamptz not null default now());
-- D1 #2784 minimal contract; also checked against the full D1 draft locally.
create table public.partner_memberships (
  id uuid primary key, company_id uuid, category text, region text, status text,
  starts_on date, ends_on date, created_by text, actor text
);
\ir ../../docs/sql-drafts/20261231-d3-partner-referrals.sql
do $$ begin assert (select count(*) from public.admin_audit_logs where action='db_migration_applied' and metadata->>'file'='20261231-d3-partner-referrals.sql')=1; end $$;
do $$
declare
  src uuid:=gen_random_uuid(); dst uuid:=gen_random_uuid(); other uuid:=gen_random_uuid();
  staff uuid:=gen_random_uuid(); chosen uuid:=gen_random_uuid(); ad uuid:=gen_random_uuid();
  shop text:=repeat('a',64); token uuid:=gen_random_uuid(); ref uuid; stamp timestamptz;
  today date:=(now() at time zone 'Asia/Seoul')::date;
begin
  insert into companies values (src),(dst),(other);
  insert into company_members values (dst,staff,'active');
  insert into partner_memberships(id,company_id,category,region,status,starts_on,created_by,actor) values
    (gen_random_uuid(),src,'general','서울특별시 중구','active',today,'fixture','fixture'),
    (chosen,dst,'oil','서울특별시 중구','active',today,'fixture','fixture'),
    (ad,dst,'ads','*','active',today,'fixture','fixture');
  assert (select relrowsecurity from pg_class where oid='partner_referrals'::regclass);
  assert not has_table_privilege('authenticated','partner_referrals','select');
  assert not has_table_privilege('anon','partner_referrals','insert');
  assert not has_table_privilege('service_role','partner_referrals','update');
  assert not has_function_privilege('anon','request_partner_referral(uuid,uuid,uuid,text,text,text,text,boolean,text,uuid)','execute');
  assert not has_function_privilege('authenticated','update_partner_referral(uuid,uuid,uuid,timestamptz,text,timestamptz,text)','execute');
  assert has_function_privilege('service_role','request_partner_referral(uuid,uuid,uuid,text,text,text,text,boolean,text,uuid)','execute');
  assert request_partner_referral(src,dst,chosen,'서울특별시 중구',shop,'합성','fixture',false,'partner-v1',token) is null;
  assert request_partner_referral(src,dst,chosen,'부산광역시 중구',shop,'합성','fixture',true,'partner-v1',token) is null;
  assert request_partner_referral(src,other,chosen,'서울특별시 중구',shop,'합성','fixture',true,'partner-v1',token) is null;
  assert request_partner_referral(src,dst,chosen,'서울특별시 중구',shop,'합성','fixture',true,'old',token) is null;
  update partner_memberships set status='paused' where id=chosen;
  assert request_partner_referral(src,dst,chosen,'서울특별시 중구',shop,'합성','fixture',true,'partner-v1',token) is null;
  update partner_memberships set status='active' where id=chosen;
  assert not exists(select from partner_referrals);
  assert request_partner_referral(src,dst,chosen,'중구',shop,'합성','fixture',true,'partner-v1',gen_random_uuid()) is null;
  assert request_partner_referral(src,dst,chosen,'부산광역시 중구',shop,'합성','fixture',true,'partner-v1',gen_random_uuid()) is null;
  ref:=request_partner_referral(src,dst,chosen,'서울특별시 중구',shop,'합성','fixture',true,'partner-v1',token);
  assert ref is not null;
  assert request_partner_referral(src,dst,chosen,'서울특별시 중구',shop,'합성','fixture',true,'partner-v1',token) is null;
  assert request_partner_referral(src,dst,ad,'서울특별시 중구',shop,'합성','fixture',true,'partner-v1',gen_random_uuid()) is null;
  assert (select count(*)=1 from partner_referrals);
  select updated_at into stamp from partner_referrals where id=ref;
  assert not update_partner_referral(other,ref,staff,stamp,'accepted',null,null);
  assert not update_partner_referral(dst,ref,gen_random_uuid(),stamp,'accepted',null,null);
  assert not update_partner_referral(dst,ref,staff,stamp,'first_trade',null,null);
  assert update_partner_referral(dst,ref,staff,stamp,'accepted',null,null);
  assert not update_partner_referral(dst,ref,staff,stamp,'contacted',null,null);
  assert (select assignee=staff from partner_referrals where id=ref);
  assert update_partner_referral(dst,ref,staff,(select updated_at from partner_referrals where id=ref),'schedule',now()+interval '2 days',null);
  assert update_partner_referral(dst,ref,staff,(select updated_at from partner_referrals where id=ref),'contacted',null,null);
  assert update_partner_referral(dst,ref,staff,(select updated_at from partner_referrals where id=ref),'quoted',null,null);
  assert update_partner_referral(dst,ref,staff,(select updated_at from partner_referrals where id=ref),'first_trade',null,null);
  assert update_partner_referral(dst,ref,staff,(select updated_at from partner_referrals where id=ref),'closed',null,'contract_ended');
  assert request_partner_referral(src,dst,chosen,'서울특별시 중구',shop,'합성','fixture',true,'partner-v1',token) is null;
  ref:=request_partner_referral(src,dst,ad,'서울특별시 중구',shop,'합성','fixture',true,'partner-v1',gen_random_uuid());
  assert ref is not null;
  assert update_partner_referral(dst,ref,staff,(select updated_at from partner_referrals where id=ref),'refuse',null,null);
  assert request_partner_referral(src,dst,chosen,'서울특별시 중구',shop,'합성','fixture',true,'partner-v1',gen_random_uuid()) is null;
  assert (select count(*)=2 and count(contact_phone)=0 and count(refused_at)=1 from partner_referrals);
end $$;
-- Test-only cleanup in an isolated database for the empty-table down.
truncate partner_referrals;
\ir ../../docs/sql-drafts/20261231-d3-partner-referrals.down.sql
do $$ begin
  assert to_regclass('public.partner_referrals') is null;
  assert (select count(*)=3 from partner_memberships);
end $$;
