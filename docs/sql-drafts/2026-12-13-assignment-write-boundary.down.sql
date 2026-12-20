-- Isolated candidate cleanup only; this does not undo completed financial transactions.
begin;
drop function public.write_route_plan_confirmation_locked_09(uuid,text,date,jsonb,text,boolean);
drop function public.reverse_unassigned_store_order_09(uuid,uuid,integer,text,uuid,uuid,text);
do $restore$ declare r record; begin
 for r in select statement from cx62_assignment_boundary_09.rollback_sql order by seq loop execute r.statement; end loop;
end $restore$;
drop schema cx62_assignment_boundary_09 cascade;
notify pgrst,'reload schema';
commit;
