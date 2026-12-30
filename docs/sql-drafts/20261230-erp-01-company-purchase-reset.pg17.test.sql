-- Disposable PG17 only, after draft on a synthetic schema. No production credentials.
begin;
do $$
declare c uuid := gen_random_uuid(); other uuid := gen_random_uuid(); a uuid := gen_random_uuid(); b uuid; before_other jsonb; original jsonb; r uuid; t uuid := gen_random_uuid(); l uuid := gen_random_uuid();
begin
 if current_setting('server_version_num')::int / 10000 <> 17 then raise exception 'PG17 only'; end if;
 foreach b in array array[c,other] loop
   insert into public.companies(id,name) values(b,'synthetic');
 end loop;
 insert into public.app_users(id,name,role,status) values(a,'synthetic','maju_super_admin','active');
 insert into public.price_recalc_runs(company_id) values(c),(other);
 before_other := public.erp01_preview(other);
 select id into strict r from public.price_recalc_runs where company_id=c;
 insert into public.price_recalc_changes values(c,r);
 insert into public.purchase_cost_date_batches_v2 values(c,t,r);
 insert into public.purchase_cost_batches values(c,r);
 insert into public.purchase_receipt_lines values(c,l,t);
 insert into public.purchase_receipt_line_overrides values(c,l);
 insert into public.purchase_receipt_correction_events values(c,l);
 insert into public.supplier_product_cost_history values(c,l);
 insert into public.purchase_cost_import_pending_rows values(c,t);
 insert into public.product_catalog values(c,gen_random_uuid(),125,date '2026-10-01');
 original := public.erp01_preview(c);
 insert into public.store_orders values(c);
 begin
   perform public.erp01_reset(c,a,'synthetic',c);
   raise exception 'order guard failed';
 exception when raise_exception then
   if sqlerrm <> 'company in use' then raise; end if;
 end;
 delete from public.store_orders where company_id=c;
 if original<>public.erp01_preview(c) or exists(select from public.admin_audit_logs where company_id=c) then raise exception 'blocked write'; end if;
 insert into public.erp01_backups(company_id,payload,expires_at) values(c,'{}',now()-interval '1 day');
 if has_function_privilege('anon','public.erp01_reset(uuid,uuid,text,uuid,uuid)','execute')
 or has_function_privilege('authenticated','public.erp01_reset(uuid,uuid,text,uuid,uuid)','execute') then raise exception 'acl'; end if;
 b := (public.erp01_reset(c,a,'synthetic',c)->>'backupId')::uuid;
 if exists(select from jsonb_each_text(public.erp01_preview(c)) where value::int<>0) or public.erp01_preview(other)<>before_other then raise exception 'scope'; end if;
 perform public.erp01_reset(c,a,'synthetic',c,b);
 if public.erp01_preview(c)<>original or (select count(*) from public.admin_audit_logs where company_id=c)<>2 then raise exception 'restore'; end if;
 insert into public.business_documents(company_id,source_type) values(c,'manual');
 begin
   perform public.erp01_reset(c,a,'synthetic',c);
   raise exception 'manual allowed';
 exception when raise_exception then if sqlerrm<>'company in use' then raise; end if; end;
 delete from public.business_documents where company_id=c;
 for b in select gen_random_uuid() from generate_series(1,2) loop
   insert into public.business_documents(company_id,id,source_key,total_amount) values(c,b,'purchase-receipt:'||b,110);
   insert into public.partner_ledger_entries(company_id,source_document_id,partner_type,supplier_id,amount,supply_amount,tax_amount,idempotency_key)
     values(c,b,'supplier',t,110,100,10,'document:'||b||':confirm');
   insert into public.inventory_movements values(c,b,t,1,100);
   insert into public.inventory_document_positions values(c,b,t,1,100);
 end loop;
 insert into public.business_document_payment_allocations values(c,b);
 begin
   perform public.erp01_reset(c,a,'synthetic',c);
   raise exception 'payment allowed';
 exception when raise_exception then if sqlerrm<>'settled or invoiced' then raise; end if; end;
 delete from public.business_document_payment_allocations where company_id=c;
 insert into public.tax_invoice_documents values(c,b);
 begin
   perform public.erp01_reset(c,a,'synthetic',c);
   raise exception 'invoice allowed';
 exception when raise_exception then if sqlerrm<>'settled or invoiced' then raise; end if; end;
 delete from public.tax_invoice_documents where company_id=c;
 insert into public.business_documents(company_id,document_type,original_document_id) values(c,'purchase_return',b);
 begin
   perform public.erp01_reset(c,a,'synthetic',c);
   raise exception 'return allowed';
 exception when raise_exception then if sqlerrm<>'company in use' then raise; end if; end;
 delete from public.business_documents where company_id=c and document_type='purchase_return';
 if (public.erp01_preview(c)->>'automatic')::int<>2 then raise exception 'partial'; end if;
 b := (public.erp01_reset(c,a,'synthetic',c)->>'backupId')::uuid;
 if (select count(*) from public.business_documents where company_id=c and status='cancelled')<>2
 or (select sum(amount) from public.partner_ledger_entries where company_id=c)<>0
 or (select sum(quantity_delta) from public.inventory_movements where company_id=c)<>0
 or exists(select from jsonb_each_text(public.erp01_preview(c)) where value::int<>0) then raise exception 'reversal failed'; end if;
 begin
   perform public.erp01_reset(c,a,'synthetic',c,b);
   raise exception 'unsafe reissue';
 exception when raise_exception then if sqlerrm<>'approved reissue required' then raise; end if; end;
 if not exists(select from public.erp01_backups where id=b) then raise exception 'backup lost'; end if;
end $$;
rollback;
