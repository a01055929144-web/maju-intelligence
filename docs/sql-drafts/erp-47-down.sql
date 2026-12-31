-- 마감 기록이 있으면 보존을 위해 중단
begin;
lock table public.inventory_month_valuations in access exclusive mode;
do $$ begin
  if exists(select 1 from public.inventory_month_valuations) then raise exception 'Closed valuations exist'; end if;
end $$;
drop function public.inventory_month_valuation(uuid,date,text);
drop table public.inventory_month_valuations;
commit;
