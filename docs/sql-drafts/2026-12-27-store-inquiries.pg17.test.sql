\set ON_ERROR_STOP on

do $$ begin
  if not exists (select 1 from pg_roles where rolname='anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname='service_role') then create role service_role nologin; end if;
end $$;
create table if not exists public.companies(id uuid primary key);
insert into public.companies(id) values
  ('00000000-0000-4000-8000-000000000001'),
  ('00000000-0000-4000-8000-000000000002');
\ir 2026-12-27-store-inquiries.sql

select * from public.create_store_inquiry_v1(
  '00000000-0000-4000-8000-000000000001','opaque-source','합성 매장','01012345678',repeat('a',64),repeat('b',64),'morning','합성 문의',true
);

do $$ begin
  if (select count(*) from public.store_inquiries) <> 1 then raise exception 'store_inquiry_insert_failed'; end if;
  begin
    perform public.create_store_inquiry_v1('00000000-0000-4000-8000-000000000001',null,'합성 매장','01012345678',repeat('a',64),repeat('c',64),null,null,true);
    raise exception 'store_inquiry_phone_limit_failed';
  exception when sqlstate 'P0001' then
    if sqlerrm <> 'store_inquiry_rate_limited' then raise; end if;
  end;
  begin
    perform public.create_store_inquiry_v1('00000000-0000-4000-8000-000000000001',null,'다른 합성 매장','01099998888',repeat('d',64),repeat('b',64),null,null,true);
    raise exception 'store_inquiry_device_limit_failed';
  exception when sqlstate 'P0001' then
    if sqlerrm <> 'store_inquiry_rate_limited' then raise; end if;
  end;
  begin
    perform public.create_store_inquiry_v1('00000000-0000-4000-8000-000000000001',null,'동의 없는 매장','01077776666',repeat('e',64),repeat('f',64),null,null,false);
    raise exception 'store_inquiry_consent_failed';
  exception when sqlstate '22023' then
    if sqlerrm <> 'store_inquiry_consent_required' then raise; end if;
  end;
  perform public.create_store_inquiry_v1('00000000-0000-4000-8000-000000000002','same-opaque-source','타사 합성 매장','01012345678',repeat('a',64),repeat('b',64),null,null,true);
  if (select count(*) from public.store_inquiries where company_id='00000000-0000-4000-8000-000000000002') <> 1 then
    raise exception 'store_inquiry_company_scope_failed';
  end if;
  if has_table_privilege('anon','public.store_inquiries','select') or has_function_privilege('authenticated','public.create_store_inquiry_v1(uuid,text,text,text,text,text,text,text,boolean)','execute') then
    raise exception 'store_inquiry_public_privilege';
  end if;
end $$;

delete from public.store_inquiries;
\ir 2026-12-27-store-inquiries.down.sql
do $$ begin if to_regclass('public.store_inquiries') is not null then raise exception 'store_inquiry_down_failed'; end if; end $$;

\echo 'CX-F2 store inquiries PG17 PASS (6 checks)'
