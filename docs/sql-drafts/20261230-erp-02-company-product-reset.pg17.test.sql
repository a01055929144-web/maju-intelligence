-- Disposable PG17 after ERP01 fixture and ERP01 up, then ERP02 up.
begin;
do $$
declare c uuid:=gen_random_uuid(); a uuid:=gen_random_uuid(); p uuid:=gen_random_uuid(); b uuid;
begin
 if current_setting('server_version_num')::int/10000<>17 then raise exception 'PG17 only'; end if;
 insert into public.companies(id,name) values(c,'synthetic');
 insert into public.app_users(id,name,role,status) values(a,'synthetic','maju_super_admin','active');
 insert into public.product_catalog(company_id,id,purchase_price,photo_url) values(c,p,0,'synthetic');
 insert into public.supplier_product_matches values(c,p);
 insert into public.product_unit_conversions values(c,p);
 begin
   perform public.erp02_reset(c,a,'synthetic',c);
   raise exception 'missing guard';
 exception when raise_exception then if sqlerrm<>'purchase reset required' then raise; end if; end;
 perform public.erp01_reset(c,a,'synthetic',c);
 insert into public.synthetic_reference values(c,p);
 begin
   perform public.erp02_reset(c,a,'synthetic',c);
   raise exception 'missing dependency guard';
 exception when raise_exception then if sqlerrm<>'unreviewed dependencies' then raise; end if; end;
 if not exists(select from public.synthetic_reference where company_id=c) then raise exception 'cascade'; end if;
 delete from public.synthetic_reference where company_id=c;
 b:=(public.erp02_reset(c,a,'synthetic',c)->>'backupId')::uuid;
 if exists(select from public.product_catalog where company_id=c) then raise exception 'not cleared'; end if;
 perform public.erp02_reset(c,a,'synthetic',c,b);
 if public.erp02_preview(c)<>'{"products":1,"photos":1,"units":1,"matches":1}'::jsonb then raise exception 'restore'; end if;
end $$;
rollback;
