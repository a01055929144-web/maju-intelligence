\set ON_ERROR_STOP on
do $roles$ begin
  if not exists(select 1 from pg_roles where rolname='service_role') then create role service_role nologin; end if;
  if not exists(select 1 from pg_roles where rolname='anon') then create role anon nologin; end if;
  if not exists(select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin; end if;
end $roles$;
create table public.company_members(company_id uuid, user_id uuid, status text);
create table public.business_permit_leads(id uuid primary key, company_id uuid);
create table public.lead_actions(id uuid primary key default gen_random_uuid(), company_id uuid, lead_id uuid,
  action_type text, result text, memo text, actor_name text, follow_up_at timestamptz,
  collateral_types text[], metadata jsonb, unique(company_id,lead_id,id));
create unique index lead_action_structured_key on public.lead_actions(company_id,lead_id,(metadata->>'structuredIdempotencyKey'));
create table public.sales_offers(id uuid primary key default gen_random_uuid(), company_id uuid, lead_action_id uuid);
-- The existing offer RPC has its own PG17 case; this fixture checks our transaction boundary around it.
create function public.record_lead_sales_offer_atomic(uuid,uuid,jsonb,uuid,text,text,text,jsonb)
returns jsonb language plpgsql as $$
declare action_id uuid; offer_id uuid;
begin
  insert into public.lead_actions(company_id,lead_id,action_type,memo,metadata)
  values($1,$2,$3->>'actionType',$7,jsonb_build_object('structuredIdempotencyKey',$6)) returning id into action_id;
  insert into public.sales_offers(company_id,lead_action_id) values($1,action_id) returning id into offer_id;
  return jsonb_build_object('actionId',action_id,'offerId',offer_id);
end $$;
\ir 20261221-cx-s1-sales-photo.sql

do $test$ declare
  company_id uuid := '00000000-0000-0000-0000-0000000000c1';
  actor_id uuid := '00000000-0000-0000-0000-0000000000a1';
  lead_id uuid := '00000000-0000-0000-0000-0000000000d1';
  path text := '00000000-0000-0000-0000-0000000000c1/field-records/hash/0.jpg';
  first_result jsonb; replay jsonb;
begin
  insert into public.company_members values(company_id,actor_id,'active');
  insert into public.business_permit_leads values(lead_id,company_id);
  begin
    perform public.record_mobile_sales_photo_v1(company_id,lead_id,actor_id,'합성', '{"actionType":"visit","memo":"합성"}',
      '[]','photo-key-0001',path,'image/jpeg',0);
    raise exception 'expected size failure';
  exception when check_violation then null; end;
  if (select count(*) from public.lead_actions) <> 0 then raise exception 'failed photo retained action'; end if;
  first_result := public.record_mobile_sales_photo_v1(company_id,lead_id,actor_id,'합성', '{"actionType":"visit","memo":"합성"}',
    '[]','photo-key-0001',path,'image/jpeg',10);
  replay := public.record_mobile_sales_photo_v1(company_id,lead_id,actor_id,'합성', '{"actionType":"visit","memo":"합성"}',
    '[]','photo-key-0001',path,'image/jpeg',10);
  if first_result->>'actionId' <> replay->>'actionId' or replay->>'replayed' <> 'true'
     or (select count(*) from public.lead_actions) <> 1 or (select count(*) from public.lead_action_photos) <> 1
  then raise exception 'retry created duplicate'; end if;
  begin
    perform public.record_mobile_sales_photo_v1(company_id,lead_id,actor_id,'합성', '{"actionType":"visit","memo":"합성"}',
      '[]','photo-key-0001',path||'changed','image/jpeg',10);
    raise exception 'expected replay conflict';
  exception when raise_exception then
    if sqlerrm <> 'sales_photo_idempotency_conflict' then raise; end if;
  end;
  begin
    perform public.record_mobile_sales_photo_v1(company_id,lead_id,actor_id,'합성', '{"actionType":"visit","memo":"합성"}',
      '[]','photo-key-0002',path,'image/jpeg',10);
    raise exception 'expected unique path conflict';
  exception when unique_violation then null; end;
  if (select count(*) from public.lead_actions) <> 1 then raise exception 'conflict retained action'; end if;
  begin
    perform public.record_mobile_sales_photo_v1('00000000-0000-0000-0000-0000000000c2',lead_id,actor_id,'합성',
      '{"actionType":"visit","memo":"합성"}','[]','photo-key-0003',path,'image/jpeg',10);
    raise exception 'expected company rejection';
  exception when raise_exception then
    if sqlerrm not in ('sales_photo_invalid','actor_not_company_member') then raise; end if;
  end;
  if (select count(*) from public.lead_actions) <> 1 then raise exception 'company rejection retained action'; end if;
  first_result := public.record_mobile_sales_photo_v1(company_id,lead_id,actor_id,'합성', '{"actionType":"visit","memo":"품목 합성"}',
    '[{"itemName":"합성 품목"}]','photo-key-0004',
    '00000000-0000-0000-0000-0000000000c1/field-records/other/0.jpg','image/jpeg',10);
  if first_result->>'offerId' is null or (select count(*) from public.sales_offers) <> 1
     or (select count(*) from public.lead_action_photos) <> 2 then raise exception 'offer and photo were not atomic'; end if;
end $test$;
\ir 20261221-cx-s1-sales-photo.down.sql
