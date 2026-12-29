-- Draft only. No order/price changes. Requires CX-157 store_order_change_events.
begin;
create table public.order_push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id),
  user_id uuid not null,
  endpoint_hash text not null unique check (endpoint_hash ~ '^[0-9a-f]{64}$'),
  endpoint text not null check (length(endpoint) between 20 and 4096),
  p256dh text not null check (p256dh ~ '^[A-Za-z0-9_-]{87}$'),
  auth text not null check (auth ~ '^[A-Za-z0-9_-]{22}$'),
  enabled boolean not null default true,
  expires_at timestamptz,
  updated_at timestamptz not null default now(),
  unique(company_id,id),
  check (endpoint_hash = encode(sha256(convert_to(endpoint,'UTF8')),'hex'))
);
create index order_push_subscriptions_scope_idx on public.order_push_subscriptions(company_id,user_id) where enabled;
create table public.order_push_deliveries (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  subscription_id uuid not null,
  event_id uuid not null references public.store_order_change_events(id) on delete cascade,
  order_id uuid not null,
  revision integer not null,
  kind text not null check(kind in ('created','reopened')),
  attempts integer not null default 0 check(attempts between 0 and 5),
  claimed_until timestamptz,
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  unique(subscription_id,event_id),
  foreign key(company_id,subscription_id) references public.order_push_subscriptions(company_id,id) on delete cascade,
  foreign key(company_id,order_id) references public.store_orders(company_id,id) on delete cascade
);
create index order_push_deliveries_pending_idx on public.order_push_deliveries(company_id,created_at) where sent_at is null and attempts < 5;
alter table public.order_push_subscriptions enable row level security;
alter table public.order_push_deliveries enable row level security;
revoke all on public.order_push_subscriptions, public.order_push_deliveries from public,anon,authenticated;
grant select,insert,update,delete on public.order_push_subscriptions,public.order_push_deliveries to service_role;

create function public.queue_order_web_push_v1() returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
begin
  if new.kind in ('created','reopened') then
    insert into public.order_push_deliveries(company_id,subscription_id,event_id,order_id,revision,kind)
      select new.company_id,s.id,new.id,new.order_id,coalesce(new.revision,1),new.kind
      from public.order_push_subscriptions s
      where s.company_id=new.company_id and s.enabled and (s.expires_at is null or s.expires_at>now())
      on conflict(subscription_id,event_id) do nothing;
  end if;
  return new;
end $$;
revoke all on function public.queue_order_web_push_v1() from public,anon,authenticated;
create trigger queue_order_web_push_v1 after insert on public.store_order_change_events
  for each row execute function public.queue_order_web_push_v1();

create function public.claim_order_web_push_v1(p_company uuid)
returns setof public.order_push_deliveries language sql security definer set search_path=pg_catalog,public as $$
  update public.order_push_deliveries d set attempts=d.attempts+1,claimed_until=now()+interval '1 minute'
  where d.id in (select q.id from public.order_push_deliveries q
    join public.order_push_subscriptions s on s.company_id=q.company_id and s.id=q.subscription_id
    where q.company_id=p_company and q.sent_at is null and q.attempts<5
      and (q.claimed_until is null or q.claimed_until<now()) and s.enabled
      and (s.expires_at is null or s.expires_at>now())
    order by q.created_at limit 20 for update of q skip locked)
  returning d.*;
$$;
revoke all on function public.claim_order_web_push_v1(uuid) from public,anon,authenticated;
grant execute on function public.claim_order_web_push_v1(uuid) to service_role;
commit;
