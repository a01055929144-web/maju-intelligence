# R26 D4 귀속 정산 표 (12/31)

- 승인 문구: `fcmdvveqmcgtioelzqun 운영 DB에 20261231-d4-attributed-trades.sql 적용 승인` (12/31 13:45)
- 사전 시험(12/31 13:1x 운영 롤백): 강남 상담 1건 + 수금 1건 생성, 11/30 23:30 KST 수금 → 11월 정산, KST 날짜 불일치 차단, anon 읽기 불가, 감사 1 → 되돌림
- 적용: 12/31 13:4x KST, 한 트랜잭션(lock_timeout 3s), main 파일과 시험 본문 동일 확인
- 되돌리기: `docs/sql-drafts/20261231-d4-attributed-trades.down.sql`

| 항목 | 값 |
|---|---|
| RLS | 켜짐 |
| anon 읽기 / authenticated 쓰기 | 불가 / 불가 |
| service_role 쓰기 | 가능 |
| 월 인덱스 | 1 |
| 행 | 0 |
| 감사 기록 | 1 |

금액 기준: 정상 수금 공급가(부가세 제외) − 반품, 2%, 월 수동 승인. 자동 청구 없음.
