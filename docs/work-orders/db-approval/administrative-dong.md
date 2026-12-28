# 운영 DB 적용 기록 — 20261229-administrative-dong.sql

- 승인 문구: `fcmdvveqmcgtioelzqun 운영 DB에 20261229-administrative-dong.sql 적용 승인` (2026-12-29 00:35 KST, 대표)
- PR: #2452 · 초안 sha256 앞 16자 269a2232a446f882
- 적용: 2026-12-29 00:3x KST, 단일 트랜잭션(lock_timeout 3s, statement_timeout 60s) + 같은 트랜잭션에 admin_audit_logs `db_migration_applied`
- 내용: `business_permit_leads`·`normalized_customers`·`store_profiles`에 `administrative_dong` text(2~60자 check) 칸, 리드·거래처 회사별 부분 색인 2개. 기존 행 값 변화 없음
- 읽기 검증: 칸 3 · 색인 2 · 감사 로그 1 · 채워진 값 0
- 되돌리기: docs/sql-drafts/20261229-administrative-dong.down.sql
- 값 채우기: 15분 cron `gov-backfill`의 `fillCompanyLeadDong`(좌표→카카오 행정동, 비어 있는 행만)
