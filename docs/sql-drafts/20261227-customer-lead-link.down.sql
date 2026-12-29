-- 20261227-customer-lead-link.sql 되돌리기: 만든 리드는 지우고(그 뒤 영업 기록이 붙은 리드는 남기고 연결만 풂), 연결한 리드는 이전 값으로.
begin;
set local lock_timeout = '5s';
delete from public.lead_actions a using public.customer_lead_link_log_20261227 g
 where a.company_id = g.company_id and a.lead_id = g.lead_id and a.action_type in ('customer_link', 'customer_link_review') and a.actor_name = '시스템';
-- customer_link_review는 이 초안만 남기는 종류다.
delete from public.lead_actions where action_type = 'customer_link_review' and actor_name = '시스템';
delete from public.business_permit_leads b using public.customer_lead_link_log_20261227 g
 where g.created_lead and b.company_id = g.company_id and b.id = g.lead_id
   and not exists (select 1 from public.lead_actions a where a.company_id = b.company_id and a.lead_id = b.id)
   and not exists (select 1 from public.delivery_route_stops s where s.company_id = b.company_id and s.lead_id = b.id);
update public.business_permit_leads b set matched_customer_id = null, matched_customer_at = null, matched_customer_method = null, matched_customer_confidence = null
  from public.customer_lead_link_log_20261227 g where g.created_lead and b.company_id = g.company_id and b.id = g.lead_id;
update public.business_permit_leads b set
  status = g.previous->>'status', representative_name = g.previous->>'representative_name', owner_mobile_phone = g.previous->>'owner_mobile_phone',
  business_number = g.previous->>'business_number', phone = g.previous->>'phone', store_phone = g.previous->>'store_phone',
  matched_customer_id = (g.previous->>'matched_customer_id')::uuid, matched_customer_at = (g.previous->>'matched_customer_at')::timestamptz,
  matched_customer_method = g.previous->>'matched_customer_method', matched_customer_confidence = (g.previous->>'matched_customer_confidence')::int
  from public.customer_lead_link_log_20261227 g where not g.created_lead and b.company_id = g.company_id and b.id = g.lead_id;
drop function if exists public.link_customer_lead_v1(uuid, uuid);
update public.business_permit_leads set matched_customer_method = null where matched_customer_method = 'customer_link';
alter table public.business_permit_leads drop constraint if exists business_permit_leads_match_method_check;
alter table public.business_permit_leads add constraint business_permit_leads_match_method_check check (
  matched_customer_method is null or matched_customer_method = any (array['business_number','name_address','manual','conversion','store_signup']));
drop table if exists public.customer_lead_link_log_20261227;
commit;
