# R23 — #1515 웹 푸시 SQL 적용 준비 / 00 독립 검토 요청

**상태: 검토 요청 자료이며 운영 적용 승인이 아니다. 운영 DB·키·플래그·배포 변경 없음.** SQL 원문은 수정하지 않았다. Supabase 스킬로 RLS/ACL·고정 search_path·down 경계를 읽기 대조했다.

## 고정 원문

병합 #1515 `7ba039232a31ca3f7dcd919d6bda44cf7e459cf7`. main `05d49ae3c3589862c9bc2485d04fb2193bc1e233`의 아래 세 git blob이 병합 당시와 바이트 단위로 일치한다. SHA-256은 **git blob의 UTF-8/LF 원문** 기준이다. Windows 작업트리의 CRLF 또는 PowerShell UTF-16 리다이렉션 파일의 해시와 혼용하지 않는다. 실행 직전 같은 원문 바이트로 해시를 다시 확인하고 다르면 중단한다.

| 파일 (`docs/sql-drafts/`) | 바이트 | SHA-256 |
|---|---:|---|
| `2026-11-30-R22b-order-web-push.sql` | 3949 | `1a70138f6a79116b3c74485e0c7abaa2bf7bf0ac2544ccc4cd665e239cb1116d` |
| `2026-11-30-R22b-order-web-push.down.sql` | 604 | `8321018752f9aeeaca10d6d84d5adb71c70aa0bd5785baed9444c926a4e4b3bf` |
| `2026-11-30-R22b-order-web-push.pg17.test.sql` | 4227 | `12105cf4d3a043fad26765e6e4a9271cda5133c69e6e5fddeb380e32da53b26d` |

## 00 검토 대상과 효과

- 신규 테이블 `order_push_subscriptions`, `order_push_deliveries`, 신규 함수 `queue_order_web_push_v1()`, `claim_order_web_push_v1(uuid)`, 기존 `store_order_change_events`에 AFTER INSERT 트리거 1개. 기존 주문·가격·전표 행을 갱신/삭제하거나 기존 주문 핵심 함수를 교체하지 않는다. 기존 이벤트 소급 적재도 없다.
- RLS 양쪽 ON, public/anon/authenticated 테이블 권한과 함수 EXECUTE 회수, 테이블 CRUD와 claim 실행은 service_role만. queue 함수는 트리거 호출용이다. 고정 search_path. 회사별 구독·주문 복합 FK, 구독/이벤트 유일성. 입력 이벤트의 회사 일관성은 기존 CX-157 이벤트 생성 계약에 의존하므로 00이 그 경계도 확인한다.
- 적용 즉시 새 created/reopened 이벤트에 트리거가 실행된다. **SQL 자체는 기능 allowlist를 검사하지 않는다.** 구독이 있으면 큐가 생기므로 “플래그 OFF라 DB 영향 없음”이라고 판단하면 안 된다. API/발송기는 회사 플래그를 확인한다. 기존 이벤트에 대한 트리거 충돌과 INSERT 실패가 주문 트랜잭션에 미치는 영향도 검토한다.
- claim은 회사별 최대20건, SKIP LOCKED, 60초 임대, 최대5회. 운영 대기열 처리량·재시도 실행 주체는 미확정이다.
- down은 구독 또는 배달 이력이 하나라도 있으면 예외로 중단한다. sender/구독 UI를 먼저 중지하고 보존 정책을 승인받아야 한다. **운영 행을 지워 down을 강제로 통과시키지 않는다.** 자동 롤백 또는 down 실행 승인은 이 자료에 포함하지 않는다.
- **00 검토에서 확인한 down 동시성 제한:** EXISTS 검사 전에 쓰기 차단 잠금이 없어 검사 뒤 다른 트랜잭션의 INSERT가 커밋되면 DROP이 새 행까지 삭제할 수 있다. sender/UI 중지만으로 진행 중 writer 0을 보장하지 않는다. 향후 down 승인 전 모든 writer의 완전 정지·드레인 근거 또는 검사 전 잠금과 2세션 회귀가 필요하다. 현재 단일 세션 시험은 이 경쟁을 검증하지 않았다. SQL 원문은 바꾸지 않고 down을 이번 승인 범위 밖으로 유지한다.

