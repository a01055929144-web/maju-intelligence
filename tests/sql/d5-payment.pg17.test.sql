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
  assert stage_store_payments(true,ids,ids)=0;
  create table d4_verified_receipts(store_key text, company_id uuid, referral_id uuid,
    evidence_id uuid, occurred_at timestamptz, collected_amount bigint);
  insert into d4_verified_receipts values
    ('x',b,b,b,'2026-02-01',20), ('x',a,a,greatest(a,b),'2025-01-01',10),
    ('x',a,a,least(a,b),'2025-01-01',11), ('x',b,b,a,'2024-01-01',-1);
  assert stage_store_payments()=0;
  assert stage_store_payments(true,ids)=0;
  assert stage_store_payments(true,array[b],ids)=0;
  assert stage_store_payments(true,ids,array[b])=0;
  assert stage_store_payments(true,ids,ids)=1;
  assert stage_store_payments(true,ids,ids)=0;
  assert exists(select from store_payment_drafts where collected_amount=11 and cost is null
    and status='pending' and not per_item_charge);
end $$;
\ir ../../docs/sql-drafts/20261231-d5.down.sql
do $$ begin
  assert to_regclass('public.store_payment_drafts') is null;
end $$;
