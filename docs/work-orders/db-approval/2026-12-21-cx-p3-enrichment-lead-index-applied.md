# 2026-12-21 운영 DB 적용 기록 — 리드 보강 대상 부분 인덱스 (CX-P3)

- 프로젝트: `fcmdvveqmcgtioelzqun` (운영)
- 승인: 대표 2026-12-21 18:06 KST — `fcmdvveqmcgtioelzqun 운영 DB에 20261221-cx-p3-enrichment-lead-index.sql 적용 승인`
- 적용: 2026-12-21 18:07 KST, 관제탑(Claude Code)
- 파일: `docs/sql-drafts/20261221-cx-p3-enrichment-lead-index.sql`, sha256 `1286eb5000d5396ec1c7f736b48040f5070e6f72c40f4f038cdc7410dc43d3e8`
- 방식:
  - `create index concurrently` 한 문장을 트랜잭션 밖에서 단독 실행했다(파일 지시대로).
  - 감사 기록은 이어서 따로 1줄 넣었다. concurrently는 트랜잭션 안에서 실행할 수 없기 때문이다.
  - 적용 직전에 인덱스가 없는 것을 확인했다.
- 표·함수·앱 조회는 바꾸지 않았다.
- down: `docs/sql-drafts/20261221-cx-p3-enrichment-lead-index.down.sql`(이 인덱스만 지움).

## 적용 뒤 읽기 확인
- `business_permit_leads_company_enrichment_date_idx`: `indisvalid`·`indisready` 참, 크기 208 kB.
- 감사 기록 1건.

## 효과 측정 (02방 + 관제탑)
- 기준(적용 전, `pg_stat_statements`): `list_leads_due_for_enrichment` 평균 3,255ms, 최대 7,415ms, 122회.
- 하루 뒤(12/22 18시쯤) 같은 쿼리로 평균을 다시 재서 현황판에 적는다. 통계 초기화는 하지 않았으므로 누적 평균의 변화로 본다.
