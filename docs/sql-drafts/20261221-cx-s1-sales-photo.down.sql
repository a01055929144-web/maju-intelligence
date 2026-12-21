begin;
set local lock_timeout = '3s';
drop function if exists public.record_mobile_sales_photo_v1(uuid,uuid,uuid,text,jsonb,jsonb,text,text,text,bigint);
drop table if exists public.lead_action_photos;
commit;
