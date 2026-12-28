\set ON_ERROR_STOP on
do $$ begin
  if current_database() <> 'cxr3_synthetic' or current_setting('server_version_num')::int/10000 <> 17 then raise exception 'isolated PG17 required'; end if;
end $$;
\ir 20261229-cx-r3-store-ads.sql
begin;
do $$ declare g uuid; b uuid; c uuid:=gen_random_uuid(); s uuid:=gen_random_uuid(); begin
  begin
    insert into ad_region_groups(name,districts,all_dongs) values ('sample','{}',true);
    raise exception 'missing district';
  exception when check_violation then null; end;
  insert into ad_region_groups(name,districts,dong_pairs,company_ids) values ('sample',array['A'],array['A/H'],array[c]) returning id into g;
  insert into ad_store_benefits(region_group_id,title,partner_label,starts_at,ends_at,unit_fee_krw)
    values (g,'sample','partner',now(),now()+interval '1 day',1) returning id into b;
  if (select enabled from ad_store_benefits where id=b) then raise exception 'default on'; end if;
  begin
    update ad_store_benefits set enabled=true where id=b;
    raise exception 'missing approval';
  exception when check_violation then null; end;
  update ad_store_benefits set approved_at=now(),approved_by=gen_random_uuid(),enabled=true where id=b;
  insert into ad_store_events(benefit_id,company_id,store_profile_id,kind,event_key)
    select b,c,s,k,gen_random_uuid() from unnest(array['impression','click','consultation']) k;
  begin
    insert into ad_store_events(benefit_id,company_id,store_profile_id,kind,event_key) values(b,c,s,'consultation',gen_random_uuid());
    raise exception 'duplicate consultation';
  exception when unique_violation then null; end;
  if (select count(*) from ad_store_events)<>3 or has_table_privilege('anon','ad_store_events','SELECT')
    or has_table_privilege('authenticated','ad_store_benefits','UPDATE') then raise exception 'event or ACL'; end if;
end $$;
rollback;
\ir 20261229-cx-r3-store-ads.down.sql
do $$ begin
  if to_regclass('public.ad_region_groups') is not null or to_regclass('public.ad_store_benefits') is not null
    or to_regclass('public.ad_store_events') is not null then raise exception 'down failed'; end if;
  raise notice 'CX-R3 PASS';
end $$;
