-- DRAFT ONLY. Refuses to destroy execution evidence.
begin;
lock table public.erp_import_executions in access exclusive mode;
do $$ begin
  if exists (select 1 from public.erp_import_executions) then raise exception 'erp_import_executions_not_empty'; end if;
end $$;
drop function if exists public.claim_erp_import_execution_v1(uuid,text,text,text);
drop table public.erp_import_executions;
commit;
