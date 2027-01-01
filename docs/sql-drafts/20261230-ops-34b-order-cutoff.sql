-- OPS-34b: 관제탑 검토 완료(12/31 02시 운영 롤백 시험 통과: 표 2개·함수 생성 + 중앙식자재로 함수 1회 실행 → 되돌림). 대표 승인 후 적용.
-- OPS-34b: review only. Separate service queue, no placeholder order or trigger.
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';
create table public.order_cutoff_summaries (
  company_id uuid not null references public.companies(id) on delete cascade,
  delivery_date date not null,
  cutoff_day date not null,
  received_count integer not null check (received_count between 0 and 1000),
  primary key(company_id,delivery_date),
  unique(company_id,cutoff_day)
);
create table public.order_cutoff_deliveries (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  delivery_date date not null,
  subscription_id uuid not null,
  user_id uuid not null,
  attempts smallint not null default 0 check(attempts between 0 and 5),
  claimed_until timestamptz,
  finished_at timestamptz,
  foreign key(company_id,delivery_date) references public.order_cutoff_summaries on delete cascade,
  foreign key(company_id,subscription_id) references public.order_push_subscriptions(company_id,id) on delete cascade,
  unique(company_id,delivery_date,subscription_id)
);
alter table public.order_cutoff_summaries enable row level security;
alter table public.order_cutoff_deliveries enable row level security;
revoke all on public.order_cutoff_summaries,public.order_cutoff_deliveries from public,anon,authenticated;
grant select on public.order_cutoff_deliveries to service_role;
grant update(finished_at,claimed_until) on public.order_cutoff_deliveries to service_role;

create function public.claim_order_cutoff_push_v1(p_company uuid,p_delivery date)
returns table(id uuid, company_id uuid, subscription_id uuid, user_id uuid, delivery_date date, cutoff_day date, received_count integer, attempts smallint)
language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare
  kst timestamp := statement_timestamp() at time zone 'Asia/Seoul';
  target_date date;
  total integer;
begin
  -- Snapshot and targets are one transaction. Zero is a terminal snapshot too.
  delete from public.order_cutoff_summaries x where x.company_id=p_company and x.delivery_date<kst::date-2;
  select kst::date+s.cutoff_days_before into target_date
  from public.store_order_settings s
  join public.company_profiles p on p.company_id=s.company_id
  where s.company_id=p_company and kst::time>=s.cutoff_time
    and kst::date+s.cutoff_days_before=p_delivery
    and extract(dow from kst::date+s.cutoff_days_before)::int=any(p.delivery_weekdays)
    and not exists (select 1 from public.order_cutoff_summaries x
      where x.company_id=p_company and x.cutoff_day=kst::date);
  if target_date is not null and not exists (
    select 1 from public.store_order_holidays h where h.company_id=p_company and h.territory_id is null
      and ((h.kind='weekly' and h.weekday=extract(dow from target_date))
        or (h.kind='fixed' and h.month=extract(month from target_date) and h.day=extract(day from target_date))
        or (h.kind='date' and h.holiday_date=target_date))
  ) then
    -- Same filters and ceiling as readOrderFulfillment. Never announce a partial list.
    insert into public.order_cutoff_summaries as snap(company_id,delivery_date,cutoff_day,received_count)
      select p_company,target_date,kst::date,count(*) from public.store_orders o
      where o.company_id=p_company and o.delivery_date=target_date and o.status='received'
      having count(*)<=1000
      on conflict do nothing returning snap.received_count into total;
    if total>0 then
      insert into public.order_cutoff_deliveries(company_id,delivery_date,subscription_id,user_id)
        select p_company,target_date,s.id,s.user_id from public.order_push_subscriptions s
        where s.company_id=p_company and s.enabled and (s.expires_at is null or s.expires_at>now());
    end if;
  end if;

  return query
  with pending as (
    select q.id,x.received_count,x.cutoff_day from public.order_cutoff_deliveries q
    join public.order_cutoff_summaries x on x.company_id=q.company_id and x.delivery_date=q.delivery_date
    where q.company_id=p_company and q.delivery_date=p_delivery and x.cutoff_day=kst::date and q.attempts<5 and q.finished_at is null
      and (q.claimed_until is null or q.claimed_until<=now())
    order by q.attempts,q.id limit 20 for update of q skip locked
  )
  update public.order_cutoff_deliveries d set attempts=d.attempts+1,claimed_until=now()+interval '2 minutes'
    from pending where d.id=pending.id
    returning d.id,d.company_id,d.subscription_id,d.user_id,d.delivery_date,pending.cutoff_day,pending.received_count,d.attempts;
end $$;
revoke all on function public.claim_order_cutoff_push_v1(uuid,date) from public,anon,authenticated;
grant execute on function public.claim_order_cutoff_push_v1(uuid,date) to service_role;
insert into public.admin_audit_logs (action, target_type, target_id, metadata)
values ('db_migration_applied', 'function', null, jsonb_build_object('file', '20261230-ops-34b-order-cutoff.sql', 'tables', jsonb_build_array('order_cutoff_summaries','order_cutoff_deliveries'), 'function', 'claim_order_cutoff_push_v1(uuid,date)'));
commit;
