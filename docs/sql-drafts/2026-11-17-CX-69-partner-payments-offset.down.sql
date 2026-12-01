-- CX-69 쓰기 중단용 down 초안. 원장·배분·겸업 식별 증거는 삭제하지 않는다.
-- 운영 실행은 별도 승인 및 쓰기 중단 확인 후에만 가능하다.
begin;
set local lock_timeout = '5s';
drop function if exists public.offset_dual_partner_balance_v1(uuid,uuid,uuid,date,bigint,text,text,uuid,text);
drop function if exists public.reverse_partner_payment_v1(uuid,uuid,text,text,uuid,text);
drop function if exists public.record_partner_payment_v2(uuid,text,uuid,date,bigint,text,text,uuid,text,text,uuid);
commit;
