\set ON_ERROR_STOP on
do $$ begin if current_setting('server_version_num')::int / 10000 <> 17 then raise exception 'pg17_required'; end if; end $$;
create table public.product_catalog(id uuid primary key, company_id uuid not null, canonical_name text);
insert into public.product_catalog values ('00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-000000000001','합성 계란');
\ir ../../docs/sql-drafts/20261215-product-sold-out.sql
\ir ../../docs/sql-drafts/20261215-product-sold-out.sql
do $$ begin
  if not exists (select 1 from information_schema.columns where table_name = 'product_catalog' and column_name = 'sold_out_at' and data_type = 'timestamp with time zone' and is_nullable = 'YES') then raise exception 'column missing'; end if;
  if (select sold_out_at from public.product_catalog) is not null then raise exception 'existing product became sold out'; end if;
end $$;
update public.product_catalog set sold_out_at = now();
\set ON_ERROR_STOP off
\ir ../../docs/sql-drafts/20261215-product-sold-out.down.sql
\set ON_ERROR_STOP on
rollback;
do $$ begin
  if not exists (select 1 from information_schema.columns where table_name = 'product_catalog' and column_name = 'sold_out_at') then raise exception 'down ran while in use'; end if;
end $$;
update public.product_catalog set sold_out_at = null;
\ir ../../docs/sql-drafts/20261215-product-sold-out.down.sql
do $$ begin
  if exists (select 1 from information_schema.columns where table_name = 'product_catalog' and column_name = 'sold_out_at') then raise exception 'column left'; end if;
end $$;
\ir ../../docs/sql-drafts/20261215-product-sold-out.sql
