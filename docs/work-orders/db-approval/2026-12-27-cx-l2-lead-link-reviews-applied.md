# 2026-12-27 운영 DB 적용 기록 — CX-L2 연결 확인(list/resolve_lead_link_review_v1)

- 승인: 대표 2026-12-27 19:53 KST "fcmdvveqmcgtioelzqun 운영 DB에 20261227-cx-l2-lead-link-reviews.sql 적용 승인"
- 적용: 관제탑 19:5x KST, 단일 트랜잭션 · `lock_timeout 5s` · sha256 `26be63858df9476c` · 같은 트랜잭션 감사 1(원본에 없던 감사 줄만 덧붙임).
- 읽기 검증: 두 함수 생성, anon 실행 불가, 제이에스리테일 열린 연결 확인 0건.
- 설정: `FEATURE_LEAD_LINK_REVIEWS_COMPANY_IDS` = 제이에스리테일(다음 배포부터).
- 되돌리기: `docs/sql-drafts/20261227-cx-l2-lead-link-reviews.down.sql`.
