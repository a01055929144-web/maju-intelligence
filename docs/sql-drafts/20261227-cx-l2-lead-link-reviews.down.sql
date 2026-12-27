begin;
set local lock_timeout='5s';
drop function if exists public.resolve_lead_link_review_v1(uuid,uuid,uuid,uuid,text);
drop function if exists public.list_lead_link_reviews_v1(uuid);
notify pgrst,'reload schema';
commit;
