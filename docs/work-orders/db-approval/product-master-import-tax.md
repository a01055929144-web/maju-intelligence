# 운영 DB 적용 기록 — 20261222-product-master-import-tax.sql

- 승인 문구: `fcmdvveqmcgtioelzqun 운영 DB에 20261222-product-master-import-tax.sql 적용 승인` (2026-12-29 15:10 KST, 대표)
- PR: #2519 · sha256 앞 16자 dbce5f561588fbb7 · PG17 시험 CI 통과
- 적용: 2026-12-29 15:1x KST, 단일 트랜잭션(lock_timeout 3s, statement_timeout 30s) + 같은 트랜잭션에 admin_audit_logs `db_migration_applied`
- 내용: `apply_product_master`가 `taxType`(taxable/exempt)을 읽어 **과세 칸이 빈 상품만** 채움, 신규 상품에도 저장. `restore_product_master_import`는 이번에 채운 과세만 되돌림. 기존 호출(taxType 없음)과 호환
- 적용 전 대조: 운영 함수와 초안은 과세 관련 줄만 다름
- 읽기 검증: 두 함수에 과세 처리 있음 · anon 실행 불가 · service_role 실행 가능 · 감사 1
- 되돌리기: docs/sql-drafts/20261222-product-master-import-tax.down.sql (#2519)
