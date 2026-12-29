-- CX-N1 DRAFT ONLY. Do not apply to production without explicit approval.
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

do $$
begin
  if to_regclass('public.company_notifications') is null then
    raise exception 'cx_n1_company_notifications_required';
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.company_notifications'::regclass
      and conname = 'company_notifications_check'
      and contype = 'c'
  ) then
    raise exception 'cx_n1_target_constraint_required';
  end if;
end $$;

alter table public.company_notifications
  drop constraint company_notifications_check;

alter table public.company_notifications
  add constraint company_notifications_check check (
    store_account_id is not null
    or order_id is not null
    or customer_id is not null
    or (
      notification_type = 'store_inquiry'
      and after_values ? 'inquiry_id'
      and nullif(btrim(after_values ->> 'inquiry_id'), '') is not null
    )
  );

insert into public.admin_audit_logs(action, target_type, metadata)
values ('db_migration_applied', 'sql_draft', jsonb_build_object('file', 'docs/sql-drafts/2026-12-27-cx-n1-store-inquiry-notification.sql'));

commit;
