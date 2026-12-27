-- CX-F4 draft only. Apply only after separate production approval.
-- A source code is the opaque ID of an existing completed sales stop.
begin;

create table public.sales_drop_funnel_events (
  company_id uuid not null,
  source_stop_id uuid not null,
  stage text not null check (stage in ('view', 'inquiry', 'signup', 'first_order')),
  subject_key text not null check (length(subject_key) between 1 and 64),
  created_at timestamptz not null default now(),
  primary key (company_id, source_stop_id, stage, subject_key),
  foreign key (company_id, source_stop_id)
    references public.delivery_route_stops(company_id, id) on delete restrict
);

create index sales_drop_funnel_events_company_stage_idx
  on public.sales_drop_funnel_events(company_id, stage, created_at);

alter table public.sales_drop_funnel_events enable row level security;
revoke all on public.sales_drop_funnel_events from public, anon, authenticated, service_role;
grant select, insert on public.sales_drop_funnel_events to service_role;

comment on table public.sales_drop_funnel_events is
  'CX-F4: source_stop_id is an opaque QR source; stage identities deduplicate each funnel step. No contact data.';

commit;
