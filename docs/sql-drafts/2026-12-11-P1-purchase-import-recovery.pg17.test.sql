\set ON_ERROR_STOP on
\ir 2026-12-11-P1-purchase-import-recovery.sql

do $$
begin
  if not (select relrowsecurity from pg_class where oid='public.purchase_cost_import_pending_rows'::regclass) then
    raise exception 'RLS must be enabled';
  end if;
  if has_table_privilege('anon','public.purchase_cost_import_pending_rows','select')
     or has_table_privilege('authenticated','public.purchase_cost_import_pending_rows','select') then
    raise exception 'browser roles must not read recovery rows';
  end if;
  if not has_table_privilege('service_role','public.purchase_cost_import_pending_rows','select,insert,update') then
    raise exception 'service role recovery access missing';
  end if;
  if (select column_default is not null from information_schema.columns where table_schema='public' and table_name='purchase_cost_import_pending_rows' and column_name='expires_at') then
    raise exception 'retention must remain an explicit later approval';
  end if;
end $$;

\ir 2026-12-11-P1-purchase-import-recovery.down.sql
