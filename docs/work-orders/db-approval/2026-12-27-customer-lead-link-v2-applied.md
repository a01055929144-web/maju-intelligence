# 2026-12-27 운영 DB 적용 기록 — 거래처 값 우선 link_customer_lead_v2

- 승인: 대표 2026-12-27 18:41 KST "fcmdvveqmcgtioelzqun 운영 DB에 20261227-customer-lead-link-v2.sql 적용 승인"
- 적용: 관제탑(Claude Code) 18:4x KST, 단일 트랜잭션 · `lock_timeout 5s` · 대상 회사 제이에스리테일만(`maju.customer_lead_company`) · 같은 트랜잭션 감사(sha256 `551f5e6701478f3e`).
- 결과(읽기 검증): 감사 synced_changed 22 · created 0 · linked 0 · ambiguous 0. 연결 리드 22, "기존 거래처" 리드 20곳 카카오 링크 채움, 이전 값 `customer_lead_sync_log` 22행(RLS, anon 불가), 새 "확인 필요" 0.
- 되돌리기: `docs/sql-drafts/20261227-customer-lead-link-v2.down.sql`(가장 처음 남긴 이전 값으로 복원).
- 다음: 02방 CX-L1 호출 상수를 `link_customer_lead_v2`로(운영에 있음).
