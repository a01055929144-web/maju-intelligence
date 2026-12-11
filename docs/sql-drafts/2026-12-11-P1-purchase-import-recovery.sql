-- DRAFT ONLY. Production application requires separate representative approval.
begin;

create table if not exists public.purchase_cost_import_pending_rows (
  company_id uuid not null references public.companies(id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  source_digest text not null check(source_digest ~ '^[0-9a-f]{64}$'),
  source_file_name text not null check(length(trim(source_file_name)) between 1 and 255),
  source_sheet_name text not null default '' check(length(source_sheet_name) <= 255),
  source_headers jsonb not null check(jsonb_typeof(source_headers)='array' and jsonb_array_length(source_headers) <= 200),
  source_row_number integer not null check(source_row_number > 0),
  raw_values jsonb not null check(jsonb_typeof(raw_values)='array' and jsonb_array_length(raw_values) <= 200),
  error_columns jsonb not null default '[]'::jsonb check(jsonb_typeof(error_columns)='array'),
  reasons jsonb not null default '[]'::jsonb check(jsonb_typeof(reasons)='array'),
  status text not null default 'pending' check(status in ('pending','resolved','discarded')),
  resolved_batch_id uuid,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  resolved_at timestamptz,
  expires_at timestamptz,
  primary key(company_id,id),
  unique(company_id,source_digest,source_row_number),
  foreign key(company_id,resolved_batch_id) references public.purchase_cost_date_batches_v2(company_id,id),
  check((status='pending' and resolved_batch_id is null and resolved_at is null) or
        (status='resolved' and resolved_batch_id is not null and resolved_at is not null) or status='discarded')
);
create index if not exists purchase_cost_import_pending_rows_open_idx
  on public.purchase_cost_import_pending_rows(company_id,created_at desc,source_row_number) where status='pending';
alter table public.purchase_cost_import_pending_rows enable row level security;
revoke all on public.purchase_cost_import_pending_rows from public,anon,authenticated;
grant select,insert,update on public.purchase_cost_import_pending_rows to service_role;

commit;
