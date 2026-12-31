create role service_role bypassrls;
create table ad_store_benefits(id uuid primary key, enabled boolean, unit_fee_krw integer not null);
create table companies(id uuid primary key);
create table partner_referrals(id uuid primary key);
create table admin_audit_logs(id uuid primary key default gen_random_uuid(), action text not null, target_type text, target_id uuid, metadata jsonb not null default '{}', created_at timestamptz not null default now());
create role anon;
create role authenticated;
\ir ../../docs/sql-drafts/20261231-d5.sql
do $$
declare
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  ids uuid[] := array[a,b];
begin
  assert current_setting('server_version_num')::int / 10000 = 17;
  insert into companies values (a),(b);
  insert into partner_referrals values (a),(b);
  assert (select count(*) from admin_audit_logs where metadata->>'file'='20261231-d5.sql')=1;
  assert stage_store_payments(a,true,ids,ids)=0;
  create table attributed_trades(store_key text, company_id uuid, referral_id uuid,
    evidence_id uuid, occurred_at timestamptz, collected_amount bigint);
  alter table attributed_trades add column status text default 'approved', add column evidence_kind text default 'receipt';
  insert into ad_store_benefits values(a,true,0,'first_trade_promo',null,null);
  insert into attributed_trades values
    ('x',b,b,b,'2026-02-01',20), ('x',a,a,greatest(a,b),'2025-01-01',10),
    ('x',a,a,least(a,b),'2025-01-01',11), ('x',b,b,a,'2024-01-01',-1);
  assert stage_store_payments()=0;
  assert stage_store_payments(a,true,ids)=0;
  assert stage_store_payments(a,true,array[b],ids)=0;
  assert stage_store_payments(a,true,ids,array[b])=0;
  assert stage_store_payments(a,true,ids,ids)=1;
  assert stage_store_payments(a,true,ids,ids)=0;
  assert exists(select from partner_promo_claims where collected_amount=11 and cost_cap_won is null and cost_bearer is null
    and status='pending'  );
  begin
    update partner_promo_claims set status='approved';
    raise exception 'missing costs';
  exception when check_violation then null;
  end;
  update partner_promo_claims set status='approved',cost_cap_won=100,cost_bearer='split';
  update partner_promo_claims set status='paid';
  assert stage_store_payments(a,true,ids,ids)=0;
end $$;
\ir ../../docs/sql-drafts/20261231-d5.down.sql
do $$ begin
  assert to_regclass('public.partner_promo_claims') is null;
end $$;
