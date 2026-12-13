-- DRAFT ONLY: 사용 이력이 있으면 멱등 재시도 계약 보존을 위해 제거를 거부한다.
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';
lock table public.admin_audit_logs in share row exclusive mode;
do $$ begin
  if exists (
    select 1 from public.admin_audit_logs
    where action = 'dispatched_store_order_reversed'
  ) then raise exception 'post_dispatch_order_reversal_down_refused_history'; end if;
end $$;
drop function public.reverse_dispatched_store_order_v1(uuid,uuid,integer,text,uuid,uuid,text);
notify pgrst, 'reload schema';
commit;
