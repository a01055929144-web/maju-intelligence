-- 되돌리기(초안). 우선순위 down을 먼저 실행한다. 지정한 연결과 감사 기록은 남고 '지정' 표시만 사라진다.
begin;
do $$ begin
  -- 가격 함수가 아직 이 칸을 읽으면 지우지 않는다(지우면 매장 가격 조회가 모두 실패한다).
  if exists(select 1 from pg_proc where prosrc like '%link.assigned_by_staff%') then
    raise exception 'r35_run_priority_down_first';
  end if;
end $$;
drop function if exists public.assign_customer_price_sheet_v1(uuid,uuid,uuid,uuid,text);
alter table public.customer_pricing_document_links drop column if exists assigned_by_staff;
notify pgrst, 'reload schema';
commit;
