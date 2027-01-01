\set ON_ERROR_STOP on
do $$ begin
  if current_database()<>'crm5_synthetic' or current_setting('server_version_num')::int/10000<>17
    or to_regclass('public.companies') is not null then raise exception 'isolated fixture only'; end if;
end $$;
create role anon;
create role authenticated;
create role service_role bypassrls;
create table companies(id uuid primary key);
create table company_members(company_id uuid,user_id uuid,status text);
create table admin_audit_logs(actor_user_id uuid,company_id uuid,action text,target_type text,target_id uuid,metadata jsonb);
create table store_inquiries(id uuid primary key,company_id uuid,store_name text,phone text,consent_at timestamptz,status text);
create table partner_referrals(id uuid primary key,target_company_id uuid,store_name text,contact_phone text,store_key text,consent_at timestamptz,refused_at timestamptz,relationship_ended_at timestamptz,status text);
create table lead_actions(id uuid primary key,company_id uuid,lead_id uuid,voided_at timestamptz);
create table business_permit_leads(id uuid primary key,company_id uuid,business_name text,business_number text,phone text,address text,matched_customer_id uuid,merged_into_lead_id uuid);
create table normalized_customers(id uuid primary key,company_id uuid,customer_name text,business_registration_number text,phone text,owner_mobile text,address text,duplicate_of uuid);
create table store_accounts(id uuid primary key,company_id uuid,customer_id uuid,store_profile_id uuid,status text);
create table store_profile_members(store_profile_id uuid,auth_user_id uuid,role text,status text);
create table app_users(id uuid primary key,phone text);
\ir ../../docs/sql-drafts/20270101-crm-5-subjects.sql
create extension dblink;
do $$
declare
  co uuid:=gen_random_uuid(); foreign_co uuid:=gen_random_uuid(); actor uuid:=gen_random_uuid(); source uuid:=gen_random_uuid();
  lead uuid:=gen_random_uuid(); cust uuid:=gen_random_uuid(); account uuid:=gen_random_uuid(); profile uuid:=gen_random_uuid();
  wrong uuid:=gen_random_uuid(); remote_id uuid:=gen_random_uuid(); consult uuid:=gen_random_uuid(); history uuid:=gen_random_uuid();
  answer jsonb; old_id uuid; fixture text:=repeat('0',10);
