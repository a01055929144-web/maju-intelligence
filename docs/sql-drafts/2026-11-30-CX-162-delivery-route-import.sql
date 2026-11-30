-- CX-162 DRAFT ONLY. Do not apply without representative approval.
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

create table public.delivery_route_import_batches (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  file_hash text not null check(file_hash ~ '^[a-f0-9]{64}$'),
  original_filename text not null check(length(original_filename) between 1 and 255),
  delivery_date date not null,
  mapping jsonb not null,
  status text not null default 'review' check(status in('review','confirmed')),
  created_by uuid references public.app_users(id) on delete set null,
  created_at timestamptz not null default now(),
  confirmed_at timestamptz,
  unique(company_id,file_hash,delivery_date),
  unique(company_id,id)
);

create table public.delivery_route_import_rows (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  batch_id uuid not null,
  row_number integer not null check(row_number > 0),
  row_key text not null,
  raw_data jsonb not null,
  customer_id uuid,
  match_key text not null,
  match_method text not null check(match_method in('business_number','customer_code','phone','name_address','memory','unmatched')),
  match_status text not null check(match_status in('matched','needs_review')),
  delivery_date date not null,
  product_key text,
  product_name text,
  quantity numeric,
  unit text,
  quantity_mode text check(quantity_mode is null or quantity_mode='additional'),
  memo text check(memo is null or length(memo) <= 1000),
  created_at timestamptz not null default now(),
  unique(company_id,batch_id,row_key),
  foreign key(company_id,batch_id) references public.delivery_route_import_batches(company_id,id) on delete cascade,
  foreign key(company_id,customer_id) references public.normalized_customers(company_id,id) on delete restrict
);

create table public.delivery_route_import_match_memory (
  company_id uuid not null references public.companies(id) on delete cascade,
  match_key text not null,
  customer_id uuid not null,
  updated_by uuid references public.app_users(id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key(company_id,match_key),
  foreign key(company_id,customer_id) references public.normalized_customers(company_id,id) on delete cascade
);

create index delivery_route_import_rows_review_idx on public.delivery_route_import_rows(company_id,batch_id,match_status,row_number);
create index delivery_route_import_rows_customer_idx on public.delivery_route_import_rows(company_id,delivery_date,customer_id) where customer_id is not null;

alter table public.delivery_route_import_batches enable row level security;
alter table public.delivery_route_import_rows enable row level security;
alter table public.delivery_route_import_match_memory enable row level security;
revoke all on public.delivery_route_import_batches,public.delivery_route_import_rows,public.delivery_route_import_match_memory from public,anon,authenticated;
grant select,insert,update on public.delivery_route_import_batches,public.delivery_route_import_rows,public.delivery_route_import_match_memory to service_role;

comment on table public.delivery_route_import_batches is 'CX-162 file-level idempotency; feature remains OFF until approved.';
comment on table public.delivery_route_import_rows is 'CX-162 row-level idempotency and human-review result. Never creates customers.';
commit;
