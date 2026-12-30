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
end $$;
rollback;
