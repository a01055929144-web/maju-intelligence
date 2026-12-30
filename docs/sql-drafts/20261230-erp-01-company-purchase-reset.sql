-- ERP-01 draft only. Trusted server derives actor and allowed company from
-- requireAdminSession + internal operations permission + default-off allowlist.
begin;
create table public.erp01_backups (
 id uuid primary key default gen_random_uuid(), company_id uuid not null unique,
 expires_at timestamptz not null default (clock_timestamp()+interval '168 hours'),
 payload jsonb not null
);
alter table public.erp01_backups enable row level security;
revoke all on public.erp01_backups from public,anon,authenticated,service_role;

create function public.erp01_preview(c uuid) returns jsonb language sql stable security definer
set search_path=pg_catalog,pg_temp as $$
 select jsonb_build_object(
 'orders',(select count(*) from public.store_orders where company_id=c),
 'published',(select count(*) from public.pricing_document_versions where company_id=c),
 'stores',(select count(*) from public.store_accounts where company_id=c),
 'documents',(select count(*) from public.business_documents where company_id=c and
   (document_type='purchase' and source_type='upload' and source_key like 'purchase-receipt:%' and status in ('confirmed','cancelled')) is not true),
 'automatic',(select count(*) from public.business_documents where company_id=c and document_type='purchase' and source_type='upload' and source_key like 'purchase-receipt:%' and status='confirmed'),
 'pending',(select count(*) from public.purchase_cost_import_pending_rows where company_id=c),
 'legacy',(select count(*) from public.purchase_cost_batches where company_id=c),
 'batches',(select count(*) from public.purchase_cost_date_batches_v2 where company_id=c),
 'lines',(select count(*) from public.purchase_receipt_lines where company_id=c),
 'overrides',(select count(*) from public.purchase_receipt_line_overrides where company_id=c),
 'events',(select count(*) from public.purchase_receipt_correction_events where company_id=c),
 'history',(select count(*) from public.supplier_product_cost_history where company_id=c),
 'runs',(select count(*) from public.price_recalc_runs where company_id=c),
 'changes',(select count(*) from public.price_recalc_changes where company_id=c),
 'products',(select count(*) from public.product_catalog where company_id=c and (purchase_price is distinct from 0 or purchase_price_date is not null)))
$$;

create function public.erp01_reset(c uuid, actor uuid, company_name text, allowed_company uuid, restore_id uuid default null)
returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp set lock_timeout='2s' as $$
declare
 doc uuid;
 affected bigint;
 counts jsonb; snapshot jsonb := '{}'; k text; bid uuid; original jsonb;
 tables constant text[] := array['price_recalc_runs','price_recalc_changes','purchase_cost_date_batches_v2','purchase_cost_batches','purchase_receipt_lines','purchase_receipt_line_overrides','purchase_receipt_correction_events','supplier_product_cost_history','purchase_cost_import_pending_rows'];
