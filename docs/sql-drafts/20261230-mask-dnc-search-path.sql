-- 12/30 관제탑: Supabase 보안 점검 경고 "Function Search Path Mutable"(public.mask_dnc_value) 해소.
-- 함수 본문·결과는 그대로, 실행 시 이름 찾는 경로만 고정한다(pg_catalog 기본 함수만 사용).
-- Draft only; do not run without DB approval.
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

alter function public.mask_dnc_value(text, text) set search_path = pg_catalog, public;

insert into public.admin_audit_logs (action, target_type, target_id, metadata)
values ('db_migration_applied', 'function', null,
        jsonb_build_object('file', '20261230-mask-dnc-search-path.sql', 'function', 'public.mask_dnc_value(text, text)', 'change', 'set search_path = pg_catalog, public'));

commit;
