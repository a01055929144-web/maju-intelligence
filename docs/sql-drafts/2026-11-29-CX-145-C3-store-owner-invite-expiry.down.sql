-- DRAFT ONLY. Restore the former default; existing invitation rows remain unchanged.
begin;
alter table public.store_owner_activation_requests
  alter column expires_at set default (clock_timestamp() + interval '30 minutes');
commit;
