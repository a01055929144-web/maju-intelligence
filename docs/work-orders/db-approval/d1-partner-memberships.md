# R26 D1 제휴 참여 표 (12/31)

- 승인 문구: `fcmdvveqmcgtioelzqun 운영 DB에 20261231-d1-partner-memberships.sql 적용 승인` (12/31 11:01)
- 사전 시험: 12/31 10:4x 운영 롤백 시험 — 강남(제이에스)·평택(중앙) 등록, 같은 지역·분야 중복 거절, 시도 없는 "중구" 거절, 감사 2건 → 되돌림
- 적용: 12/31 11:0x KST, 한 트랜잭션(lock_timeout 3s), 감사 기록 1건
- 되돌리기: `docs/sql-drafts/20261231-d1-partner-memberships.down.sql`

## 읽기 검증
| 항목 | 값 |
|---|---|
| 표 2개 RLS | 2/2 |
| 부분 유일 인덱스(지역×분야 · 광고 전국) | 2/2 |
| 변경 이력 트리거 | 1 |
| anon 읽기 / service_role 쓰기 | 불가 / 가능 |
| 행 | 0 (등록은 관리자 화면에서, `PARTNER_NETWORK` 스위치 켠 뒤) |
| 감사 기록 | 1 |
