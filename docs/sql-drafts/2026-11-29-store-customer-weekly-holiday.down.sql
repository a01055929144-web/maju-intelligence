-- R21 / CX-157 PR1 rollback. 고객별 휴무 데이터가 있으면 손실 방지를 위해 중단한다.

begin;

set local lock_timeout = '5s';
set local statement_timeout = '30s';

do $$
begin
  if exists (
    select 1
    from public.store_order_holidays
    where customer_id is not null
  ) then
    raise exception 'customer holidays exist; remove or migrate them before rollback';
  end if;
end
$$;

drop view if exists public.store_order_holiday_review_required_v1;
drop index if exists public.store_order_holidays_customer_weekly_uq;

alter table public.store_order_holidays
  drop constraint if exists store_order_holidays_customer_weekly_check,
  drop constraint if exists store_order_holidays_scope_check,
  drop constraint if exists store_order_holidays_creator_member_company_fk,
  drop constraint if exists store_order_holidays_customer_company_fk,
  drop column if exists created_at,
  drop column if exists created_by_user_id,
  drop column if exists created_by_member_id,
  drop column if exists customer_id;

commit;
