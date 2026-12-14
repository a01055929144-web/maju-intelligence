\set ON_ERROR_STOP on
do $$ begin if current_setting('server_version_num')::int / 10000 <> 17 then raise exception 'pg17_required'; end if; end $$;
do $$ begin
  if not exists (select 1 from pg_roles where rolname='anon') then create role anon; end if;
  if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
end $$;
create table public.business_permit_leads(
  id uuid primary key, company_id uuid not null, industry_primary text, industry_tags text[], is_target_industry boolean default true,
  kakao_place_url text, kakao_category_name text
);
insert into public.business_permit_leads values
  ('00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-000000000001','일식','{일식}',true,null,null),
  ('00000000-0000-0000-0000-0000000000a2','00000000-0000-0000-0000-000000000001','중국식','{}',true,null,null);
\ir ../../docs/sql-drafts/20261215-lead-industry-kakao.sql
\ir ../../docs/sql-drafts/20261215-lead-industry-kakao.sql
do $$ begin
  if (select count(*) from public.business_permit_leads where industry_primary in ('일식','중국식')) <> 2 then raise exception 'existing changed'; end if;
  if has_table_privilege('anon','public.lead_industry_backup_20261215','select') then raise exception 'anon can read'; end if;
  if has_table_privilege('authenticated','public.lead_industry_backup_20261215','select') then raise exception 'authenticated can read'; end if;
  if not (select relrowsecurity from pg_class where relname='lead_industry_backup_20261215') then raise exception 'rls off'; end if;
  -- 보정 흐름 흉내: 보관(최초 1회) → 변경
  insert into public.lead_industry_backup_20261215(lead_id, company_id, industry_primary, industry_tags, is_target_industry, kakao_place_url, kakao_category_name, reason)
    select id, company_id, industry_primary, industry_tags, is_target_industry, kakao_place_url, kakao_category_name, 'kakao_match' from public.business_permit_leads
    on conflict (lead_id) do nothing;
  insert into public.lead_industry_backup_20261215(lead_id, company_id, industry_primary, reason)
    values ('00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-000000000001','덮어쓰기','reclassify') on conflict (lead_id) do nothing;
  update public.business_permit_leads set industry_primary = '주점', kakao_category_name = '음식점 > 술집', kakao_industry_checked_at = now() where industry_primary = '일식';
  update public.business_permit_leads set industry_primary = '중식' where industry_primary = '중국식';
  begin insert into public.lead_industry_backup_20261215(lead_id, company_id, reason) values ('00000000-0000-0000-0000-0000000000a2','00000000-0000-0000-0000-000000000001','other');
    raise exception 'bad reason accepted';
  exception when check_violation or unique_violation then null; end;
end $$;
\ir ../../docs/sql-drafts/20261215-lead-industry-kakao.down.sql
do $$ begin
  if (select industry_primary from public.business_permit_leads where id='00000000-0000-0000-0000-0000000000a1') <> '일식' then raise exception 'down did not restore a1'; end if;
  if (select kakao_category_name from public.business_permit_leads where id='00000000-0000-0000-0000-0000000000a1') is not null then raise exception 'down did not clear kakao'; end if;
  if (select industry_primary from public.business_permit_leads where id='00000000-0000-0000-0000-0000000000a2') <> '중국식' then raise exception 'down did not restore a2'; end if;
  if exists (select 1 from information_schema.columns where table_name='business_permit_leads' and column_name='kakao_industry_checked_at') then raise exception 'column left'; end if;
  if to_regclass('public.lead_industry_backup_20261215') is not null then raise exception 'table left'; end if;
end $$;
\ir ../../docs/sql-drafts/20261215-lead-industry-kakao.sql
\echo 'lead industry kakao pg17 ok'
