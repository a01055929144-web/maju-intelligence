-- DRAFT ONLY. FIELD_CONTACT_V1 stays OFF until reviewed and applied separately.
-- Existing field record/photo tables and lead contact source table are reused.
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

-- Unknown GPS is an honest null; the API still blocks a measured outside position.
alter table public.field_records
  alter column latitude drop not null,
  alter column longitude drop not null,
  alter column accuracy_m drop not null;
-- A staff/keyman number must never be written into the owner's phone column.
alter table public.lead_contact_field_sources add column captured_phone text;
alter table public.lead_contact_field_sources add constraint lead_contact_field_sources_captured_phone_check
  check (captured_phone is null or captured_phone ~ '^010[0-9]{8}$');
alter table public.field_record_photos drop constraint if exists field_record_photos_media_kind_check;
alter table public.field_record_photos drop constraint if exists field_record_photos_check;
alter table public.field_record_photos add constraint field_record_photos_media_kind_check
  check (media_kind in ('photo', 'business_card', 'video'));
alter table public.field_record_photos add constraint field_record_photos_kind_size_check
  check (((media_kind in ('photo', 'business_card')) and mime_type like 'image/%' and size_bytes <= 8388608 and duration_seconds is null)
      or (media_kind = 'video' and mime_type like 'video/%' and size_bytes <= 52428800
          and duration_seconds is not null and duration_seconds > 0 and duration_seconds <= 30));
drop trigger field_record_photos_count_sync on public.field_record_photos;
create trigger field_record_photos_count_sync
  after insert or delete or update of media_kind on public.field_record_photos
  for each row execute function public.field_record_photo_count_sync_v1();

create function public.create_field_contact_v1(
  p_company_id uuid, p_actor_user_id uuid, p_actor_member_id uuid, p_actor_name text, p_lead_id uuid,
  p_idempotency_key text, p_captured_at timestamptz, p_latitude numeric, p_longitude numeric,
  p_accuracy_m numeric, p_memo text, p_phone text, p_person text, p_materials text[],
  p_follow_up_at timestamptz, p_media jsonb
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_record jsonb; v_id uuid; v_action public.lead_actions%rowtype; v_existing uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_company_id::text || ':field-contact:' || p_idempotency_key, 0));
  if p_person is null or p_person not in ('representative', 'keyman', 'staff', 'absent')
    or p_materials is null or not (p_materials <@ array['flyer','price_sheet','quote','sample','card']::text[])
    or cardinality(p_materials) <> (select count(distinct x) from unnest(p_materials) x)
    or (p_phone is not null and p_phone !~ '^010[0-9]{8}$')
    or p_media is null or jsonb_typeof(p_media) <> 'array' or jsonb_array_length(p_media) not between 1 and 2
    or p_media->0->>'kind' <> 'photo'
    or (jsonb_array_length(p_media) = 2 and p_media->1->>'kind' <> 'business_card') then
    raise exception 'field_contact_invalid';
  end if;
  select id into v_existing from public.field_records
    where company_id = p_company_id and idempotency_key = p_idempotency_key;
  if v_existing is not null then
    if not exists (select 1 from public.field_records where id = v_existing and actor_user_id = p_actor_user_id and lead_id = p_lead_id)
      then raise exception 'field_contact_key_conflict'; end if;
    select * into v_action from public.lead_actions
      where company_id = p_company_id and lead_id = p_lead_id
        and metadata->>'fieldRecordId' = v_existing::text and action_type = 'contact' limit 1;
    if v_action.id is null then raise exception 'field_contact_key_conflict'; end if;
    return jsonb_build_object('id', v_existing, 'followUpAt', v_action.follow_up_at, 'phoneLast4', v_action.metadata->>'phoneLast4', 'reused', true);
  end if;
  -- Existing RPC checks company membership, lead FK, media ownership and creates the field record + timeline in one transaction.
  select public.create_field_record_v1(
    p_company_id, p_actor_user_id, p_actor_member_id, 'visit', '{}'::text[], null, p_lead_id, null,
    p_latitude, p_longitude, p_accuracy_m, p_captured_at, p_memo, p_idempotency_key,
    (select jsonb_agg(jsonb_set(item, '{kind}', '"photo"'::jsonb) order by ord)
      from jsonb_array_elements(p_media) with ordinality as media(item, ord)), p_actor_name
  ) into v_record;
  v_id := (v_record->>'id')::uuid;
  if jsonb_array_length(p_media) = 2 then
    update public.field_record_photos set media_kind = 'business_card'
      where company_id = p_company_id and record_id = v_id and sort_order = 1;
  end if;
  update public.lead_actions set action_type = 'contact', result = '현장 컨택',
    collateral_types = p_materials, follow_up_at = p_follow_up_at,
    metadata = metadata || jsonb_build_object('metPerson', p_person, 'phoneLast4', right(coalesce(p_phone, ''), 4),
      'locationReviewNeeded', p_latitude is null or p_longitude is null or coalesce(p_accuracy_m > 200, true))
    where company_id = p_company_id and lead_id = p_lead_id and id = (v_record->>'leadActionId')::uuid
    returning * into v_action;
  if v_action.id is null then raise exception 'field_contact_action_missing'; end if;
  if p_phone is not null then
    insert into public.lead_contact_field_sources(company_id, lead_id, field_name, source_type, source_reference, captured_phone, recorded_by)
      values (p_company_id, p_lead_id, 'phone', 'manual', 'field_record:' || v_id::text, p_phone, p_actor_user_id);
  end if;
  return jsonb_build_object('id', v_id, 'followUpAt', p_follow_up_at, 'phoneLast4', right(coalesce(p_phone, ''), 4), 'reused', false);
end $$;
revoke all on function public.create_field_contact_v1(uuid,uuid,uuid,text,uuid,text,timestamptz,numeric,numeric,numeric,text,text,text,text[],timestamptz,jsonb) from public, anon, authenticated;
grant execute on function public.create_field_contact_v1(uuid,uuid,uuid,text,uuid,text,timestamptz,numeric,numeric,numeric,text,text,text,text[],timestamptz,jsonb) to service_role;
commit;
