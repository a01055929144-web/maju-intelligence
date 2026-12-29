# 운영 DB 적용 기록 — 20261229-jungang-duplicate-products-cleanup.sql

- 승인 문구: `fcmdvveqmcgtioelzqun 운영 DB에 20261229-jungang-duplicate-products-cleanup.sql 적용 승인` (2026-12-29 18:13 KST, 대표)
- PR: #2584 · sha256 앞 16자 669f508f18f49a8d · 원인 수정 #2583
- 사전 확인(적용 직전): 대상 229개 · 매입 이력 0 · 매입 저장 배치 0 · 주문·단가표·재고·약정 0(17:4x 확인)
- 적용: 2026-12-29 18:1x KST, 단일 트랜잭션(lock_timeout 3s) + 같은 트랜잭션에 admin_audit_logs `db_data_change_applied`
- 읽기 검증: 중앙식자재 상품 4,279 → 4,050(마스터만) · source=supplier 0 · 백업 상품 229 · 백업 매입처 연결 906 · 백업 표 RLS·anon 조회 불가 · 감사 1
- 되돌리기: docs/sql-drafts/20261229-jungang-duplicate-products-cleanup.down.sql (백업 표에서 같은 id로 복원)
- 다음: #2583 배포 뒤 매입 10→11→12월 다시 업로드. 백업 표는 1주 뒤 삭제 승인 요청
