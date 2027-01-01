begin;
set local lock_timeout = '5s';
drop function if exists public.admin_set_signup_price_v1(uuid,uuid,boolean,boolean);
commit;
