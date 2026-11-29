-- DRAFT ONLY. Apply after separate operational DB approval.
-- Staff invitations use seven days. Keep existing invitation rows and links unchanged.
begin;
alter table public.store_owner_activation_requests
  alter column expires_at set default (clock_timestamp() + interval '7 days');
commit;
