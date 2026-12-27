# 2026-12-28 운영 DB 적용 — 2026-12-27-cx-n1-store-inquiry-notification.sql

- 승인 문구(대표, 07:45 KST): `fcmdvveqmcgtioelzqun 운영 DB에 2026-12-27-cx-n1-store-inquiry-notification.sql 적용 승인`
- 파일: `docs/sql-drafts/2026-12-27-cx-n1-store-inquiry-notification.sql` (sha256 앞 16자리 `c2e474f66c311a1a`, #2372 + 감사 기록 #2383)
- 원인: 매장 문의 알림 저장이 `company_notifications_check`(매장·주문·거래처 id 중 하나 필수)로 400
- 적용(07:46): 단일 트랜잭션, lock_timeout 3s / statement_timeout 30s, admin_audit_logs 같은 트랜잭션, 운영 데이터 변경 금지 시간(06:00–07:30) 밖
- 읽기 검증: 새 제약 반영·검증됨(convalidated), 감사 기록 1건. 기존 문의 1건의 알림은 소급 생성하지 않음(새 문의부터 알림)
- 되돌리기: `docs/sql-drafts/2026-12-27-cx-n1-store-inquiry-notification.down.sql`
