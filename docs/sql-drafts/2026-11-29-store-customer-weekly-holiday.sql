-- R21 / CX-157 PR1: 매장별 주간 휴무 저장과 기존 주문의 확인 필요 조회.
-- 초안 전용. 운영 적용은 별도 승인 후 진행한다.

begin;

set local lock_timeout = '5s';
set local statement_timeout = '30s';

alter table public.store_order_holidays
  add column if not exists customer_id uuid,
  add column if not exists created_by_member_id uuid,
  add column if not exists created_by_user_id uuid,
  add column if not exists created_at timestamptz not null default clock_timestamp();

alter table public.store_order_holidays
  add constraint store_order_holidays_customer_company_fk
    foreign key (company_id, customer_id)
    references public.normalized_customers(company_id, id),
  add constraint store_order_holidays_creator_member_company_fk
    foreign key (company_id, created_by_member_id)
    references public.store_account_members(company_id, id),
  add constraint store_order_holidays_scope_check
    check (customer_id is null or territory_id is null),
  add constraint store_order_holidays_customer_weekly_check
    check (
      customer_id is null
      or (
        kind = 'weekly'
        and source = 'manual'
        and num_nonnulls(created_by_member_id, created_by_user_id) = 1
      )
    );

comment on column public.store_order_holidays.created_by_user_id is
  '회사 사용자 actor UUID. auth 사용자 삭제 뒤에도 감사 식별자를 보존하므로 FK를 두지 않는다.';

create unique index store_order_holidays_customer_weekly_uq
  on public.store_order_holidays(company_id, customer_id, weekday)
  where customer_id is not null and kind = 'weekly';

create or replace view public.store_order_holiday_review_required_v1
with (security_invoker = true)
as
select
  o.company_id,
  o.id as order_id,
  o.customer_id,
  o.delivery_date,
  h.id as holiday_id,
  case
    when h.customer_id is not null then 'customer'
    when h.territory_id is not null then 'territory'
    else 'company'
  end as holiday_scope
from public.store_orders o
join public.normalized_customers c
  on c.company_id = o.company_id
 and c.id = o.customer_id
join public.store_order_holidays h
  on h.company_id = o.company_id
 and (h.customer_id = o.customer_id or (h.customer_id is null and (h.territory_id is null or h.territory_id = c.delivery_territory_id)))
 and (
   (h.kind = 'weekly' and h.weekday = extract(dow from o.delivery_date)::smallint)
   or (h.kind = 'fixed' and h.month = extract(month from o.delivery_date)::smallint and h.day = extract(day from o.delivery_date)::smallint)
   or (h.kind = 'date' and h.holiday_date = o.delivery_date)
 )
where o.status in ('submitted', 'received', 'in_delivery');

revoke all on public.store_order_holiday_review_required_v1 from public, anon, authenticated;
grant select on public.store_order_holiday_review_required_v1 to service_role;

commit;
