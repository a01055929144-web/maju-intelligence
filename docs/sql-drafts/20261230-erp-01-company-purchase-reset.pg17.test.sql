-- Disposable PG17 only, after draft on a synthetic schema. No production credentials.
begin;
do $$
declare c uuid := gen_random_uuid(); other uuid := gen_random_uuid(); a uuid := gen_random_uuid(); b uuid; before_other jsonb;
begin
 if current_setting('server_version_num')::int / 10000 <> 17 then raise exception 'PG17 only'; end if;
 foreach b in array array[c,other] loop
   insert into public.companies(id,name) values(b,'synthetic');
 end loop;
 insert into public.app_users(id,name,role,status) values(a,'synthetic','super_admin','active');
 insert into public.price_recalc_runs(company_id) values(c),(other);
 before_other := public.erp01_preview(other);
 if has_function_privilege('anon','public.erp01_reset(uuid,uuid,text,uuid,uuid)','execute')
 or has_function_privilege('authenticated','public.erp01_reset(uuid,uuid,text,uuid,uuid)','execute') then raise exception 'acl'; end if;
 b := (public.erp01_reset(c,a,'synthetic',c)->>'backupId')::uuid;
 if (public.erp01_preview(c)->>'runs')::int<>0 or public.erp01_preview(other)<>before_other then raise exception 'scope'; end if;
 perform public.erp01_reset(c,a,'synthetic',c,b);
 if public.erp01_preview(c)<>before_other or (select count(*) from public.admin_audit_logs where company_id=c)<>2 then raise exception 'restore'; end if;
end $$;
rollback;
