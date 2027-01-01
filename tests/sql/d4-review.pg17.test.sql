\set ON_ERROR_STOP on
do $$ begin
  assert current_database()='erp13_review_synthetic' and current_setting('server_version_num')::int/10000=17;
end $$;
create role anon;
create role authenticated;
create role service_role;
create table companies(id uuid primary key);
create table partner_memberships(company_id uuid,status text);
create table partner_referrals(id uuid primary key,target_company_id uuid,store_key text,relationship_ended_at timestamptz);
create table admin_audit_logs(action text,target_type text,target_id uuid,metadata jsonb);
create table ad_store_benefits(id uuid primary key,enabled boolean,unit_fee_krw integer not null);
\ir ../../docs/sql-drafts/20261231-d4-attributed-trades.sql
\ir ../../docs/sql-drafts/20261231-d5.sql
\ir ../../docs/sql-drafts/20270101-d4-review.sql
do $$
declare
  co uuid:=gen_random_uuid(); ref uuid:=gen_random_uuid(); item uuid:=gen_random_uuid(); actor_id uuid:=gen_random_uuid();
  benefit uuid:=gen_random_uuid(); claim uuid:=gen_random_uuid(); n int;
begin
  insert into companies values(co);
  insert into partner_memberships values(co,'active');
  insert into partner_referrals values(ref,co,'fixture',null);
  insert into attributed_trades(id,company_id,referral_id,store_key,evidence_kind,evidence_id,occurred_at,occurred_on,supply_amount,collected_amount,refund_amount)
    values(item,co,ref,'fixture','receipt',gen_random_uuid(),now(),(now() at time zone 'Asia/Seoul')::date,10000,8000,0);
  alter table admin_audit_logs add constraint synthetic_failure check(action<>'partner_settlement_review');
  begin
    update partner_settlement_review set status='approved',actor=actor_id::text,reason='합성' where id=item;
    raise exception 'audit missing';
  exception when check_violation then null; end;
  assert (select status='pending' from attributed_trades where id=item);
  alter table admin_audit_logs drop constraint synthetic_failure;
  update partner_settlement_review set status='approved',actor=actor_id::text,reason='합성' where id=item and status='pending';
  assert found;
  update partner_settlement_review set status='approved',actor=actor_id::text,reason='합성' where id=item and status='pending';
  assert not found;
  insert into ad_store_benefits values(benefit,true,0,'first_trade_promo',null,null);
  insert into partner_promo_claims(id,benefit_id,store_key,company_id,referral_id,evidence_id,occurred_at,collected_amount)
    values(claim,benefit,'fixture',co,ref,gen_random_uuid(),now(),8000);
  update partner_settlement_review set status='approved',actor=actor_id::text,reason='확인',cost_cap_won=5000,cost_bearer='split' where id=claim;
  update partner_settlement_review set status='paid',actor=actor_id::text,reason='표시' where id=claim;
  assert (select count(*)=3 from admin_audit_logs where action='partner_settlement_review' and metadata ?& array['actor','before','after','reason']);
end $$;
\ir ../../docs/sql-drafts/20270101-d4-review.down.sql
do $$ begin assert to_regclass('public.partner_settlement_review') is null; end $$;
