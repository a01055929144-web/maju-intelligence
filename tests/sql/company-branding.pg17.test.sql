\set ON_ERROR_STOP on
do $$ begin if current_setting('server_version_num')::int / 10000 <> 17 then raise exception 'pg17_required'; end if; end $$;
create table public.companies(id uuid primary key, name text);
create table public.company_profiles(company_id uuid primary key references public.companies(id), payment_cycle text);
insert into public.companies values ('00000000-0000-0000-0000-000000000001','A'),('00000000-0000-0000-0000-000000000002','B');
insert into public.company_profiles values ('00000000-0000-0000-0000-000000000001','협의');
\ir ../../docs/sql-drafts/20261214-company-branding.sql
\ir ../../docs/sql-drafts/20261214-company-branding.sql
do $$ begin
  if (select count(*) from public.companies where sales_link_slug is not null) <> 0 then raise exception 'existing changed'; end if;
  if (select payment_cycle from public.company_profiles) <> '협의' then raise exception 'profile changed'; end if;
  update public.companies set sales_link_slug = 'ecofarm' where name = 'A';
  begin update public.companies set sales_link_slug = 'ecofarm' where name = 'B'; raise exception 'duplicate accepted';
  exception when unique_violation then null; end;
end $$;
do $$ declare s text; begin
  foreach s in array array['Eco','ab','-abc','a_bc','abcdefghijklmnopqrstu'] loop
    begin update public.companies set sales_link_slug = s where name = 'B'; raise exception 'bad slug accepted: %', s;
    exception when check_violation then null; end;
  end loop;
  update public.companies set sales_link_slug = 'js-retail1' where name = 'B';
  update public.company_profiles set logo_path = 'x/logo.png', sales_flyer_path = 'x/flyer.pdf';
end $$;
\ir ../../docs/sql-drafts/20261214-company-branding.down.sql
do $$ begin
  if exists (select 1 from information_schema.columns where table_name in ('companies','company_profiles') and column_name in ('sales_link_slug','logo_path','sales_flyer_path')) then raise exception 'down left columns'; end if;
end $$;
\echo company_branding_pg17_pass
