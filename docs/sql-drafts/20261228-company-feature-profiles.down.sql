-- down: 20261228-company-feature-profiles.sql. 표만 지운다(환경값 스위치는 그대로라 기존 회사 동작 변화 없음).
begin;
set local lock_timeout = '3s';
drop table if exists public.company_feature_profiles;
commit;
