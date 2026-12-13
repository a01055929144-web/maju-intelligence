-- Public-link store sign-ups start as "waiting for approval". Draft only; do not run without DB approval.
-- Needs CX-13 (store_accounts.customer_review_status). Opt-in per company; default off changes nothing.
-- Turn a company on only when NEW_STORE_CUSTOMER_REVIEW is on for it, or nobody can approve the stores:
--   update public.companies set public_signup_needs_review = true where id = '<company>';
begin;
set local lock_timeout = '3s';

alter table public.companies add column if not exists public_signup_needs_review boolean not null default false;

create or replace function public.store_account_public_signup_review_v1() returns trigger
language plpgsql security invoker set search_path = '' as $function$
begin
  if exists (select 1 from public.companies c where c.id = new.company_id and c.public_signup_needs_review)
     and exists (select 1 from public.store_owner_activation_requests r
                  where r.company_id = new.company_id and r.store_account_id = new.id and r.public_idempotency_key is not null) then
    new.customer_review_status := 'needs_review';
  end if;
  return new;
end;
$function$;
revoke all on function public.store_account_public_signup_review_v1() from public, anon, authenticated;
grant execute on function public.store_account_public_signup_review_v1() to service_role;

drop trigger if exists store_account_public_signup_review on public.store_accounts;
create trigger store_account_public_signup_review before insert on public.store_accounts
  for each row execute function public.store_account_public_signup_review_v1();

commit;
