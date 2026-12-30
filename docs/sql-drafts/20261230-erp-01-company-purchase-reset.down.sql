begin;
lock table public.erp01_backups in access exclusive mode nowait;
do $$ begin
 if exists(select from public.erp01_backups) then raise exception 'preserve backup before down'; end if;
end $$;
drop function public.erp01_reset(uuid,uuid,text,uuid,uuid);
drop function public.erp01_preview(uuid);
drop table public.erp01_backups;
commit;
