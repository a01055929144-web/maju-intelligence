-- Disable sender/subscription UI first. Refuse to silently delete live subscriptions/history.
begin;
do $$ begin
  if exists(select 1 from public.order_push_subscriptions) or exists(select 1 from public.order_push_deliveries) then
    raise exception 'Archive push subscriptions and delivery history before rollback';
  end if;
end $$;
drop trigger queue_order_web_push_v1 on public.store_order_change_events;
drop function public.queue_order_web_push_v1();
drop function public.claim_order_web_push_v1(uuid);
drop table public.order_push_deliveries;
drop table public.order_push_subscriptions;
commit;
