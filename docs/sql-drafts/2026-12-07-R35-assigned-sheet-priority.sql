-- R35 결정 4 (A: 지정 단가표 우선) 초안(미적용). 지정 함수 SQL 다음에 적용한다.
-- 담당자가 지정한 연결은 발행일과 상관없이 받은 문서 중 가장 먼저 쓴다. 계약 단가 우선순위는 그대로.
-- 운영에 있는 함수 정의에서 두 곳만 바꾼다(행사 배지 패치가 적용됐든 아니든 그대로 유지).
begin;
set local lock_timeout = '3s';

do $patch$
declare
  v_def text := pg_get_functiondef('public.received_document_price_candidates_v1(uuid,uuid,date)'::regprocedure);
  v_rank constant text := 'link.linked_at as received_at, 0 as priority';
  v_rank_new constant text := 'link.linked_at as received_at, case when link.assigned_by_staff then -1 else 0 end as priority';
  v_kind constant text := 'versions.priority = 0 or ';
  v_kind_new constant text := 'versions.priority <= 0 or ';
begin
  if position(v_rank in v_def) = 0 or position(v_kind in v_def) = 0 then
    raise exception 'r35_priority_unexpected_definition';
  end if;
  execute replace(replace(v_def, v_rank, v_rank_new), v_kind, v_kind_new);
end $patch$;

notify pgrst, 'reload schema';
commit;
