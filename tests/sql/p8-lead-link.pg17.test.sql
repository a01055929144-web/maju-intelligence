\set ON_ERROR_STOP on
do $$ begin
  assert current_database()='p8_lead_link_test' and current_setting('server_version_num')::int / 10000=17;
end $$;
\ir ../../docs/sql-drafts/20261227-cx-l2-lead-link-reviews.pg17.test.sql
\ir ../../docs/sql-drafts/20261231-p8-lead-link.sql
do $$
declare
  company uuid:=gen_random_uuid(); customer uuid:=gen_random_uuid();
  a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); c uuid:=gen_random_uuid(); other uuid:=gen_random_uuid();
  selection uuid[];
begin
  insert into normalized_customers(id,company_id,customer_name,business_registration_number)
    values(customer,company,'합성상회','123-45-67890');
  insert into business_permit_leads(id,company_id,business_name,business_number,status)
    select x,company,'합성'||x::text,case when x=other then '9876543210' else '1234567890' end,'신규' from unnest(array[a,b,c,other]) x;
  insert into lead_actions(company_id,lead_id,action_type,memo,created_at)
    select company,x,'customer_link_review','거래처: 합성상회 · 후보: 합성',now() from unnest(array[a,b,c,other]) x;
  assert (select cardinality("eligibleLeadIds")=3 from list_lead_link_reviews_v2(company) where "customerId"=customer);
  foreach selection slice 1 in array array[[a,a],[a,other]] loop
    begin
      perform * from resolve_lead_link_review_batch_v1(company,customer,selection,array[a,b,c,other],null,'합성');
      raise exception 'accepted invalid';
    exception when others then assert sqlerrm='lead_link_review_conflict'; end;
  end loop;
  begin
    perform * from resolve_lead_link_review_batch_v1(gen_random_uuid(),customer,array[a,b],array[a,b,c,other],null,'합성');
    raise exception 'wrong company';
  exception when others then assert sqlerrm='lead_link_review_not_found'; end;
  update business_permit_leads set business_number='9876543210' where id=b;
  begin
    perform * from resolve_lead_link_review_batch_v1(company,customer,array[a,b],array[a,b,c,other],null,'합성');
    raise exception 'mixed numbers';
  exception when others then assert sqlerrm='lead_link_review_conflict'; end;
  update business_permit_leads set business_number='1234567890' where id=b;
  assert (select count(*) from lead_actions where company_id=company and voided_at is null)=4;
end $$;
create extension if not exists dblink;
do $$
declare
  company uuid; customer uuid; ids uuid[]; request text; accepted int:=0; session_name text;
begin
  select company_id,id into strict company,customer from normalized_customers where customer_name='합성상회';
  select array_agg(id order by id) into ids from business_permit_leads where company_id=company ;
  request:=format('select count(*) from resolve_lead_link_review_batch_v1(%L,%L,%L::uuid[],%L::uuid[],null,''합성'')',
    company,customer,array(select id from business_permit_leads where company_id=company and business_number='1234567890' order by id limit 2),ids);
  foreach session_name in array array['p8a','p8b'] loop
    perform dblink_connect(session_name,'dbname=p8_lead_link_test user=postgres');
    assert dblink_send_query(session_name,request)=1;
  end loop;
  foreach session_name in array array['p8a','p8b'] loop
    begin
      assert (select n from dblink_get_result(session_name) as t(n bigint))=2;
      accepted:=accepted+1;
    exception when others then assert sqlerrm like '%lead_link_review_not_found%'; end;
    perform dblink_disconnect(session_name);
  end loop;
  assert accepted=1, format('accepted %s, ids %s, groups %s',accepted,ids,(select jsonb_agg(r) from list_lead_link_reviews_v1(company) r));
end $$;
-- Observe the committed concurrent requests from a fresh statement snapshot.
do $$
declare company uuid; customer uuid;
begin
  select company_id,id into strict company,customer from normalized_customers where customer_name='합성상회';
  assert (select count(*) from business_permit_leads where company_id=company and matched_customer_id=customer)=2;
  assert (select count(*) from lead_actions where company_id=company and voided_at is null and action_type='customer_link_review')=1;
  assert (select count(*) from lead_actions where company_id=company and void_reason='연결 안 함')=1;
  assert (select count(*) from lead_actions where company_id=company and action_type='customer_link')=2;
end $$;
\ir ../../docs/sql-drafts/20261231-p8-lead-link.down.sql
do $$ begin
  assert to_regprocedure('public.list_lead_link_reviews_v2(uuid)') is null;
  assert to_regprocedure('public.resolve_lead_link_review_batch_v1(uuid,uuid,uuid[],uuid[],uuid,text)') is null;
end $$;
