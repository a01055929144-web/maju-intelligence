-- DRAFT rollback: keep lead/action history; v1 is never replaced. Switch app v2 OFF before executing.
begin;
drop function public.finalize_store_signup_v2(uuid,uuid,text,text);
drop function public.signup_lead_road_v2(text);
drop function public.signup_lead_text_v2(text);
-- Retain replay/audit data deliberately; no signup, lead or action rows are deleted.
revoke insert on public.store_signup_lead_finalizations from service_role;
notify pgrst,'reload schema';
commit;
