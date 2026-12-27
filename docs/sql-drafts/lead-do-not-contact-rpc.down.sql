-- lead-do-not-contact-rpc.sql 되돌리기. 함수만 지운다(company_do_not_contact 표와 등록 기록은 남긴다).
-- 되돌린 뒤에는 앱 env LEAD_DNC_WRITE_ENABLED를 false로 두어야 한다(켜 두면 RPC가 없어 오류).
begin;
set local lock_timeout = '5s';
drop function if exists public.list_active_lead_do_not_contacts(uuid, uuid);
drop function if exists public.release_lead_do_not_contact(uuid, uuid, text, text, uuid, text);
drop function if exists public.register_lead_do_not_contact(uuid, uuid, text, text, text, uuid, text);
drop function if exists public.mask_dnc_value(text, text);
drop function if exists public.normalize_dnc_value(text, text);
commit;
