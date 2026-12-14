-- 되돌리기: 보관해 둔 업종·카카오 값으로 리드를 되돌린 뒤 칸과 표를 지운다.
begin;
set local lock_timeout = '5s';
update public.business_permit_leads l
   set industry_primary = b.industry_primary,
       industry_tags = b.industry_tags,
       is_target_industry = b.is_target_industry,
       kakao_place_url = b.kakao_place_url,
       kakao_category_name = b.kakao_category_name
  from public.lead_industry_backup_20261215 b
 where b.lead_id = l.id and b.company_id = l.company_id;
drop table if exists public.lead_industry_backup_20261215;
alter table public.business_permit_leads drop column if exists kakao_industry_checked_at;
commit;