begin
  insert into companies values(co),(foreign_co);
  insert into company_members values(co,actor,'active'),(foreign_co,actor,'active');
  insert into store_inquiries values(source,co,'합성상회',fixture,now(),'new');
  insert into partner_referrals values(consult,co,'합성상회',fixture,repeat('a',64),now(),null,null,'accepted');
  insert into normalized_customers values(cust,co,'합성상회',repeat('1',10),fixture,null,'합성도 가군',null),
    (wrong,co,'번호불일치',repeat('2',10),null,null,null,null),(remote_id,foreign_co,'타회사',repeat('1',10),fixture,null,null,null);
  insert into business_permit_leads values(lead,co,'합성상회',repeat('1',10),fixture,'합성도 가군',cust,null);
  insert into lead_actions values(history,co,lead,null);
  insert into store_accounts values(account,co,cust,profile,'active');
  insert into app_users values(actor,fixture);
  insert into store_profile_members values(profile,actor,'owner','active');
  assert not has_table_privilege('authenticated','public.crm_notes','select');
  assert not has_function_privilege('authenticated','public.crm_subject_v1(uuid,uuid,text,uuid,text,text,uuid,uuid,uuid,text,boolean,uuid,text)','execute');
  assert (select count(*)=2 from pg_class where relname in ('crm_notes','crm_subject_links') and relrowsecurity);
  answer:=crm_subject_v1(co,actor,'store-inquiry',source,'read');
  assert jsonb_array_length(answer->'candidates')=3 and answer->>'link' is null;
  assert not (answer::text like '%'||remote_id::text||'%');
  perform crm_subject_v1(co,actor,'store-inquiry',source,'note','합성 메모');
  assert (select created_by=actor from crm_notes);
  assert not exists(select from admin_audit_logs where metadata::text like '%합성 메모%');
  begin perform crm_subject_v1(co,gen_random_uuid(),'store-inquiry',source,'note','위조'); assert false;
  exception when raise_exception then assert sqlerrm='crm_denied'; end;
  begin perform crm_subject_v1(foreign_co,actor,'store-inquiry',source,'read'); assert false;
  exception when raise_exception then assert sqlerrm='crm_denied'; end;
  begin perform crm_subject_v1(co,actor,'store-inquiry',source,'link',null,lead,remote_id,null,'manual',true); assert false;
  exception when raise_exception then assert sqlerrm='crm_denied'; end;
  begin perform crm_subject_v1(co,actor,'store-inquiry',source,'link',null,lead,wrong,null,'manual',true); assert false;
  exception when raise_exception then assert sqlerrm='crm_invalid'; end;
  begin perform crm_subject_v1(co,actor,'store-inquiry',source,'link',null,lead,cust,null,'manual',false); assert false;
  exception when raise_exception then assert sqlerrm='crm_invalid'; end;
  begin perform crm_subject_v1(co,actor,'partner-referral',consult,'read',p_store_key=>repeat('b',64)); assert false;
  exception when raise_exception then assert sqlerrm='crm_denied'; end;
  assert jsonb_array_length(crm_subject_v1(co,actor,'partner-referral',consult,'read',p_store_key=>repeat('a',64))->'candidates')=3;
  update partner_referrals set refused_at=now() where id=consult;
  begin perform crm_subject_v1(co,actor,'partner-referral',consult,'read',p_store_key=>repeat('a',64)); assert false;
  exception when raise_exception then assert sqlerrm='crm_denied'; end;
  alter table admin_audit_logs add constraint synthetic_failure check(action<>'crm_linked');
  begin perform crm_subject_v1(co,actor,'store-inquiry',source,'link',null,lead,cust,account,'suggested_confirmed',true); assert false;
  exception when check_violation then null; end;
  assert not exists(select from crm_subject_links);
  alter table admin_audit_logs drop constraint synthetic_failure;
  answer:=crm_subject_v1(co,actor,'lead-action',history,'link',null,null,cust,null,'manual',true);
  old_id:=(answer->>'linkId')::uuid;
  assert exists(select from crm_subject_links where lead_id=lead and customer_id=cust);
  perform crm_subject_v1(co,actor,'lead-action',history,'unlink',p_link=>old_id);
  assert not exists(select from crm_subject_links);
end $$;
do $$
declare conn text; accepted int:=0; req text;
begin
  select format('select crm_subject_v1(%L,%L,''store-inquiry'',%L,''link'',null,%L,%L,%L,''suggested_confirmed'',true)',
    i.company_id,m.user_id,i.id,b.id,b.matched_customer_id,s.id) into strict req from store_inquiries i join company_members m using(company_id)
    join business_permit_leads b using(company_id) join store_accounts s using(company_id);
  foreach conn in array array['a','b'] loop
    perform dblink_connect(conn,format('host=127.0.0.1 port=%s dbname=crm5_synthetic user=postgres',current_setting('port')));
    assert dblink_send_query(conn,req)=1;
  end loop;
  foreach conn in array array['a','b'] loop
    begin
      perform * from dblink_get_result(conn) as t(result jsonb);
      accepted:=accepted+1;
    exception when others then assert sqlerrm like '%crm_conflict%'; end;
    perform dblink_disconnect(conn);
  end loop;
  assert accepted=1;
end $$;
do $$ begin
  assert (select count(*)=1 from crm_subject_links);
  assert (select count(*)=2 from admin_audit_logs where action='crm_linked');
  assert (select count(*)=1 from admin_audit_logs where action='crm_unlinked');
  assert (select count(*)=1 from admin_audit_logs where action='crm_note_created');
end $$;
-- Empty only the isolated synthetic fixture for down.
truncate crm_subject_links,crm_notes;
\ir ../../docs/sql-drafts/20270101-crm-5-subjects.down.sql
do $$ begin
 assert to_regclass('public.crm_notes') is null and to_regclass('public.crm_subject_links') is null;
end $$;
