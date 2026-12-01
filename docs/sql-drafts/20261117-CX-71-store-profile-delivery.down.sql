-- Turn STORE_PROFILE_DELIVERY off and run the CX-73 down first.
begin;
set local lock_timeout='3s';
set local statement_timeout='20s';
lock table public.store_profiles in access exclusive mode;
lock table public.store_profile_attachments in access exclusive mode;
lock table public.store_profile_delivery_requests in access exclusive mode;
do $$ begin
  if to_regprocedure('public.read_store_access_password_v1(uuid,uuid,uuid,uuid)') is not null
  then raise exception 'cx73_down_required'; end if;
  if exists(select 1 from public.store_profiles where tax_invoice_email is not null or receive_method is not null or access_password is not null)
    or exists(select 1 from public.store_profile_attachments)
    or exists(select 1 from public.store_profile_delivery_requests)
  then raise exception 'cx71_delivery_data_exists'; end if;
end $$;
drop function public.update_store_profile_delivery_v1(uuid,uuid,jsonb,text);
drop table public.store_profile_delivery_requests;
drop table public.store_profile_attachments;
alter table public.store_profiles drop column access_password_updated_at,drop column access_password,drop column receive_method,drop column tax_invoice_email;
notify pgrst,'reload schema';
commit;
