-- 트리거·함수만 제거한다. 이미 만들어 연결한 프로필은 매장 데이터이므로 지우지 않는다(지우면 배송 정보가 사라짐).
begin;
set local lock_timeout='3s';
set local statement_timeout='20s';
drop trigger if exists ensure_store_account_profile_on_member on public.store_account_members;
drop function if exists public.ensure_store_account_profile_on_member_v1();
drop function if exists public.ensure_store_account_profile_v1(uuid,uuid);
commit;
