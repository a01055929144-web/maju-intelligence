\set ON_ERROR_STOP on
do $$ begin
 if current_database()<>'bug6_synthetic' or current_setting('server_version_num')::int/10000<>17 then raise exception 'isolated PG17 only'; end if;
end $$;
create table admin_audit_logs(action text,target_type text,target_id uuid,metadata jsonb);
create table delivery_vehicle_master(company_id uuid,id uuid,
 constraint delivery_vehicle_master_company_id_id_unique unique(company_id,id));
create table stops(company_id uuid,vehicle_id uuid,
 foreign key(company_id,vehicle_id) references delivery_vehicle_master(company_id,id));
alter table delivery_vehicle_master add constraint delivery_vehicle_master_company_id_id_uq unique(company_id,id);
\ir ../../docs/sql-drafts/20270103-bug8-vehicle.sql
do $$ begin
 assert (select count(*)=1 from pg_constraint where conrelid='delivery_vehicle_master'::regclass and contype='u');
 begin insert into stops values(gen_random_uuid(),gen_random_uuid()); assert false; exception when foreign_key_violation then null; end;
end $$;
\ir ../../docs/sql-drafts/20270103-bug8-vehicle.down.sql
do $$ begin
 assert (select count(*)=2 from pg_constraint where conrelid='delivery_vehicle_master'::regclass and contype='u');
 assert (select count(*)=2 from admin_audit_logs);
end $$;
