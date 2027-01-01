\set ON_ERROR_STOP on
do $$ begin
  if current_database() <> 'erp_s2_source_fixture' or current_setting('server_version_num')::int / 10000 <> 17
     or to_regclass('public.store_order_lines') is not null then
    raise exception 'empty isolated PG17 fixture required';
  end if;
end $$;
create table public.store_order_lines(id int primary key, unit_price bigint, is_market_price boolean not null);
create table public.admin_audit_logs(action text, target_type text, target_id uuid, metadata jsonb);
insert into public.store_order_lines values (1, 120, false), (2, null, true);
\ir ../../docs/sql-drafts/20261231-erp-s2-price-source.sql
do $$ begin
  assert (select count(*) = 2 from store_order_lines where catalog_price_source is null);
  insert into store_order_lines values (3, 110, false, 'agreement'), (4, 120, false, 'catalog'), (5, 130, false, 'base');
  for i in 1..4 loop
    begin
      insert into store_order_lines values (6, (array[0, null, 120, 120])[i], i=3,
        case when i=4 then 'unknown' else 'base' end);
      raise exception 'invalid price source accepted';
    exception when check_violation then null;
    end;
  end loop;
  assert (select count(*) = 1 from admin_audit_logs where action='db_migration_applied');
end $$;
-- A rollback must refuse to discard recorded price sources.
\set ON_ERROR_STOP off
\ir ../../docs/sql-drafts/20261231-erp-s2-price-source.down.sql
\set ON_ERROR_STOP on
do $$ begin
  assert (select count(*) = 3 from store_order_lines where catalog_price_source is not null);
  assert (select count(*) = 1 from admin_audit_logs);
end $$;
delete from public.store_order_lines where id in (3,4,5);
\ir ../../docs/sql-drafts/20261231-erp-s2-price-source.down.sql
do $$ begin
  assert not exists (select from pg_attribute where attrelid='public.store_order_lines'::regclass
    and attname='catalog_price_source' and not attisdropped);
  assert (select count(*) = 2 from store_order_lines);
  assert (select count(*) = 1 from admin_audit_logs where action='db_migration_reverted');
end $$;
