-- CX-S2 rollback. Preserve configured rules and fail if any are present.
begin;
set local lock_timeout = '5s';

do $$
begin
  if to_regclass('public.company_recontact_rules') is not null then
    lock table public.company_recontact_rules in access exclusive mode;
    if exists (select 1 from public.company_recontact_rules) then
      raise exception 'company_recontact_rules_down_has_data';
    end if;
  end if;
end
$$;

drop table if exists public.company_recontact_rules;
commit;