## 이미 실행한 검증과 한계

동일 원문, head `092832c10a9c5326b448bd8e388ddc47b2a1d032`의 [전용 CI 46381263234](https://github.com/a01055929144-web/maju-intelligence/actions/runs/46381263234)에서 pg17 job `141720665081` success를 재확인했다. `postgres:17-alpine`, 격리 DB, `psql --set=ON_ERROR_STOP=1 --file=2026-11-30-R22b-order-web-push.pg17.test.sql`로 up·역할/회사 격리·created/reopened 큐·임대/재시도·기존 주문 불변·down 거부/합성 정리 후 down을 검증했다. 실제 운영 구조를 연결한 시험이나 다중 세션 동시성 부하 시험은 아니다.

같은 run의 PC1440/390 설정·worker 및 F3 합성 4건도 success. [전체 CI 46381263231](https://github.com/a01055929144-web/maju-intelligence/actions/runs/46381263231), [Stage A 46381263074](https://github.com/a01055929144-web/maju-intelligence/actions/runs/46381263074)가 병합 근거다. 원문 변경이 없어 이미 통과한 PG17을 반복 실행하지 않았다. 이번 준비 문서는 코드·SQL 변경이 없다.

현재 main 소스에서 `dispatchOrderPush` 주문 성공 후 연결, 주문 상세 자동 열기, 공유 기기 로그아웃/계정 전환 구독 해제, 적체/재시도 실행 주체는 별도 선행으로 유지한다. 실제 Android/iPhone 30초 수신·클릭 시험도 미실시. **SQL 준비 완료와 기능 ON 가능 판정을 분리한다.** 상세는 기존 `2026-11-30-09-order-web-push-handoff.md` 참조.

## 요청할 대표 승인 문구 (아직 승인받지 않음)

> 운영 프로젝트 `fcmdvveqmcgtioelzqun`에 PR #1515의 `docs/sql-drafts/2026-11-30-R22b-order-web-push.sql` (SHA-256 `1a70138f6a79116b3c74485e0c7abaa2bf7bf0ac2544ccc4cd665e239cb1116d`)만 관제탑이 1회 적용하는 것을 승인합니다. 00 독립 검토 통과, 다른 운영 잠금 0건, 적용 전 원문 해시·선행 객체·권한·기존 행 지문 확인이 조건이며 다르면 중단합니다. 기존 주문·가격·전표 행 수정, down 실행, 키 등록, 기능 ON·실제 푸시 발송·배포는 승인 범위가 아닙니다.

관제탑 적용 전 읽기 확인: source event `id/company_id/order_id/revision/kind`, `companies(id)`와 `store_orders(company_id,id)` 키, 동일 신규 객체/트리거 부재, 원본 주문/가격/전표 지문. 구조·잠금·권한이 예상과 다르면 적용하지 않는다. 승인 후 1회 실행 결과와 새 객체/RLS/ACL·기존 행 지문 불변을 같은 적용 기록에 남긴다. 이 준비 단계에서는 운영 카탈로그나 실데이터를 조회하지 않았다.

## 관제탑에 전달할 00 독립 검토 요청

00 독립 검토 [완료 댓글](https://github.com/a01055929144-web/maju-intelligence/pull/1531#issuecomment-7275245315): 고정 해시 3개·권한·회사 경계와 up만 1회라는 승인 범위가 일치한다. 위 down 경쟁 제한을 문서에 반영했다. 검토는 운영 적용 승인이 아니다. 구독 현황 0과 선행 구조·권한을 적용 전 확인해야 하며, SQL 트리거는 회사 allowlist와 무관하게 모든 회사의 해당 이벤트에 실행된다. 큐 오류는 원본 주문 트랜잭션도 실패시킬 수 있다.

00방에 위 세 고정 해시와 #1515 PG17 근거를 기준으로 선행 CX-157 이벤트 스키마, 트리거의 원본 주문 실패 영향, 회사 격리/ACL, 임대 claim, down의 보존 조건을 독립 검토하도록 배정 요청. 결과는 승인 가능/수정 필요와 정확한 객체로 남겨 주세요. **검토 전/대표 승인 전 SQL 실행 금지**, 기능 활성화는 미완료 선행 해결 후 별도 승인입니다.
