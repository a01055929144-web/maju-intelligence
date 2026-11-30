-- DRAFT ONLY. Do not run in production without explicit approval.
create table if not exists public.erp_import_executions (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  source text not null check (source in ('manual', 'bot')),
  file_kind text not null check (file_kind in ('sales', 'purchase')),
  file_sha256 text not null check (file_sha256 ~ '^[0-9a-f]{64}$'),
  target_dates date[] not null default '{}',
  result text not null check (result in ('claimed', 'processed', 'failed', 'needs_review')),
  row_count integer not null default 0 check (row_count >= 0),
  review_count integer not null default 0 check (review_count >= 0),
  purchase_candidates jsonb,
  private_object_path text,
  object_expires_at timestamptz,
  created_at timestamptz not null default now(),
  unique (company_id, file_sha256)
);

alter table public.erp_import_executions enable row level security;
revoke all on public.erp_import_executions from public, anon, authenticated;
grant select, insert, update on public.erp_import_executions to service_role;

comment on column public.erp_import_executions.private_object_path is 'Private Storage object path only; delete after object_expires_at (30 days).';

create or replace function public.claim_erp_import_execution_v1(p_company_id uuid, p_source text, p_file_kind text, p_file_sha256 text)
returns table(id uuid, claimed boolean) language plpgsql security invoker set search_path = public as $$
begin
  return query insert into public.erp_import_executions(company_id, source, file_kind, file_sha256, result)
    values (p_company_id, p_source, p_file_kind, p_file_sha256, 'claimed')
    on conflict (company_id, file_sha256) do nothing returning erp_import_executions.id, true;
  if found then return; end if;
  return query update public.erp_import_executions set result='claimed'
    where company_id=p_company_id and file_sha256=p_file_sha256 and result='failed'
    returning erp_import_executions.id, true;
  if found then return; end if;
  return query select e.id, false from public.erp_import_executions e where e.company_id=p_company_id and e.file_sha256=p_file_sha256;
end $$;
revoke all on function public.claim_erp_import_execution_v1(uuid,text,text,text) from public, anon, authenticated;
grant execute on function public.claim_erp_import_execution_v1(uuid,text,text,text) to service_role;
