-- CX-163 DOWN: 삭제 함수만 제거한다. 이미 지운 주문은 복구되지 않는다(감사 로그에 요약만 남음).
begin;
set local lock_timeout = '3s';
do $$ begin
  if to_regprocedure('public.admin_delete_test_store_order_v1(uuid,uuid,text,uuid,text)') is null then raise exception 'cx163_not_applied'; end if;
end $$;
drop function public.admin_delete_test_store_order_v1(uuid, uuid, text, uuid, text);
notify pgrst, 'reload schema';
commit;
