# 카카오 가입 즉시 가격 공개(유통사별) — 운영 적용 기록

- 승인: 2027-01-01 18:33 KST 대표 "fcmdvveqmcgtioelzqun 운영 DB에 20270101-store-price-open-on-signup.sql 적용 승인"
- 적용: 2027-01-01 18:35 KST, 한 트랜잭션(lock_timeout 5s) · admin_audit_logs `store_price_open_on_signup_enabled` 1건
- 사전: 운영 되돌리는 시험 DRYRUN_OK(제이에스 매장 false→true, 중앙 true, 다른 회사 변화 0, anon 실행 f) · PG17 시험(tests/sql/store-price-open-on-signup.pg17.test.sql)
- 내용: `company_store_price_policy(company_id, open_on_signup)` 추가, `store_price_visible_v1` = 기존(사업자 확인 + 가격 공개 확인) **또는** 유통사 open_on_signup 켬 + 매장 active
- 켠 유통사: 제이에스리테일(04ebb7bb-…), 중앙식자재(b880a864-…)
- 읽기 검증: 사용 중 매장 2곳 가격 보임 true/true · 정책 2행 · anon 실행·표 조회 권한 없음
- 되돌리기: docs/sql-drafts/20270101-store-price-open-on-signup.down.sql(함수 원복 + 표 삭제)
