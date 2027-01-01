\set ON_ERROR_STOP on
-- Standalone only: D3 fixture creates its own tables and roles.
-- Stage A's shared database is not an empty D3 fixture.
do $$ begin
  if current_database()<>'d3_partner_synthetic' or current_setting('server_version_num')::int/10000<>17
    or to_regclass('public.companies') is not null then
    raise exception 'empty isolated PostgreSQL 17 fixture required';
  end if;
end $$;
\ir d3-partner-referrals.pg17.test.sql
\ir ../../docs/sql-drafts/20261231-d3-partner-referrals.sql
\ir ../../docs/sql-drafts/20261231-d4-attributed-trades.sql
\ir ../../docs/sql-drafts/20261231-p3-collect.sql
do $$ begin
  assert not has_function_privilege('authenticated','collect_partner_receipts_v1(uuid)','execute');
  assert collect_partner_receipts_v1(gen_random_uuid()) is null;
end $$;
create table public.verified_partner_receipt_allocations(
  allocation_id uuid, company_id uuid, referral_id uuid, store_key text, received_at timestamptz,
  supply_won bigint, collected_supply_won bigint, is_normal boolean, exact_time boolean
);
do $$
declare
  target uuid; source_id uuid; member_id uuid; ref uuid:=gen_random_uuid(); first_at timestamptz;
begin
  select company_id,id into strict target,member_id from partner_memberships where category='oil';
  select id into source_id from companies where id<>target limit 1;
  insert into partner_referrals(id,store_key,store_name,contact_phone,source_company_id,target_company_id,
    membership_id,category,region,consent_policy_version,idempotency_key,status)
    values(ref,repeat('b',64),'합성매장','fixture',source_id,target,member_id,'oil','서울특별시 중구','partner-v1',gen_random_uuid(),'quoted');
  update partner_referrals set status='first_trade' where id=ref returning first_trade_at into first_at;
  assert first_at is not null;
  insert into verified_partner_receipt_allocations
    select gen_random_uuid(),case when n=2 then source_id else target end,ref,
      case when n=3 then repeat('c',64) else repeat('b',64) end,
      case when n=4 then null when n=5 then first_at when n=6 then first_at+interval '2 milliseconds' else first_at+interval '1 millisecond' end,
      10000,7000,n<>7,n<>8 from generate_series(1,8) n;
  update partner_referrals set status='closed',relationship_ended_at=first_at+interval '2 milliseconds',
    contact_phone=null,end_reason='manual' where id=ref;
end $$;
select set_config('request.headers','{"x-p3-actor":"synthetic"}',false);
do $$
declare co uuid; original uuid;
begin
  select target_company_id into strict co from partner_referrals;
  select allocation_id into strict original from verified_partner_receipt_allocations e join partner_referrals r on r.id=e.referral_id
    where e.company_id=co and e.store_key=r.store_key and e.received_at>r.first_trade_at and e.received_at<r.relationship_ended_at
      and e.is_normal and e.exact_time;
  update verified_partner_receipt_allocations set is_normal=false where allocation_id=original;
  assert collect_partner_receipts_v1(co)=0, '타사·타매장·종료 경계·시각 미확정 제외';
  assert not exists(select from attributed_trades);
  update verified_partner_receipt_allocations set is_normal=true where allocation_id=original;
end $$;
create extension if not exists dblink;
do $$
declare company uuid; session_name text; inserted int:=0; n int;
begin
  select target_company_id into strict company from partner_referrals;
  assert collect_partner_receipts_v1(gen_random_uuid())=0;
  foreach session_name in array array['p3a','p3b'] loop
    perform dblink_connect(session_name,format('host=127.0.0.1 port=%s dbname=d3_partner_synthetic user=postgres',current_setting('port')));
    perform dblink_exec(session_name,'set request.headers = ''{"x-p3-actor":"synthetic"}''');
    perform dblink_send_query(session_name,format('select collect_partner_receipts_v1(%L)',company));
  end loop;
  foreach session_name in array array['p3a','p3b'] loop
    select amount into strict n from dblink_get_result(session_name) as result(amount int);
    inserted:=inserted+n;
    perform dblink_disconnect(session_name);
  end loop;
  assert inserted=1;
end $$;
do $$ begin
  assert not exists (
    select 1 from attributed_trades t join partner_referrals r on t.referral_id=r.id
    join verified_partner_receipt_allocations e on t.evidence_id=e.allocation_id
    where e.company_id<>r.target_company_id or e.store_key<>r.store_key
      or e.received_at<=r.first_trade_at or e.received_at>=r.relationship_ended_at
  ), '다른 회사·매장·종료 이후 수금 0건';
  assert (select count(*)=1 and sum(collected_amount)=7000 and bool_and(status='pending') from attributed_trades);
  assert (select count(*)=1 from admin_audit_logs where action='partner_receipts_collected'
    and metadata->>'actor'='synthetic' and metadata->>'before'='0' and metadata->>'after'='1' and metadata ? 'reason');
  assert collect_partner_receipts_v1((select target_company_id from partner_referrals))=0;
end $$;
\ir ../../docs/sql-drafts/20261231-p3-collect.down.sql
do $$ begin
  assert to_regprocedure('public.collect_partner_receipts_v1(uuid)') is null;
  assert (select count(*) from attributed_trades)=1;
end $$;
