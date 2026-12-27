\set ON_ERROR_STOP on
create extension if not exists pgcrypto;

create table public.admin_audit_logs (action text, target_type text, metadata jsonb);
create table public.company_notifications (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  notification_type text not null,
  store_account_id uuid,
  order_id uuid,
  customer_id uuid,
  after_values jsonb not null default '{}'::jsonb,
  idempotency_key text not null,
  constraint company_notifications_check check (
    store_account_id is not null or order_id is not null or customer_id is not null
  )
);

\ir 2026-12-27-cx-n1-store-inquiry-notification.sql

insert into public.company_notifications (
  company_id, notification_type, after_values, idempotency_key
) values (
  '00000000-0000-4000-8000-000000000001',
  'store_inquiry',
  '{"inquiry_id":"00000000-0000-4000-8000-000000000101"}',
  'store-inquiry:allowed'
);

do $$
begin
  assert (
    select count(*) = 1
    from public.company_notifications
    where notification_type = 'store_inquiry'
      and after_values ->> 'inquiry_id' = '00000000-0000-4000-8000-000000000101'
  ), 'store inquiry notification was not accepted';

  begin
    insert into public.company_notifications (
      company_id, notification_type, after_values, idempotency_key
    ) values (
      '00000000-0000-4000-8000-000000000001', 'store_inquiry', '{}', 'store-inquiry:missing'
    );
    raise exception 'store inquiry without inquiry_id was accepted';
  exception when check_violation then
    null;
  end;

  begin
    insert into public.company_notifications (
      company_id, notification_type, after_values, idempotency_key
    ) values (
      '00000000-0000-4000-8000-000000000001',
      'store_inquiry',
      '{"inquiry_id":""}',
      'store-inquiry:empty'
    );
    raise exception 'store inquiry with empty inquiry_id was accepted';
  exception when check_violation then
    null;
  end;

  begin
    insert into public.company_notifications (
      company_id, notification_type, after_values, idempotency_key
    ) values (
      '00000000-0000-4000-8000-000000000001',
      'new_order',
      '{"inquiry_id":"00000000-0000-4000-8000-000000000102"}',
      'other-type:targetless'
    );
    raise exception 'non-inquiry targetless notification was accepted';
  exception when check_violation then
    null;
  end;

  insert into public.company_notifications (
    company_id, notification_type, order_id, after_values, idempotency_key
  ) values (
    '00000000-0000-4000-8000-000000000001',
    'new_order',
    '00000000-0000-4000-8000-000000000201',
    '{}',
    'existing-target:preserved'
  );

  assert (
    select count(*) = 1
    from public.company_notifications
    where idempotency_key = 'existing-target:preserved'
  ), 'existing target contract changed';
end $$;

delete from public.company_notifications where notification_type = 'store_inquiry';
\ir 2026-12-27-cx-n1-store-inquiry-notification.down.sql

do $$
begin
  begin
    insert into public.company_notifications (
      company_id, notification_type, after_values, idempotency_key
    ) values (
      '00000000-0000-4000-8000-000000000001',
      'store_inquiry',
      '{"inquiry_id":"00000000-0000-4000-8000-000000000103"}',
      'store-inquiry:after-down'
    );
    raise exception 'down did not restore original target constraint';
  exception when check_violation then
    null;
  end;
end $$;

\echo 'CX-N1 store inquiry notification PG17 PASS (6 checks)'
