-- Point the app back to v1 (it falls back automatically when v2 is missing), then drop v2.
-- ★ already set stays; nothing else changes.
begin;
set local lock_timeout = '5s';
drop function if exists public.save_customer_favorites_v2(uuid, uuid, jsonb);
commit;
