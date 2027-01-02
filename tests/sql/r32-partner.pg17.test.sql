create role anon;
create role authenticated;
create role service_role;
create table companies(id uuid primary key,company_kind text);
create table app_users(id uuid primary key,role text,status text);
create table admin_audit_logs(actor_user_id uuid,company_id uuid,action text,target_type text,target_id uuid,metadata jsonb);
create table ad_region_groups(id uuid primary key,districts text[],company_ids uuid[],all_dongs boolean);
create table ad_store_benefits(id uuid primary key,region_group_id uuid,title text,starts_at timestamptz,ends_at timestamptz,enabled boolean,approved_at timestamptz);
-- drafts
do $$
declare
  a uuid:=gen_random_uuid();
  c uuid:=gen_random_uuid();
  x uuid:=gen_random_uuid();
  b uuid:=gen_random_uuid();
  g uuid:=gen_random_uuid();
  m uuid;
begin
  insert into companies values(c,'customer'),(x,'customer');
  insert into app_users values(a,'maju_super_admin','active');
  insert into ad_region_groups values(g,array['서울특별시 중구'],array[c],true);
  insert into ad_store_benefits(id,region_group_id) values(b,g);
  assert manage_partner_benefit_v1(x,c,'서울특별시 중구','general',null,null,null)='forbidden';
  assert manage_partner_benefit_v1(a,c,'서울특별시 중구','general',null,null,null)='ok';
  assert manage_partner_benefit_v1(a,c,'서울특별시 중구','general',null,null,null)='duplicate';
  select id into strict m from partner_memberships;
  assert (select count(*) from partner_membership_audit)=1;
  assert manage_partner_benefit_v1(a,x,null,null,m,b,'합성')='invalid';
  alter table admin_audit_logs add constraint fail check(action<>'partner_benefit_linked');
  begin
    perform manage_partner_benefit_v1(a,c,null,null,m,b,'합성');
    raise exception 'expected audit failure';
  exception when check_violation then null;
  end;
  assert (select partner_membership_id is null from ad_store_benefits);
  alter table admin_audit_logs drop constraint fail;
  assert manage_partner_benefit_v1(a,c,null,null,m,b,'합성')='ok';
  assert manage_partner_benefit_v1(a,c,null,null,m,b,'합성')='duplicate';
  assert (select count(*) from admin_audit_logs where actor_user_id=a and company_id=c and target_id=b)=1;
end $$;
