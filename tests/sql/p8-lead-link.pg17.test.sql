\set ON_ERROR_STOP on
do $$ begin
  assert current_database()='p8_lead_link_test' and current_setting('server_version_num')::int / 10000=17;
end $$;
\ir ../../docs/sql-drafts/20261227-cx-l2-lead-link-reviews.pg17.test.sql
\ir ../../docs/sql-drafts/20261231-p8-lead-link.sql

create extension if not exists dblink;
do $$
declare
 co uuid:=gen_random_uuid(); other uuid:=gen_random_uuid(); lead uuid:=gen_random_uuid();
 previous uuid:=gen_random_uuid(); a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid();
 foreign_id uuid:=gen_random_uuid(); wrong uuid:=gen_random_uuid(); bad uuid[];
begin
 assert not has_function_privilege('authenticated','public.link_lead_customers_v2(uuid,uuid,uuid[],uuid,text)','execute');
 insert into normalized_customers(id,company_id,customer_name,business_registration_number)
   select x,case when x=foreign_id then other else co end,'합성 후보',case when x=wrong then '9876543210' else '123-45-67890' end
   from unnest(array[previous,a,b,foreign_id,wrong]) x;
 insert into business_permit_leads(id,company_id,business_name,business_number,status,matched_customer_id)
   values(lead,co,'합성리드','1234567890','기존 거래처',previous);
 assert (select count(*)=3 and count(*) filter(where linked)=1 from lead_customer_candidates_v2(co,lead));
 assert not exists(select from lead_customer_candidates_v2(other,lead));
 foreach bad slice 1 in array array[[a,a],[a,foreign_id],[a,wrong]] loop
   begin
     perform link_lead_customers_v2(co,lead,bad,null,'합성');
     raise exception 'invalid selection accepted';
   exception when others then assert sqlerrm='lead_link_review_conflict'; end;
 end loop;
 assert not exists(select from lead_customer_links);
end $$;
do $$
declare
 co uuid; lead uuid; selected uuid[]; session_name text; result integer; added integer:=0;
begin
 select company_id,id into strict co,lead from business_permit_leads where business_name='합성리드';
 select array_agg(customer_id) into selected from lead_customer_candidates_v2(co,lead) where not linked;
 assert cardinality(selected)=2;
 foreach session_name in array array['p8a','p8b'] loop
   perform dblink_connect(session_name,'dbname=p8_lead_link_test user=postgres');
   assert dblink_send_query(session_name,format('select link_lead_customers_v2(%L,%L,%L::uuid[],null,''합성'')',co,lead,selected))=1;
 end loop;
 foreach session_name in array array['p8a','p8b'] loop
   select n into strict result from dblink_get_result(session_name) as t(n int);
   assert result in (0,2);
   added:=added+result;
   perform dblink_disconnect(session_name);
 end loop;
 assert added=2;
end $$;
do $$
declare co uuid; lead uuid; previous uuid; item uuid;
begin
 select company_id,id,matched_customer_id into strict co,lead,previous from business_permit_leads where business_name='합성리드';
 assert previous is not null;
 assert (select count(*)=3 from read_lead_customer_links_v2(co,lead,null));
 assert (select count(*)=2 from lead_customer_links where company_id=co);
 for item in select customer_id from read_lead_customer_links_v2(co,lead,null) loop
   assert (select count(*)=1 and bool_and(lead_id=lead) from read_lead_customer_links_v2(co,null,item));
   assert link_lead_customers_v2(co,lead,array[item],null,'합성')=0;
 end loop;
 assert not exists(select from read_lead_customer_links_v2(gen_random_uuid(),lead,null));
 assert (select count(*)=1 from admin_audit_logs where action='lead_customers_linked' and company_id=co);
end $$;
-- Only synthetic links in the isolated PG17 fixture.
delete from lead_customer_links;
\ir ../../docs/sql-drafts/20261231-p8-lead-link.down.sql
do $$ begin
 assert to_regclass('public.lead_customer_links') is null;
 assert to_regprocedure('public.resolve_lead_link_review_v1(uuid,uuid,uuid,uuid,text)') is not null;
 assert exists(select from business_permit_leads where business_name='합성리드' and matched_customer_id is not null);
end $$;
