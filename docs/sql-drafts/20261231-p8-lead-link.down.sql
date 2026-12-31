begin;
drop function if exists public.list_lead_link_reviews_v2(uuid);
drop function if exists public.resolve_lead_link_review_batch_v1(uuid,uuid,uuid[],uuid[],uuid,text);
commit;
