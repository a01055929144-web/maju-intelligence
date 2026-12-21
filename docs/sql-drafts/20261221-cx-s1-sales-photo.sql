-- CX-S1 draft only. Apply only after separate production approval.
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

create table public.lead_action_photos (
  company_id uuid not null,
  lead_id uuid not null,
  action_id uuid not null,
  storage_path text not null,
  mime_type text not null check (mime_type in ('image/jpeg','image/png','image/webp')),
  size_bytes bigint not null check (size_bytes between 1 and 8388608),
  primary key (company_id, action_id),
  unique (company_id, storage_path),
  foreign key (company_id, lead_id, action_id)
    references public.lead_actions(company_id, lead_id, id) on delete cascade
);
alter table public.lead_action_photos enable row level security;
alter table public.lead_action_photos force row level security;
revoke all on public.lead_action_photos from public, anon, authenticated;
grant select, insert on public.lead_action_photos to service_role;

create function public.record_mobile_sales_photo_v1(
  p_company_id uuid, p_lead_id uuid, p_actor_user_id uuid, p_actor_name text,
  p_action jsonb, p_items jsonb, p_idempotency_key text, p_path text,
  p_mime_type text, p_size bigint
) returns jsonb language plpgsql security invoker set search_path = pg_catalog, pg_temp as $$
declare v_action_id uuid; v_offer_id uuid; v_result jsonb;
begin
  if p_idempotency_key is null or length(p_idempotency_key) < 8 or p_path is null
    or p_path not like p_company_id::text || '/field-records/%'
    or position('..' in p_path) > 0 then raise exception 'sales_photo_invalid'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_company_id::text || ':sales:' || p_idempotency_key, 0));
  if p_actor_user_id is null or not exists(select 1 from public.company_members
    where company_id=p_company_id and user_id=p_actor_user_id and status='active') then raise exception 'actor_not_company_member'; end if;
  if not exists(select 1 from public.business_permit_leads where company_id=p_company_id and id=p_lead_id) then raise exception 'lead_not_found'; end if;
  select id into v_action_id from public.lead_actions where company_id=p_company_id and lead_id=p_lead_id
    and metadata->>'structuredIdempotencyKey'=p_idempotency_key;
  if v_action_id is not null then
    select id into v_offer_id from public.sales_offers where company_id=p_company_id and lead_action_id=v_action_id;
    if not exists(select 1 from public.lead_action_photos where company_id=p_company_id and action_id=v_action_id and storage_path=p_path)
      then raise exception 'sales_photo_idempotency_conflict'; end if;
    return jsonb_build_object('actionId',v_action_id,'offerId',v_offer_id,'replayed',true);
  end if;
  if jsonb_typeof(p_items)='array' and jsonb_array_length(p_items)>0 then
    v_result := public.record_lead_sales_offer_atomic(p_company_id,p_lead_id,p_action,p_actor_user_id,p_actor_name,
      p_idempotency_key,p_action->>'memo',p_items);
    v_action_id := (v_result->>'actionId')::uuid; v_offer_id := (v_result->>'offerId')::uuid;
  else
    insert into public.lead_actions(company_id,lead_id,action_type,result,memo,actor_name,follow_up_at,collateral_types,metadata)
    values(p_company_id,p_lead_id,p_action->>'actionType',nullif(p_action->>'result',''),p_action->>'memo',
      p_actor_name,nullif(p_action->>'followUpAt','')::timestamptz,
      coalesce(array(select jsonb_array_elements_text(coalesce(p_action->'collateralTypes','[]'::jsonb))),'{}'::text[]),
      jsonb_build_object('structuredIdempotencyKey',p_idempotency_key)) returning id into v_action_id;
  end if;
  insert into public.lead_action_photos(company_id,lead_id,action_id,storage_path,mime_type,size_bytes)
    values(p_company_id,p_lead_id,v_action_id,p_path,p_mime_type,p_size);
  return jsonb_build_object('actionId',v_action_id,'offerId',v_offer_id,'replayed',false);
end $$;
revoke all on function public.record_mobile_sales_photo_v1(uuid,uuid,uuid,text,jsonb,jsonb,text,text,text,bigint) from public,anon,authenticated;
grant execute on function public.record_mobile_sales_photo_v1(uuid,uuid,uuid,text,jsonb,jsonb,text,text,text,bigint) to service_role;
commit;
