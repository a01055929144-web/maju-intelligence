-- 20261227-customer-lead-link-v2.sql 되돌리기: 덮어쓴 리드는 가장 먼저 남긴 이전 값으로, v2가 만든 리드는(영업 기록·정류장 없으면) 지움.
begin;
set local lock_timeout = '5s';
with first_change as (
  select distinct on (company_id, lead_id) company_id, lead_id, previous from public.customer_lead_sync_log
   where not created_lead order by company_id, lead_id, id asc)
update public.business_permit_leads b set
  business_name = f.previous->>'business_name', business_number = f.previous->>'business_number', representative_name = f.previous->>'representative_name',
  address = f.previous->>'address', phone = f.previous->>'phone', owner_mobile_phone = f.previous->>'owner_mobile_phone', store_phone = f.previous->>'store_phone',
  latitude = (f.previous->>'latitude')::numeric, longitude = (f.previous->>'longitude')::numeric,
  kakao_place_url = f.previous->>'kakao_place_url', naver_place_url = f.previous->>'naver_place_url', industry_raw = f.previous->>'industry_raw',
  status = f.previous->>'status', matched_customer_id = (f.previous->>'matched_customer_id')::uuid,
  matched_customer_at = (f.previous->>'matched_customer_at')::timestamptz, matched_customer_method = f.previous->>'matched_customer_method',
  matched_customer_confidence = (f.previous->>'matched_customer_confidence')::int
  from first_change f where b.company_id = f.company_id and b.id = f.lead_id;
delete from public.lead_actions a using public.customer_lead_sync_log g
 where a.company_id = g.company_id and a.lead_id = g.lead_id and a.actor_name = '시스템'
   and a.action_type in ('customer_sync', 'customer_link', 'customer_link_review') and a.created_at >= g.synced_at;
delete from public.business_permit_leads b using public.customer_lead_sync_log g
 where g.created_lead and b.company_id = g.company_id and b.id = g.lead_id
   and not exists (select 1 from public.lead_actions a where a.company_id = b.company_id and a.lead_id = b.id)
   and not exists (select 1 from public.delivery_route_stops s where s.company_id = b.company_id and s.lead_id = b.id);
drop function if exists public.link_customer_lead_v2(uuid, uuid);
drop table if exists public.customer_lead_sync_log;
commit;
