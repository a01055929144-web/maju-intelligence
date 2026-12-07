-- 되돌리기(초안). 함수만 없앤다. 이미 지정한 연결과 감사 기록은 남는다.
begin;
drop function if exists public.assign_customer_price_sheet_v1(uuid,uuid,uuid,uuid,text);
notify pgrst, 'reload schema';
commit;
