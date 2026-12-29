-- CX-N1 rollback. Refuse rollback while rows depend on the inquiry-only target.
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

do $$
begin
  if exists (
    select 1
    from public.company_notifications
    where store_account_id is null
      and order_id is null
      and customer_id is null
  ) then
    raise exception 'cx_n1_down_refused_targetless_notifications';
  end if;
end $$;

alter table public.company_notifications
  drop constraint company_notifications_check;

alter table public.company_notifications
  add constraint company_notifications_check check (
    store_account_id is not null
    or order_id is not null
    or customer_id is not null
  );

commit;
