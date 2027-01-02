-- Constraint-owned indexes cannot be dropped concurrently. Never CASCADE.
begin;
set local lock_timeout='2s';
set local statement_timeout='15s';
lock table public.delivery_vehicle_master in access exclusive mode;
do $$ begin
  if (select count(*) from pg_constraint c join pg_index i on i.indexrelid=c.conindid
      where c.conrelid='public.delivery_vehicle_master'::regclass and c.contype='u'
        and c.conname in ('delivery_vehicle_master_company_id_id_unique','delivery_vehicle_master_company_id_id_uq')
        and not c.condeferrable and i.indisvalid and i.indisready and i.indisunique
        and pg_get_constraintdef(c.oid)='UNIQUE (company_id, id)')<>1
    or not exists (select from pg_constraint where conrelid='public.delivery_vehicle_master'::regclass
      and conname='delivery_vehicle_master_company_id_id_unique' and contype='u')
  then raise exception 'BUG8 constraint mismatch'; end if;
end $$;
alter table public.delivery_vehicle_master add constraint delivery_vehicle_master_company_id_id_uq unique(company_id,id);
insert into public.admin_audit_logs(action,target_type,target_id,metadata)
values('duplicate_key_restored','constraint',null,jsonb_build_object('actor',session_user,
  'reason','BUG8','constraint','delivery_vehicle_master_company_id_id_uq','file','20270103-bug8-vehicle.down.sql'));
commit;
