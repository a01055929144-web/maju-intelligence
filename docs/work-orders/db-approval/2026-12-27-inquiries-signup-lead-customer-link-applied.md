# 2026-12-27 운영 DB 적용 기록 — 문의 표 · 가입 매장→리드 v2 · 기존 거래처↔리드 연결

- 승인: 대표 2026-12-27 17:27 KST "fcmdvveqmcgtioelzqun 운영 DB에 2026-12-27-store-inquiries.sql, 20261227-cx-f3c-store-signup-lead.sql, 20261227-customer-lead-link.sql 적용 승인"
- 적용: 관제탑(Claude Code), 17:3x KST(06:00–07:30 밖), 파일마다 단일 트랜잭션 · `lock_timeout 5s` · 같은 트랜잭션 `admin_audit_logs`(db_migration_applied, sha256 앞 16자리).

| 순서 | 파일 | sha256(앞) | 결과(읽기 검증) |
|---|---|---|---|
| 1 | `docs/sql-drafts/2026-12-27-store-inquiries.sql` (CX-F2) | `9f99c60622e53443` | `store_inquiries` 생성, RLS 켜짐, anon select·RPC 실행 불가, 행 0, 감사 1. 원본에 없던 `lock_timeout`·감사 줄만 덧붙임 |
| 2 | `docs/sql-drafts/20261227-cx-f3c-store-signup-lead.sql` (CX-F3c) | `8ae785635eab01b6` | `finalize_store_signup_v2`·`signup_lead_text_v2`·`signup_lead_road_v2`·`store_signup_lead_finalizations`(RLS) 생성, anon 실행 불가, 정규화 확인('합성 이번 (본점)'→'합성이번', '…합성대로 22, 1층'→'합성대로:22'), 감사 1. 감사 줄만 덧붙임 |
| 3 | `docs/sql-drafts/20261227-customer-lead-link.sql` (CC-F8) | `959c49e85b693741` | 대표 회사만(`maju.customer_lead_company`). 감사: linked 1 · created 20 · ambiguous 0 · already 1. 거래처 22곳 **모두** 리드 연결, "기존 거래처" 상태 22, 새 리드 20곳 전부 좌표 있음, 다른 회사 0, 되돌리기 기록 21행(anon 불가) |

## 남은 일 (승인 범위 밖 — 대표 확인 필요)
- 11/10 가입 매장 1곳을 v2로 다시 마무리(리드에 "카카오 가입" 기록·배지): 관제탑 자동 실행이 막혀 대기.
- 운영 설정: `FEATURE_STORE_INQUIRY_COMPANY_IDS`·`FEATURE_STORE_SIGNUP_LEAD_V2_COMPANY_IDS`(대표 회사), 새 비밀값 `STORE_INQUIRY_RATE_LIMIT_SECRET`(32자 이상) — 대기.

## 되돌리기
- 각 파일의 `.down.sql`(3은 만든 리드 삭제·연결 리드 이전 값 복원, 그 뒤 영업 기록이 붙은 리드는 남기고 연결만 풂).
