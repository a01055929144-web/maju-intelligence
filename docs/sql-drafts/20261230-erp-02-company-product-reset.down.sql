begin;
lock table public.erp02_backups in access exclusive mode nowait;
do $$ begin
 if exists(select from public.erp02_backups) then raise exception 'preserve backup before down'; end if;
end $$;
drop function public.erp02_reset(uuid,uuid,text,uuid,uuid);
drop function public.erp02_preview(uuid);
drop table public.erp02_backups;
commit;
