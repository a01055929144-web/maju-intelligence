-- DRAFT ONLY. CC29-10: store auto-order settings and one execution record per delivery date.
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

do $$ begin
  if to_regclass('public.store_accounts') is null or to_regclass('public.store_account_members') is null
    or to_regclass('public.store_orders') is null then
    raise exception 'cc29_10_dependencies_required';
  end if;
  if to_regclass('public.store_auto_order_settings') is not null or to_regclass('public.store_auto_order_executions') is not null then
    raise exception 'cc29_10_already_applied';
  end if;
end $$;

-- run_at NULL means 30 minutes before the effective company/store order cutoff.
create table public.store_auto_order_settings (
  company_id uuid not null,
  store_account_id uuid not null,
  enabled boolean not null default false,
  run_at time without time zone,
  updated_by_member_id uuid not null,
  updated_at timestamptz not null default clock_timestamp(),
  primary key (company_id, store_account_id),
  foreign key (company_id, store_account_id) references public.store_accounts(company_id, id) on delete cascade,
  foreign key (company_id, store_account_id, updated_by_member_id)
    references public.store_account_members(company_id, store_account_id, id) on delete restrict
);

create table public.store_auto_order_executions (
  company_id uuid not null,
  store_account_id uuid not null,
  delivery_date date not null,
  idempotency_key text not null,
  status text not null check (status in ('submitted', 'skipped', 'failed')),
  order_id uuid,
  created_at timestamptz not null default clock_timestamp(),
  primary key (company_id, store_account_id, delivery_date),
  unique (company_id, idempotency_key),
  foreign key (company_id, store_account_id) references public.store_accounts(company_id, id) on delete cascade,
  foreign key (company_id, order_id) references public.store_orders(company_id, id) on delete restrict,
  check (idempotency_key = 'auto:' || store_account_id::text || ':' || delivery_date::text),
  check ((status = 'submitted') = (order_id is not null))
);

alter table public.store_auto_order_settings enable row level security;
alter table public.store_auto_order_executions enable row level security;
revoke all on public.store_auto_order_settings, public.store_auto_order_executions from public, anon, authenticated;
grant select, insert, update, delete on public.store_auto_order_settings, public.store_auto_order_executions to service_role;

comment on column public.store_auto_order_settings.run_at is 'NULL uses 30 minutes before the effective company/store order cutoff.';
comment on column public.store_auto_order_executions.idempotency_key is 'Required form: auto:<store_account_id>:<delivery_date>.';
commit;
