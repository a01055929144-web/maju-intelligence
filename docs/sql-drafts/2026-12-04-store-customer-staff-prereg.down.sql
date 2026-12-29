-- DRAFT rollback. Do not invalidate distributed links or remove accepted invitations.
begin;
set local lock_timeout = '3s';
lock table public.store_customer_staff_invites in access exclusive mode;
do $$ begin
  if exists (select 1 from public.store_customer_staff_invites) then
    raise exception 'store_customer_staff_invites_have_history';
  end if;
end $$;
drop function public.accept_store_customer_staff_invite_v1(text, uuid, text);
drop function public.prepare_store_customer_staff_invite_v1(uuid, uuid, uuid, text, text, text, timestamptz);
drop table public.store_customer_staff_invites;
commit;
