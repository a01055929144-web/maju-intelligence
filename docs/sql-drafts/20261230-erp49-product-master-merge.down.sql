begin;
do $$ begin
  if exists(select 1 from public.product_master_aliases) then
    raise exception 'product_master_aliases_in_use';
  end if;
end $$;
drop function public.merge_product_master_v1(uuid,uuid,uuid,text,text,text);
drop table public.product_master_aliases;
commit;
