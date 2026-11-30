begin;
do $$ begin
  if exists(select 1 from public.delivery_route_import_batches limit 1) then
    raise exception 'refuse CX-162 down migration with import history';
  end if;
end $$;
drop table if exists public.delivery_route_import_match_memory;
drop table if exists public.delivery_route_import_rows;
drop table if exists public.delivery_route_import_batches;
commit;
