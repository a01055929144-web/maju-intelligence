# 운영 DB 적용 기록 — 20261229-jungang-pyeongtaek-territory.sql

- 승인 문구: `fcmdvveqmcgtioelzqun 운영 DB에 20261229-jungang-pyeongtaek-territory.sql 적용 승인` (2026-12-29 11:30 KST, 대표)
- PR: #2512 · sha256 앞 16자 794ffd7f74ae3c86
- 적용: 2026-12-29 11:3x KST, 단일 트랜잭션(lock_timeout 3s) + 같은 트랜잭션에 admin_audit_logs `db_data_change_applied`
- 사전 확인: 중앙식자재 권역 0 · 규칙 0 · 주문 설정 0 · 권역 연결 거래처 0
- 읽기 검증: 권역 1(평택시, 경기도 평택시) · 요일 {1..6}=월~토 · 주문 설정 1(후불, 마감 전날 23:59 — 제이에스 값 복사) · 거래처 연결 75/82 · 감사 1
- 연결 안 한 7곳: 평택 밖 주소(오산 4, 화성 1, 서울 용산 1, 전남 나주 1)
- 되돌리기: docs/sql-drafts/20261229-jungang-pyeongtaek-territory.down.sql
