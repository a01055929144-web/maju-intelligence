\ir d3-partner-referrals.pg17.test.sql
\ir ../../docs/sql-drafts/20261231-d3-partner-referrals.sql
\ir ../../docs/sql-drafts/20261231-d4-attributed-trades.sql
do $$ begin
  assert (select relrowsecurity from pg_class where oid='public.attributed_trades'::regclass);
  assert not has_table_privilege('authenticated','public.attributed_trades','insert');
  assert not has_table_privilege('anon','public.attributed_trades','select');
  assert not exists (select 1 from public.attributed_trades);
  assert has_table_privilege('service_role','public.attributed_trades','insert');
  assert exists (select 1 from pg_attribute where attrelid='public.attributed_trades'::regclass and attname='occurred_at' and not attisdropped);
  assert (select count(*) from public.admin_audit_logs where metadata->>'file'='20261231-d4-attributed-trades.sql')=1;
end $$;
\ir ../../docs/sql-drafts/20261231-d4-attributed-trades.down.sql
do $$ begin
  assert to_regclass('public.attributed_trades') is null;
  assert to_regclass('public.partner_referrals') is not null;
end $$;
