begin;
drop trigger membership_history on public.partner_memberships;
drop function public.audit_partner_membership();
drop table public.partner_membership_audit;
drop table public.partner_memberships;
commit;
