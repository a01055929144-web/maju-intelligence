-- Draft only. Apply only after D1, D3, D4 and D5 approval.
begin;
set local lock_timeout = '5s';
set local statement_timeout='30s';
create view public.partner_settlement_review with (security_invoker=true) as
  select 'trade'::text kind,id,company_id,status,null::bigint cost_cap_won,null::text cost_bearer,null::text actor,null::text reason
    from public.attributed_trades
  union all
  select 'claim',id,company_id,status,cost_cap_won,cost_bearer,null,null from public.partner_promo_claims;

create function public.review_partner_settlement() returns trigger
language plpgsql security invoker set search_path=pg_catalog,public as $$
begin
  if new.id is distinct from old.id or new.kind is distinct from old.kind or new.company_id is distinct from old.company_id
    or nullif(trim(new.actor),'') is null or nullif(trim(new.reason),'') is null or length(new.reason)>200
    then raise exception 'invalid review'; end if;
  perform 1 from public.partner_memberships where company_id=old.company_id and status='active' for share;
  if not found then return null; end if;
  if old.kind='trade' and old.status='pending' and new.status in ('approved','excluded') then
    update public.attributed_trades t set status=new.status,
      approved_by=case when new.status='approved' then new.actor::uuid end,
      approved_at=case when new.status='approved' then clock_timestamp() end,
      exclude_reason=case when new.status='excluded' then trim(new.reason) end
    where t.id=old.id and t.company_id=old.company_id and t.status=old.status
      and exists(select 1 from public.partner_referrals r where r.id=t.referral_id and r.target_company_id=t.company_id
        and r.store_key=t.store_key and (r.relationship_ended_at is null or t.occurred_at<r.relationship_ended_at));
  elsif old.kind='claim' and ((old.status='pending' and new.status='approved')
      or (old.status='approved' and new.status='paid' and new.cost_cap_won=old.cost_cap_won and new.cost_bearer=old.cost_bearer)) then
    update public.partner_promo_claims c set status=new.status,cost_cap_won=new.cost_cap_won,cost_bearer=new.cost_bearer
    where c.id=old.id and c.company_id=old.company_id and c.status=old.status
      and c.cost_cap_won is not distinct from old.cost_cap_won and c.cost_bearer is not distinct from old.cost_bearer
      and exists(select 1 from public.partner_referrals r where r.id=c.referral_id and r.target_company_id=c.company_id and r.store_key=c.store_key);
  else
    raise exception 'invalid transition';
  end if;
  if not found then return null; end if;
  insert into public.admin_audit_logs(action,target_type,target_id,metadata)
    values('partner_settlement_review',old.kind,old.id,jsonb_build_object('actor',new.actor,'company_id',old.company_id,
      'before',to_jsonb(old),'after',to_jsonb(new),'reason',new.reason));
  return new;
end $$;
create trigger settlement_review instead of update on public.partner_settlement_review
  for each row execute function public.review_partner_settlement();
revoke all on public.partner_settlement_review from public,anon,authenticated;
revoke all on function public.review_partner_settlement() from public,anon,authenticated;
grant select,update on public.partner_settlement_review to service_role;
grant execute on function public.review_partner_settlement() to service_role;
insert into public.admin_audit_logs(action,target_type,target_id,metadata)
values ('db_migration_applied','view',null,jsonb_build_object('file','20270101-d4-review.sql'));
commit;
