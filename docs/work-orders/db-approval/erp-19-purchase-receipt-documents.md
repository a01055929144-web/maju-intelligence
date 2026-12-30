# 운영 DB 적용 기록 — ERP-19 매입 업로드 → 매입 전표(입고)

- 승인: 대표 2026-12-30 17:48 KST `fcmdvveqmcgtioelzqun 운영 DB에 20261230-erp-19-purchase-receipt-documents.sql 적용 승인`
- 적용: 2026-12-30 17:5x KST, 관제탑(Claude Code), 단일 트랜잭션(lock_timeout 5s, statement_timeout 60s)
- 적용 전 확인: 운영 `record_purchase_document_costs` 정의 md5 `0af49aa9bdf3004847514f3d5216b5d5` = down 파일 복구 본문 md5(초안 작성 뒤 변경 없음). 함수 이름 중복 없음.
- 내용(파일 그대로, 주석만 생략): 인덱스 2개 · `record_purchase_document_costs` 가드 1줄 · `post_purchase_receipt_documents` 신설(service_role 전용).
- 파일에 없던 감사 기록 1행을 같은 트랜잭션에 추가: `admin_audit_logs` action `db_migration_applied`(file·functions·indexes).
- 읽기 검증: security definer · anon/authenticated 실행 불가 · service_role 실행 가능 · 가드 반영 · 인덱스 2개 · 감사 1건 · 매입 전표 0건(데이터 변경 없음).
- 실제 전표 생성은 Node 호출(기능 플래그 `PURCHASE_DOCUMENTS_COMPANY_IDS` 기본 OFF)로만.
