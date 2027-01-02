\set ON_ERROR_STOP on
do $$ begin
 if current_database()<>'bug6_synthetic' or current_setting('server_version_num')::int/10000<>17 then raise exception 'isolated PG17 only'; end if;
end $$;
create table admin_audit_logs(action text,target_type text,target_id uuid,metadata jsonb);
create table partner_memberships(company_id uuid);
create table partner_promo_claims(benefit_id uuid, company_id uuid, referral_id uuid);
create table attributed_trades(referral_id uuid);
create table crm_subject_links(lead_id uuid, customer_id uuid, store_account_id uuid);
create table lead_customer_links(lead_id uuid, customer_id uuid);
create table ad_store_benefits(region_group_id uuid);
create table partner_ledger_entries(company_id uuid, reverses_entry_id uuid);
\ir ../../docs/sql-drafts/20270103-bug7-fk.sql
do $$ begin
 assert (select count(*)=12 from pg_index i join pg_class c on c.oid=i.indexrelid where c.relname like 'bug7_%' and i.indisvalid);
 assert (select count(*)=1 from admin_audit_logs);
end $$;
\ir ../../docs/sql-drafts/20270103-bug7-fk.down.sql
do $$ begin
 assert (select count(*)=0 from pg_index i join pg_class c on c.oid=i.indexrelid where c.relname like 'bug7_%' and i.indisvalid);
 assert (select count(*)=2 from admin_audit_logs);
end $$;
