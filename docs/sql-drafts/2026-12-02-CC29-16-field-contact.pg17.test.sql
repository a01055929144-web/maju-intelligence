\set ON_ERROR_STOP on
do $r$ begin
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
end $r$;
create table public.companies(id uuid primary key);
create table public.app_users(id uuid primary key);
create table public.company_members(id uuid primary key, company_id uuid, user_id uuid, status text);
create table public.normalized_customers(id uuid primary key, company_id uuid, unique(company_id,id));
create table public.business_permit_leads(id uuid primary key, company_id uuid, owner_mobile_phone text, unique(company_id,id));
create table public.lead_actions(id uuid primary key default gen_random_uuid(), company_id uuid, lead_id uuid, action_type text,
  result text, memo text, actor_name text, collateral_types text[] default '{}', follow_up_at timestamptz,
  metadata jsonb default '{}');
create table public.lead_contact_field_sources(id uuid primary key default gen_random_uuid(), company_id uuid, lead_id uuid,
  field_name text, source_type text, source_reference text, recorded_by uuid);
\ir 2026-11-24-CX-135-field-records.sql
\ir 2026-12-02-CC29-16-field-contact.sql
insert into public.companies values ('00000000-0000-0000-0000-0000000000c1'), ('00000000-0000-0000-0000-0000000000c2');
insert into public.app_users values ('00000000-0000-0000-0000-0000000000a1'), ('00000000-0000-0000-0000-0000000000a2');
insert into public.company_members values ('00000000-0000-0000-0000-0000000000e1','00000000-0000-0000-0000-0000000000c1','00000000-0000-0000-0000-0000000000a1','active');
insert into public.business_permit_leads values ('00000000-0000-0000-0000-0000000000d1','00000000-0000-0000-0000-0000000000c1',null);
do $t$ declare
  c uuid := '00000000-0000-0000-0000-0000000000c1'; a uuid := '00000000-0000-0000-0000-0000000000a1';
  lead uuid := '00000000-0000-0000-0000-0000000000d1'; result jsonb; v_id uuid;
  photos jsonb := '[{"kind":"photo","storage_path":"00000000-0000-0000-0000-0000000000c1/field-records/a.jpg","mime_type":"image/jpeg","size_bytes":10},{"kind":"business_card","storage_path":"00000000-0000-0000-0000-0000000000c1/field-records/b.jpg","mime_type":"image/jpeg","size_bytes":10}]';
begin
  result := public.create_field_contact_v1(c,a,null,'합성 담당',lead,'contact-test-0001',now(),null,null,null,'합성 메모','01012345678','representative',array['flyer','card'],now()+interval '3 days',photos);
  v_id := (result->>'id')::uuid;
  if (select count(*) from public.field_record_photos where record_id=v_id and media_kind='business_card') <> 1 then raise exception 'card_kind'; end if;
  if (select photo_count from public.field_records where public.field_records.id=v_id) <> 1 then raise exception 'photo_count'; end if;
  if (select count(*) from public.lead_actions where metadata->>'fieldRecordId'=v_id::text and action_type='contact' and follow_up_at is not null) <> 1 then raise exception 'contact_action'; end if;
  if (select owner_mobile_phone from public.business_permit_leads where public.business_permit_leads.id=lead) is not null then raise exception 'owner_phone_misattributed'; end if;
  if (select count(*) from public.lead_contact_field_sources where lead_id=lead and source_reference='field_record:'||v_id::text and captured_phone='01012345678') <> 1 then raise exception 'phone_source'; end if;
  result := public.create_field_contact_v1(c,a,null,'합성 담당',lead,'contact-test-0001',now(),null,null,null,'합성 메모','01012345678','representative',array['flyer','card'],now()+interval '3 days',photos);
  if (result->>'reused')::boolean is not true or (select count(*) from public.lead_actions) <> 1 then raise exception 'idempotency'; end if;
  begin
    perform public.create_field_contact_v1(c,'00000000-0000-0000-0000-0000000000a2',null,'타사',lead,'contact-test-0002',now(),null,null,null,null,null,'staff','{}',now(),photos);
    raise exception 'cross_company_allowed';
  exception when others then
    if sqlerrm <> 'field_record_actor_forbidden' then raise; end if;
  end;
end $t$;
delete from public.field_record_photos;
delete from public.field_records;
delete from public.lead_actions;
delete from public.lead_contact_field_sources;
\ir 2026-12-02-CC29-16-field-contact.down.sql
do $$ begin if to_regprocedure('public.create_field_contact_v1(uuid,uuid,uuid,text,uuid,text,timestamptz,numeric,numeric,numeric,text,text,text,text[],timestamptz,jsonb)') is not null then raise exception 'down_function_remains'; end if; end $$;