begin
 if c is null or allowed_company is distinct from c or actor is null or current_setting('transaction_isolation') <> 'read committed' then raise exception 'scope denied'; end if;
 if not exists(select from public.app_users where id=actor and status='active' and role='maju_super_admin' for share) then raise exception 'admin required'; end if;
 if not exists(select from public.companies where id=c and name=company_name and btrim(name)<>'' for update) then raise exception 'company mismatch'; end if;
 lock table public.store_orders,public.pricing_document_versions,public.store_accounts,public.business_documents,
 public.business_document_payment_allocations,public.tax_invoice_documents,public.inventory_movements,public.inventory_document_positions,public.partner_ledger_entries,
 public.product_catalog,public.purchase_cost_batches,public.purchase_cost_import_pending_rows,public.purchase_cost_date_batches_v2,public.purchase_receipt_lines,public.purchase_receipt_line_overrides,
 public.purchase_receipt_correction_events,public.supplier_product_cost_history,public.price_recalc_runs,public.price_recalc_changes in share row exclusive mode;
 if (clock_timestamp() at time zone 'Asia/Seoul')::time >= time '06:00' and (clock_timestamp() at time zone 'Asia/Seoul')::time < time '07:30' then raise exception 'blocked window'; end if;
 counts := public.erp01_preview(c);
 if exists(select from jsonb_each_text(counts) where key in ('orders','published','stores','documents') and value::bigint>0) then raise exception 'company in use'; end if;
 if restore_id is null then
   if exists(select from public.business_document_payment_allocations x join public.business_documents d
       on d.company_id=x.company_id and d.id=x.document_id where d.company_id=c)
      or exists(select from public.tax_invoice_documents x join public.business_documents d
       on d.company_id=x.company_id and d.id=x.document_id where d.company_id=c)
      or exists(select from public.business_documents where company_id=c and tax_invoice_locked_at is not null)
   then raise exception 'settled or invoiced'; end if;
   for doc in select id from public.business_documents where company_id=c and document_type='purchase'
     and source_type='upload' and source_key like 'purchase-receipt:%' and status='confirmed' order by id for update
   loop
     perform public.cancel_business_document(c,doc,actor,'ERP-01','ERP-01 purchase reset');
     if not exists(select from public.business_documents where company_id=c and id=doc and status='cancelled')
       or exists(select from public.inventory_document_positions where company_id=c and source_document_id=doc and (applied_base_quantity<>0 or applied_value<>0))
       or exists(select from public.inventory_movements where company_id=c and source_document_id=doc group by product_catalog_id having sum(quantity_delta)<>0 or sum(value_delta)<>0)
       or exists(select from public.partner_ledger_entries where company_id=c and source_document_id=doc group by supplier_id having sum(amount)<>0)
     then raise exception 'reversal mismatch'; end if;
   end loop;
   foreach k in array tables loop
     execute format('select coalesce(jsonb_agg(t),''[]'') from public.%I t where company_id=$1',k) into original using c;
     snapshot := snapshot || jsonb_build_object(k,original);
   end loop;
   select coalesce(jsonb_agg(jsonb_build_object('id',id,'purchase_price',purchase_price,'purchase_price_date',purchase_price_date)), '[]') into original from public.product_catalog where company_id=c;
   delete from public.erp01_backups where company_id=c and expires_at<=clock_timestamp();
   insert into public.erp01_backups(company_id,payload) values(c,snapshot || jsonb_build_object('products',original,'counts',counts)) returning id into bid;
   for i in reverse cardinality(tables)..1 loop
     execute format('delete from public.%I where company_id=$1',tables[i]) using c;
   end loop;
   update public.product_catalog set purchase_price=0,purchase_price_date=null where company_id=c;
 else
   select payload into strict snapshot from public.erp01_backups where company_id=c and id=restore_id and expires_at>clock_timestamp() for update;
   if exists(select from jsonb_each_text(counts) where value::bigint<>0)
     or (select count(*) from public.product_catalog where company_id=c)<>jsonb_array_length(snapshot->'products') then raise exception 'changed since reset'; end if;
   if coalesce((snapshot->'counts'->>'automatic')::int,0)>0 then raise exception 'approved reissue required'; end if;
   update public.product_catalog p set purchase_price=r.purchase_price,purchase_price_date=r.purchase_price_date
     from jsonb_populate_recordset(null::public.product_catalog,snapshot->'products') r where p.company_id=c and p.id=r.id;
   get diagnostics affected = row_count;
   if affected <> jsonb_array_length(snapshot->'products') then raise exception 'catalog mismatch'; end if;
   foreach k in array tables loop
     execute format('insert into public.%I select * from jsonb_populate_recordset(null::public.%I,$1) where company_id=$2',k,k) using snapshot->k,c;
   end loop;
   counts := snapshot->'counts';
   if public.erp01_preview(c)<>counts then raise exception 'restore mismatch'; end if;
   bid := restore_id;
   delete from public.erp01_backups where id=bid;
 end if;
 insert into public.admin_audit_logs(actor_user_id,company_id,action,target_type,target_id,metadata)
 values(actor,c,case when restore_id is null then 'company_data_reset' else 'company_data_restore' end,'purchase',bid,counts);
 return jsonb_build_object('backupId',bid,'counts',counts);
end $$;
revoke all on function public.erp01_preview(uuid), public.erp01_reset(uuid,uuid,text,uuid,uuid) from public,anon,authenticated;
grant execute on function public.erp01_preview(uuid), public.erp01_reset(uuid,uuid,text,uuid,uuid) to service_role;
commit;

