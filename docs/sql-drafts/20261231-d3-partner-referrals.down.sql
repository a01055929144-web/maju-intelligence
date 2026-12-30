-- D4 must be rolled back first. Preserve consent and refusal records.
begin;
drop function if exists public.update_partner_referral(uuid,uuid,uuid,timestamptz,text,timestamptz,text);
drop function if exists public.request_partner_referral(uuid,uuid,uuid,text,text,text,text,boolean,text,uuid);
do $$ begin
  if to_regclass('public.partner_referrals') is not null then
    if exists (select 1 from public.partner_referrals) then
      raise exception 'partner referrals exist: disable access and preserve records';
    end if;
    drop table public.partner_referrals;
  end if;
end $$;
commit;
