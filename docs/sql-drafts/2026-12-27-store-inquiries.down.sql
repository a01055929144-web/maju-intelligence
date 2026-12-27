-- Refuse destructive rollback while inquiry data exists.
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';
do $$ begin
  if to_regclass('public.store_inquiries') is null then return; end if;
  lock table public.store_inquiries in access exclusive mode;
  if exists (select 1 from public.store_inquiries) then raise exception 'store_inquiries_not_empty'; end if;
end $$;

drop function if exists public.update_store_inquiry_status_v1(uuid,uuid,text,uuid,text);
drop function if exists public.create_store_inquiry_v1(uuid,text,text,text,text,text,text,text,boolean);
drop table if exists public.store_inquiries;
commit;
