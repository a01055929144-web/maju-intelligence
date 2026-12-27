# 2026-12-28 운영 DB 적용 — 20261228-store-account-profile-ensure.sql

- 승인 문구(대표, 00:48 KST): `fcmdvveqmcgtioelzqun 운영 DB에 20261228-store-account-profile-ensure.sql 적용 승인`
- 파일: `docs/sql-drafts/20261228-store-account-profile-ensure.sql` (sha256 앞 16자리 `140e37250cf91569`, PR #2376)
- 원인: 공개 QR 개업 준비 가입 매장에 store_profile이 없어 배송 정보 저장("매장 정보를 찾지 못했습니다")·고객사 매장 확인(store_profile_not_connected)이 막힘
- 1차 시도(00:48): Supabase 실행 확인 질문 무응답으로 시간 초과 → 읽기 확인 결과 미적용(함수·트리거 없음, 감사 0건)
- 2차 적용(00:57): 단일 트랜잭션, lock_timeout 3s / statement_timeout 20s, admin_audit_logs 같은 트랜잭션
- 읽기 검증: 함수·트리거 생성, 프로필 없는 매장 계정 0건, "테스트" 매장 프로필 연결·점주 1명 복사, anon 실행 권한 없음, 감사 기록 1건
- 되돌리기: `docs/sql-drafts/20261228-store-account-profile-ensure.down.sql` (트리거·함수만 제거, 만든 프로필 보존)
