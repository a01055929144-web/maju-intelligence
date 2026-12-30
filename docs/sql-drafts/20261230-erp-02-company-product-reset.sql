-- ERP-02 draft only. Trusted server derives actor and allowed company from
-- requireAdminSession + internal operations permission + default-off allowlist.
begin;
create table public.erp02_backups (
 id uuid primary key default gen_random_uuid(), company_id uuid not null unique,
 expires_at timestamptz not null default (clock_timestamp()+interval '168 hours'),
 payload jsonb not null
);
alter table public.erp02_backups enable row level security;
revoke all on public.erp02_backups from public,anon,authenticated,service_role;

create function public.erp02_preview(c uuid) returns jsonb language sql stable security definer
set search_path=pg_catalog,pg_temp as $$
 select jsonb_build_object('products',(select count(*) from public.product_catalog where company_id=c),
 'photos',(select count(photo_url) from public.product_catalog where company_id=c),
 'matches',(select count(*) from public.supplier_product_matches where company_id=c),
 'units',(select count(*) from public.product_unit_conversions where company_id=c))
$$;

create function public.erp02_reset(c uuid, actor uuid, company_name text, allowed_company uuid, restore_id uuid default null)
returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp set lock_timeout='2s' as $$
declare
 dep record; linked boolean;
 counts jsonb; snapshot jsonb; bid uuid;
begin
 if c is null or allowed_company is distinct from c or actor is null or current_setting('transaction_isolation') <> 'read committed' then raise exception 'scope denied'; end if;
 if not exists(select from public.app_users where id=actor and status='active' and role='maju_super_admin' for share) then raise exception 'admin required'; end if;
 if not exists(select from public.companies where id=c and name=company_name and btrim(name)<>'' for update) then raise exception 'company mismatch'; end if;
 lock table public.product_catalog, public.supplier_product_matches, public.product_unit_conversions,
 public.store_orders, public.pricing_document_versions, public.store_accounts, public.business_documents,
 public.purchase_cost_import_pending_rows, public.purchase_cost_batches, public.purchase_cost_date_batches_v2,
 public.purchase_receipt_lines, public.purchase_receipt_line_overrides, public.purchase_receipt_correction_events,
 public.supplier_product_cost_history, public.price_recalc_runs, public.price_recalc_changes in share row exclusive mode;
 if (clock_timestamp() at time zone 'Asia/Seoul')::time >= time '06:00' and (clock_timestamp() at time zone 'Asia/Seoul')::time < time '07:30' then raise exception 'blocked window'; end if;
 -- Check actual referencing rows, including composite keys, before any cascade.
 for dep in
   select f.conrelid::regclass as child, f.confrelid::regclass as parent_table,
          string_agg(format('x.%I = y.%I',a.attname,b.attname),' and ' order by k.pos) as predicate
   from pg_constraint f
   cross join lateral unnest(f.conkey,f.confkey) with ordinality k(src,dst,pos)
   join pg_attribute a on a.attrelid=f.conrelid and a.attnum=k.src
   join pg_attribute b on b.attrelid=f.confrelid and b.attnum=k.dst
   where f.contype='f' and f.confrelid in ('public.product_catalog'::regclass,'public.supplier_product_matches'::regclass,'public.product_unit_conversions'::regclass)
     and f.conrelid not in ('public.supplier_product_matches'::regclass,'public.product_unit_conversions'::regclass)
     and f.confdeltype in ('c','n','d')
   group by f.oid,f.conrelid,f.confrelid order by f.conrelid,f.oid
 loop
   execute format('lock table %s in share mode',dep.child);
   execute format('select exists(select from %s x join %s y on %s where y.company_id=$1)',dep.child,dep.parent_table,dep.predicate) into linked using c;
   if linked then raise exception 'unreviewed dependencies'; end if;
 end loop;
 counts := public.erp02_preview(c);
 if exists(select from jsonb_each_text(public.erp01_preview(c)) where value::bigint>0)
 or not exists(select from public.admin_audit_logs where company_id=c and target_type='purchase' and action='company_data_reset'
)
 or exists(select from public.admin_audit_logs where company_id=c and target_type='purchase' and action='company_data_restore'
    and created_at >= (select max(created_at) from public.admin_audit_logs where company_id=c and target_type='purchase' and action='company_data_reset'))
 then raise exception 'purchase reset required'; end if;
 if restore_id is null then
   if (counts->>'products')::int=0 then raise exception 'empty catalog'; end if;
   delete from public.erp02_backups where company_id=c and expires_at<=clock_timestamp();
   select jsonb_build_object('counts',counts,
     'products',(select jsonb_agg(p) from public.product_catalog p where company_id=c),
     'matches',(select jsonb_agg(m) from public.supplier_product_matches m where company_id=c),
     'units',(select jsonb_agg(u) from public.product_unit_conversions u where company_id=c)) into snapshot;
   insert into public.erp02_backups(company_id,payload) values(c,snapshot) returning id into bid;
   delete from public.product_unit_conversions where company_id=c;
   delete from public.supplier_product_matches where company_id=c;
   delete from public.product_catalog where company_id=c;
 else
   select payload into strict snapshot from public.erp02_backups where company_id=c and id=restore_id and expires_at>clock_timestamp() for update;
   if exists(select from jsonb_each_text(counts) where value::int>0) then raise exception 'changed since reset'; end if;
   insert into public.product_catalog select * from jsonb_populate_recordset(null::public.product_catalog,snapshot->'products') where company_id=c;
   insert into public.supplier_product_matches select * from jsonb_populate_recordset(null::public.supplier_product_matches,nullif(snapshot->'matches','null'::jsonb)) where company_id=c;
   insert into public.product_unit_conversions select * from jsonb_populate_recordset(null::public.product_unit_conversions,nullif(snapshot->'units','null'::jsonb)) where company_id=c;
   counts := snapshot->'counts';
   if public.erp02_preview(c)<>counts then raise exception 'restore mismatch'; end if;
   bid := restore_id;
   delete from public.erp02_backups where id=bid;
 end if;
 insert into public.admin_audit_logs(actor_user_id,company_id,action,target_type,target_id,metadata)
 values(actor,c,case when restore_id is null then 'company_data_reset' else 'company_data_restore' end,'product',bid,counts);
 return jsonb_build_object('backupId',bid,'counts',counts);
end $$;
revoke all on function public.erp02_preview(uuid), public.erp02_reset(uuid,uuid,text,uuid,uuid) from public,anon,authenticated;
grant execute on function public.erp02_preview(uuid), public.erp02_reset(uuid,uuid,text,uuid,uuid) to service_role;
commit;

