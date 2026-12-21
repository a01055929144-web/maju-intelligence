-- CX-S2 draft. Apply only with separate database approval.
-- An absent row means that the result has no automatic follow-up.
begin;
set local lock_timeout = '5s';

create table if not exists public.company_recontact_rules (
  company_id uuid not null references public.companies(id) on delete cascade,
  result_key text not null check (char_length(result_key) between 1 and 64 and result_key = btrim(result_key)),
  days integer not null check (days between 0 and 365),
  updated_at timestamptz not null default now(),
  primary key (company_id, result_key)
);

-- Server queries must derive the company scope from the authorized session.
-- The server supplies updated_at when updating an existing rule.
alter table public.company_recontact_rules enable row level security;
revoke all on public.company_recontact_rules from public, anon, authenticated, service_role;
grant select, insert, update, delete on public.company_recontact_rules to service_role;

commit;
