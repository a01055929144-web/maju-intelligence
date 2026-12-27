-- CX-M3: SELECT-only evidence pack. Never a migration or activation script.
-- Basis: main fe1c35be17045fa1881fcc792232f9c11250574b; existing CX-L4 Q1-Q5.
-- Not executed against live data by 09. Only the controller runs this after the representative's action.
-- Use an existing read-only connection. No BEGIN/SET/RPC/write calls are included.
-- psql quoted variables (all required; bind privately, never paste real values into public logs/PR):
-- company_id, document_id, version_id, inquiry_id, store_account_id, customer_id, lead_id, order_id (UUID)
-- from_kst, to_kst (ISO timestamps with explicit +09:00; half-open [from,to), at most 92 days).
-- Missing/wrong UUID or timestamp aborts with ON_ERROR_STOP=1 in the caller; no fallback company.
-- Select exact existing IDs from the approved private UI/API context; never create data to obtain them.
-- All result sets contain counts/status/booleans only. No names, phones, addresses, tokens or raw IDs.
-- Zero rows/count is not proof of successful action. Query 3 includes current/earlier state;
-- only *_in_window / recorded_in_window shows new evidence in the chosen interval.
-- Q1 proves publication existence, not /c/js routing, link expiry or browser/session success.
-- Q2 notification row != actual device receipt. Inquiry creation may succeed without notification.
-- Q4 all_orders includes cancelled orders (current signup badge); valid_orders uses funnel statuses.
-- Q5 counts are diagnostics, NOT buildLeadDropFunnel attribution/deduplication or sales totals.
-- If multiple real subjects overlap, do not infer the representative's action from time-only totals.

select
  :'from_kst'::timestamptz < :'to_kst'::timestamptz
    and :'to_kst'::timestamptz - :'from_kst'::timestamptz <= interval '92 days' 
    and :'from_kst' ~ '[+]09:00$' and :'to_kst' ~ '[+]09:00$' as valid_window;

-- Q1 지정 기존 발행본의 존재만. 문서 내용/공개 토큰은 출력하지 않음.
select count(*) as matching_publication
from public.pricing_document_versions
where company_id = :'company_id'::uuid and document_id = :'document_id'::uuid and id = :'version_id'::uuid
  and published_at < :'to_kst'::timestamptz
  and :'from_kst' ~ '[+]09:00$' and :'to_kst' ~ '[+]09:00$'
  and :'from_kst'::timestamptz < :'to_kst'::timestamptz and :'to_kst'::timestamptz - :'from_kst'::timestamptz <= interval '92 days';

-- Q2 문의 저장와 직원 알림은 별도 판정.
select count(*) as matching_inquiry, min(status) as status
from public.store_inquiries where company_id = :'company_id'::uuid and id = :'inquiry_id'::uuid
  and created_at >= :'from_kst'::timestamptz and created_at < :'to_kst'::timestamptz
  and :'from_kst' ~ '[+]09:00$' and :'to_kst' ~ '[+]09:00$'
  and :'from_kst'::timestamptz < :'to_kst'::timestamptz and :'to_kst'::timestamptz - :'from_kst'::timestamptz <= interval '92 days';

select count(*) as matching_staff_notification
from public.company_notifications
where company_id = :'company_id'::uuid and notification_type = 'store_inquiry'
  and after_values->>'inquiry_id' = cast(:'inquiry_id'::uuid as text)
  and created_at >= :'from_kst'::timestamptz and created_at < :'to_kst'::timestamptz
  and :'from_kst' ~ '[+]09:00$' and :'to_kst' ~ '[+]09:00$'
  and :'from_kst'::timestamptz < :'to_kst'::timestamptz and :'to_kst'::timestamptz - :'from_kst'::timestamptz <= interval '92 days';

select count(*) as matching_inquiry_action
from public.lead_actions
where company_id = :'company_id'::uuid and lead_id = :'lead_id'::uuid and action_type = 'qr_inquiry' and voided_at is null
  and created_at >= :'from_kst'::timestamptz and created_at < :'to_kst'::timestamptz
  and :'from_kst' ~ '[+]09:00$' and :'to_kst' ~ '[+]09:00$'
  and :'from_kst'::timestamptz < :'to_kst'::timestamptz and :'to_kst'::timestamptz - :'from_kst'::timestamptz <= interval '92 days';

-- Q3 같은 회사 매장/점주·가입 연결 결과. 이름/전화/주소/후보 ID를 출력하지 않음.
select count(*) as active_store
from public.store_accounts
where company_id = :'company_id'::uuid and id = :'store_account_id'::uuid and customer_id = :'customer_id'::uuid and status = 'active'
  and :'from_kst' ~ '[+]09:00$' and :'to_kst' ~ '[+]09:00$'
  and :'from_kst'::timestamptz < :'to_kst'::timestamptz and :'to_kst'::timestamptz - :'from_kst'::timestamptz <= interval '92 days';

