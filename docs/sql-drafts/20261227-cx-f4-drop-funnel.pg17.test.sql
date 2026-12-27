-- Disposable PG17 only. Never run against production.
\set ON_ERROR_STOP on
do $$ begin
  if current_setting('server_version_num')::int not between 170000 and 179999 then
    raise exception 'PostgreSQL 17 required';
  end if;
end $$;
do $$ begin create role anon; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated; exception when duplicate_object then null; end $$;
do $$ begin create role service_role; exception when duplicate_object then null; end $$;

create table public.delivery_route_stops (
  id uuid primary key, company_id uuid not null, stop_type text not null, status text not null,
  unique (company_id, id)
);
\ir 20261227-cx-f4-drop-funnel.sql

insert into public.delivery_route_stops values
  ('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','sales','completed');
insert into public.sales_drop_funnel_events(company_id,source_stop_id,stage,subject_key) values
  ('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','view','qr');
insert into public.sales_drop_funnel_events(company_id,source_stop_id,stage,subject_key) values
  ('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','view','qr')
  on conflict (company_id,source_stop_id,stage,subject_key) do nothing;
do $$ begin
  if (select count(*) from public.sales_drop_funnel_events) <> 1 then raise exception 'view dedup failed'; end if;
  begin
    insert into public.sales_drop_funnel_events(company_id,source_stop_id,stage,subject_key) values
      ('20000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000001','view','qr');
    raise exception 'cross-company insert unexpectedly succeeded';
  exception when foreign_key_violation then null; end;
end $$;
\ir 20261227-cx-f4-drop-funnel.down.sql
do $$ begin
  if to_regclass('public.sales_drop_funnel_events') is not null then raise exception 'down failed'; end if;
end $$;
