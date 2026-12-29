# 2026-12-28 운영 DB 적용 — 20261228-store-catalog-page-first.sql (장애 수정)

- 승인 문구(대표, 03:50 KST): `fcmdvveqmcgtioelzqun 운영 DB에 20261228-store-catalog-page-first.sql 적용 승인`
- 파일: `docs/sql-drafts/20261228-store-catalog-page-first.sql` (sha256 앞 16자리 `dbc93c15c6323e2d`, PR #2381)
- 장애: 03:43 매장 `/store` Vercel 10초 Runtime Timeout, Postgres statement timeout(8s) — store_member_catalog_v2가 활성 품목 전체(945)마다 가격 계산
- 적용(03:51): 단일 트랜잭션, lock_timeout 3s / statement_timeout 20s, admin_audit_logs 같은 트랜잭션
- 읽기 검증: 새 본문 반영, 권한 postgres·service_role 그대로, "테스트" 매장 1쪽 50건 8초 안 반환, 감사 기록 1건
- 되돌리기: `docs/sql-drafts/20261228-store-catalog-page-first.down.sql`
- 후속: received_document_price_candidates_v1를 품목마다 다시 부르는 구조(self_order_price_v2) 자체는 장바구니·주문 경로에도 있음 — 품목 수가 많은 주문에서 같은 문제 가능, Codex 09 점검 대상
