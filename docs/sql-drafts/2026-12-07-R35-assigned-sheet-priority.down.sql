-- 되돌리기(초안). 지정 함수 down보다 먼저 실행한다.
begin;
set local lock_timeout = '3s';

do $patch$
declare
  v_def text := pg_get_functiondef('public.received_document_price_candidates_v1(uuid,uuid,date)'::regprocedure);
begin
  if position('link.assigned_by_staff' in v_def) = 0 then raise exception 'r35_priority_not_applied'; end if;
  execute replace(replace(v_def,
    'case when link.assigned_by_staff then -1 else 0 end as priority', '0 as priority'),
    'versions.priority <= 0 or ', 'versions.priority = 0 or ');
end $patch$;

notify pgrst, 'reload schema';
commit;
