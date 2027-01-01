# OPS-34b 마감 뒤 출고 준비 알림 (12/31)

- 승인 문구: `fcmdvveqmcgtioelzqun 운영 DB에 20261230-ops-34b-order-cutoff.sql 적용 승인` (12/31 03:24)
- 사전 시험: 12/31 02시 운영 롤백 시험(한 DO 블록 + 예외로 되돌림) — 표 2개·함수 생성, 중앙식자재로 함수 1회 실행 통과
- 적용: 12/31 03:2x KST, 한 트랜잭션(lock_timeout 3s), 감사 기록 1건(`db_migration_applied`)
- 되돌리기: `docs/sql-drafts/20261230-ops-34b-order-cutoff.down.sql`

## 읽기 검증
| 항목 | 값 |
|---|---|
| 표 2개 RLS | 2/2 |
| 함수 `claim_order_cutoff_push_v1` | 있음 |
| anon 실행 / service_role 실행 | 불가 / 가능 |
| anon 표 읽기 | 불가 |
| 감사 기록 | 1 |

코드(#2734)는 운영에 이미 있음 — 함수가 생겼으므로 다음 마감부터 동작(출고 준비 스위치 켠 회사만).
