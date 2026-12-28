# DB 적용 기록 — 20261228-company-feature-profiles.sql

- 대상: 운영 fcmdvveqmcgtioelzqun
- 승인: 2026-12-28 17:48 KST 대표 "fcmdvveqmcgtioelzqun 운영 DB에 20261228-company-feature-profiles.sql 적용 승인"
- 초안 sha256 앞 16자: 941029518e2779aa · PR #2419 · PG17 워크플로 통과(company-feature-profiles-pg17)
- 적용: 2026-12-28 17:5x KST, 단일 트랜잭션(lock_timeout 3s, statement_timeout 20s) + 같은 트랜잭션에 admin_audit_logs `db_migration_applied`
- 내용: 새 표 `company_feature_profiles` 1개(기존 행 변화 없음), 기준 회사 1곳 유일 인덱스, RLS 켬·정책 없음, anon/authenticated 권한 회수
- 읽기 검증: 표 있음 · RLS true · anon select false · 행 0 · 감사 로그 1건
- 되돌리기: docs/sql-drafts/20261228-company-feature-profiles.down.sql (표 삭제, 환경값 스위치는 그대로라 기존 회사 동작 변화 없음)
- 데이터 입력(기준 회사 지정·회사별 묶음)은 이 적용에 포함하지 않음 — 관리자 화면 [기능 범위]에서 대표가 직접