select count(*) as active_kakao_owners
from public.store_account_members m join public.app_users u on u.id = m.auth_user_id
where m.company_id = :'company_id'::uuid and m.store_account_id = :'store_account_id'::uuid
  and m.role = 'owner' and m.status = 'active' and u.status = 'active' and u.kakao_user_id is not null
  and :'from_kst' ~ '[+]09:00$' and :'to_kst' ~ '[+]09:00$'
  and :'from_kst'::timestamptz < :'to_kst'::timestamptz and :'to_kst'::timestamptz - :'from_kst'::timestamptz <= interval '92 days';

select result->>'match' as match_state, result->>'method' as method,
  (created_at >= :'from_kst'::timestamptz and created_at < :'to_kst'::timestamptz) as recorded_in_window
from public.store_signup_lead_finalizations
where company_id = :'company_id'::uuid and store_account_id = :'store_account_id'::uuid
  and :'from_kst' ~ '[+]09:00$' and :'to_kst' ~ '[+]09:00$'
  and :'from_kst'::timestamptz < :'to_kst'::timestamptz and :'to_kst'::timestamptz - :'from_kst'::timestamptz <= interval '92 days';

select count(*) as signup_actions_total,
  count(*) filter (where created_at >= :'from_kst'::timestamptz and created_at < :'to_kst'::timestamptz) as signup_actions_in_window
from public.lead_actions
where company_id = :'company_id'::uuid and lead_id = :'lead_id'::uuid and action_type = 'store_signup' and voided_at is null
  and :'from_kst' ~ '[+]09:00$' and :'to_kst' ~ '[+]09:00$'
  and :'from_kst'::timestamptz < :'to_kst'::timestamptz and :'to_kst'::timestamptz - :'from_kst'::timestamptz <= interval '92 days';

select count(*) as matched_customer
from public.business_permit_leads
where company_id = :'company_id'::uuid and id = :'lead_id'::uuid and matched_customer_id = :'customer_id'::uuid and merged_into_lead_id is null
  and :'from_kst' ~ '[+]09:00$' and :'to_kst' ~ '[+]09:00$'
  and :'from_kst'::timestamptz < :'to_kst'::timestamptz and :'to_kst'::timestamptz - :'from_kst'::timestamptz <= interval '92 days';

-- Q4 동일 주문 대조. 금액·주소·명세·ID 원문은 출력하지 않음.
select count(*) as matching_order, min(status) as status, max(revision) as revision
from public.store_orders
where company_id = :'company_id'::uuid and customer_id = :'customer_id'::uuid and store_account_id = :'store_account_id'::uuid and id = :'order_id'::uuid
  and submitted_at >= :'from_kst'::timestamptz and submitted_at < :'to_kst'::timestamptz
  and :'from_kst' ~ '[+]09:00$' and :'to_kst' ~ '[+]09:00$'
  and :'from_kst'::timestamptz < :'to_kst'::timestamptz and :'to_kst'::timestamptz - :'from_kst'::timestamptz <= interval '92 days';

select count(*) as all_orders, count(*) filter (where status in ('submitted','received','in_delivery','delivered')) as valid_orders,
  count(*) filter (where submitted_at >= :'from_kst'::timestamptz and submitted_at < :'to_kst'::timestamptz) as submitted_in_window
from public.store_orders where company_id = :'company_id'::uuid and customer_id = :'customer_id'::uuid
  and :'from_kst' ~ '[+]09:00$' and :'to_kst' ~ '[+]09:00$'
  and :'from_kst'::timestamptz < :'to_kst'::timestamptz and :'to_kst'::timestamptz - :'from_kst'::timestamptz <= interval '92 days';

-- Q5 한 리드의 집계 전제만 확인. L3 집계 API의 대체가 아님.
select count(*) as completed_sales_stops_before_end,
  count(*) filter (where completed_at >= :'from_kst'::timestamptz) as completed_sales_stops_in_window
from public.delivery_route_stops
where company_id = :'company_id'::uuid and lead_id = :'lead_id'::uuid and stop_type = 'sales' and status = 'completed'
  and completed_at < :'to_kst'::timestamptz
  and :'from_kst' ~ '[+]09:00$' and :'to_kst' ~ '[+]09:00$'
  and :'from_kst'::timestamptz < :'to_kst'::timestamptz and :'to_kst'::timestamptz - :'from_kst'::timestamptz <= interval '92 days';

select action_type, count(*) as rows
from public.lead_actions
where company_id = :'company_id'::uuid and lead_id = :'lead_id'::uuid and action_type in ('qr_inquiry','store_signup') and voided_at is null
  and created_at >= :'from_kst'::timestamptz and created_at < :'to_kst'::timestamptz
  and :'from_kst' ~ '[+]09:00$' and :'to_kst' ~ '[+]09:00$'
  and :'from_kst'::timestamptz < :'to_kst'::timestamptz and :'to_kst'::timestamptz - :'from_kst'::timestamptz <= interval '92 days'
group by action_type;
