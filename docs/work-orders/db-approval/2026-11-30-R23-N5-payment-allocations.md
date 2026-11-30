# R23 N5 — 전표별 입금 배분 표 SQL 승인 자료

- 상태: **초안 · DB-APPROVED 없음 · 운영 미적용 · 기능 OFF**
- 원인: [야간 점검](../../qa/2026-11-30-night-bug-sweep.md)의 N5. 병합된 #1535 매장 후결제 현황 읽기 경로가 운영에 없는 `business_document_payment_allocations`를 참조한다. 플래그가 OFF라 현재 사용자 영향은 없다.
- 재사용: 기존 CX-64 SQL이 필요한 표·색인·권한·down·PG17 시험을 이미 정의한다. N5 전용 중복 테이블은 만들지 않는다.

## 적용 원문과 해시

| 용도 | 파일 | SHA-256 |
| --- | --- | --- |
| up | [CX-64 원문](../../sql-drafts/2026-11-17-CX-64-document-cancellation-guards.sql) | `ec4cd39e81d4548215e6638ca50d96661522a9713f9cc9cb85f14835530a242f` |
| down | [CX-64 안전 down](../../sql-drafts/2026-11-17-CX-64-document-cancellation-guards.down.sql) | `f10115b79b862b35e356b2484a991d76810d7ea3b7d1065f9ed2b1ad6e939227` |
| 격리 PG17 | [CX-64 시험](../../sql-drafts/2026-11-17-CX-64-document-cancellation-guards.pg17.test.sql) | [PR #1544 CI](https://github.com/a01055929144-web/maju-intelligence/actions/runs/46417144146): CX-64·CX-69 단계 통과 |

원문은 배분 표와 회사·전표 색인, 복합 회사 FK, RLS와 service_role 전용 권한을 만든다. **전표 취소 방지 트리거도 함께 설치한다.** 이 부수 범위까지 승인 대상으로 명시한다. 기존 전표·원장 행과 기능 플래그는 변경하지 않는다.

## 적용 전 관문

1. 관제탑이 운영 프로젝트 `fcmdvveqmcgtioelzqun`에서 읽기 전용으로 `business_documents`, `partner_ledger_entries`의 복합 회사 키와 대상 표·트리거의 부재를 재확인한다. 이미 존재하거나 스키마가 다르면 중단한다.
2. 이 PR의 격리 PG17에서 up → 회사별 배분 읽기·타 회사 제외·잘못된 배분 거부 → 증거가 남은 down 거부 → 빈 표 down 통과를 확인한다. CI와 두 파일 해시가 위 값과 일치해야 한다.
3. 대표의 프로젝트·작업 ID·up 해시가 포함된 **명시적 운영 SQL 승인**을 받는다. 관제탑만 단독 운영 DB 잠금에서 up과 `admin_audit_logs` 기록을 한 트랜잭션으로 1회 적용하고, 적용 뒤 표·권한·트리거를 읽기로 검증한다.

승인 요청 문구(초안): `fcmdvveqmcgtioelzqun 운영 DB에 R23 N5/CX-64 전표별 입금 배분 표·취소 방지 SQL(up SHA-256 ec4cd39e81d4548215e6638ca50d96661522a9713f9cc9cb85f14835530a242f) 1회 적용 승인`

## 기능 개방과 복구

- 이 SQL만 적용해도 입금 배분 행은 생기지 않는다. CX-69 입금 배분 쓰기 경로의 별도 승인·적용·검증 전에는 주문이 계속 결제 대기로 표시된다.
- `FEATURE_STORE_PAYMENT_STATUS`와 회사 ID 허용 목록은 계속 **OFF/빈 값**이다. 실제 돈 기능 ON과 운영 배포는 별도 대표 승인·관제탑 검증 후 진행한다.
- down은 배분 행이 1건이라도 있으면 거부한다. 행을 지워 복구하지 않는다. 기능을 먼저 OFF로 돌리고 실제 증거와 CX-69 의존성을 검토한 뒤 별도 복구 승인을 받는다.

## 적용 기록

| 항목 | 상태 |
| --- | --- |
| 대표 승인 원문·시각 | 대기 |
| 운영 잠금·적용자·시각 | 미실행 |
| `admin_audit_logs` ID | 없음 |
| 적용 뒤 읽기 검증 | 미실행 |
