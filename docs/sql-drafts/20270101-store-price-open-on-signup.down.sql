begin;
set local lock_timeout = '5s';
create or replace function public.store_price_visible_v1(p_company uuid, p_store_account uuid)
returns boolean language sql stable set search_path to 'public', 'pg_temp' as $function$
  select exists(select 1 from public.store_accounts
    where company_id=p_company and id=p_store_account and status='active'
      and business_status<>'registration_pending' and price_visibility_status='confirmed')
$function$;
revoke all on function public.store_price_visible_v1(uuid,uuid) from public, anon, authenticated;
grant execute on function public.store_price_visible_v1(uuid,uuid) to service_role;
drop table if exists public.company_store_price_policy;
insert into public.admin_audit_logs(action, target_type, target_id, metadata)
values ('store_price_open_on_signup_reverted', 'company_store_price_policy', null, jsonb_build_object('source','20270101-store-price-open-on-signup.down.sql'));
commit;
