# 2026-12-27 운영 DB 적용 기록 — 공개 링크 최신판 개통 요청(prepare_public_store_owner_activation_v1 본문)

- 장애: 21:01 대표 "단가표 QR 가입이 안 돼"(개통 요청을 확인하지 못했습니다). Supabase rpc 400 ×2(12:01Z).
- 승인: 대표 21:23 KST "fcmdvveqmcgtioelzqun 운영 DB에 20261227-public-onboarding-latest-version.sql 적용 승인"
- 적용: 관제탑 21:2x, 단일 트랜잭션 · `lock_timeout 5s` · sha256 `afaa54ad41bff6ac` · 같은 트랜잭션 감사 1.
- 읽기 검증: 새 규칙 들어감, 제이에스리테일 공개 링크(처음 판 기한 11/30) + 최신판 v10(기한 12/31) 조합이 검사 통과(1), 활성 매장 0(대표가 테스트 매장 홍곱창 탈퇴).
- 되돌리기: `docs/sql-drafts/20261227-public-onboarding-latest-version.down.sql`(운영 원래 본문).
