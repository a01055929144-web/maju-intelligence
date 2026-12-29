-- DRAFT ONLY. Run only after FIELD_CONTACT_V1 is OFF and contact writes have stopped.
begin;
set transaction isolation level read committed;
set local lock_timeout = '3s';
set local statement_timeout = '30s';
-- Drain in-flight writers before the guard; hold these locks through the DROP/COMMIT.
lock table public.field_records in share mode;
lock table public.field_record_photos in share mode;
lock table public.lead_contact_field_sources in share mode;
do $$ begin
  if exists (select 1 from public.field_record_photos where media_kind = 'business_card')
    or exists (select 1 from public.field_records where latitude is null or longitude is null or accuracy_m is null)
    or exists (select 1 from public.lead_contact_field_sources where captured_phone is not null) then
    raise exception 'field_contact_down_has_data';
  end if;
end $$;
drop function public.create_field_contact_v1(uuid,uuid,uuid,text,uuid,text,timestamptz,numeric,numeric,numeric,text,text,text,text[],timestamptz,jsonb);
alter table public.lead_contact_field_sources drop constraint lead_contact_field_sources_captured_phone_check;
alter table public.lead_contact_field_sources drop column captured_phone;
drop trigger field_record_photos_count_sync on public.field_record_photos;
create trigger field_record_photos_count_sync after insert or delete on public.field_record_photos
  for each row execute function public.field_record_photo_count_sync_v1();
alter table public.field_record_photos drop constraint field_record_photos_kind_size_check;
alter table public.field_record_photos drop constraint field_record_photos_media_kind_check;
alter table public.field_record_photos add constraint field_record_photos_media_kind_check check (media_kind in ('photo','video'));
alter table public.field_record_photos add constraint field_record_photos_check
  check ((media_kind = 'photo' and mime_type like 'image/%' and size_bytes <= 8388608 and duration_seconds is null)
      or (media_kind = 'video' and mime_type like 'video/%' and size_bytes <= 52428800
          and duration_seconds is not null and duration_seconds > 0 and duration_seconds <= 30));
alter table public.field_records alter column latitude set not null, alter column longitude set not null, alter column accuracy_m set not null;
commit;
