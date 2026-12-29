# R26 O4 — 웹 푸시 SQL 재검토·발송 진입점

Ponytail: 기존 sender·회사 allowlist·CRON_SECRET 재사용. 새 의존성·운영 DB/설정/발송/배포 변경 없음.

## 00 독립 검토 요청 자료

main 기준 `8c20e362ef27a4334985db0712e020f76b0be2f3`에서 SQL 최종 변경은 #1515 `7ba039232a31ca3f7dcd919d6bda44cf7e459cf7`이다. #1531 자료와 세 git blob 원문(UTF-8/LF)이 모두 일치한다. 이번 PR은 SQL을 수정하지 않는다.

| docs/sql-drafts/ 파일 | 바이트 | SHA-256 |
|---|---:|---|
| 2026-11-30-R22b-order-web-push.sql | 3949 | 1a70138f6a79116b3c74485e0c7abaa2bf7bf0ac2544ccc4cd665e239cb1116d |
| 2026-11-30-R22b-order-web-push.down.sql | 604 | 8321018752f9aeeaca10d6d84d5adb71c70aa0bd5785baed9444c926a4e4b3bf |
| 2026-11-30-R22b-order-web-push.pg17.test.sql | 4227 | 12105cf4d3a043fad26765e6e4a9271cda5133c69e6e5fddeb380e32da53b26d |

기존 전용 [PG17 run 46381263234](https://github.com/a01055929144-web/maju-intelligence/actions/runs/46381263234) / job 141720665081은 같은 원문으로 성공했다. 회사 격리·RLS/ACL·created/reopened 큐·임대/재시도·기존 주문 불변·데이터 있는 down 거부·합성 정리 후 down을 다룬다. 새로운 PR head의 전용 PG17 결과는 PR 본문에 추가한다. 운영 DB나 실제 푸시 서비스에 연결한 증거가 아니다.

00 요청 범위: 현행 CX-157 이벤트와 #1572 N3의 생성 경계, 복합 회사/주문 FK, queue 트리거가 원래 주문 트랜잭션을 실패시킬 가능성, claim 20건/60초/최대5회·동시 claim, 회사 격리·권한과 up-only 적용 승인 가능 여부. 이전 [#1531 검토](https://github.com/a01055929144-web/maju-intelligence/pull/1531#issuecomment-7275245315)를 참조하되 R26 최신 선행과 다시 대조한다. 큐 SQL은 allowlist와 무관하게 새 이벤트에 실행된다. 기능 OFF를 SQL 영향 없음으로 해석하지 않는다.

**down은 이번 적용 승인 범위 밖이다.** EXISTS 검사 전에 쓰기를 막는 잠금이 없으므로 검사 뒤 INSERT가 커밋되는 경쟁은 기존 단일 세션 PG17로 검증되지 않았다. down을 승인하려면 별도 잠금·writer 드레인·두 연결 검증이 필요하다. 운영 행을 지워 통과시키지 않는다. up 적용도 00 검토·대표 승인·관제탑 잠금 이후 관제탑만 1회 실행한다.

00의 [12:1x 독립 검토](https://github.com/a01055929144-web/maju-intelligence/pull/1578#issuecomment-7299501354)는 head fc05811204e68fb6f7b6ae8e0cc5d8155029b7bd의 up 설치 한정 승인 문구 초안 준비를 확인했다. 운영 적용 승인은 아니며 down·키 등록·기능 ON·실발송·일정·배포·화면/API 검토는 포함하지 않는다. 이후 VAPID 이름 문서 보완은 SQL 원문과 승인 범위를 변경하지 않는다.

## 발송 코드와 격리 검증

- GET /api/cron/order-push: CRON_SECRET 필수·정확한 Bearer 인증, no-store, 실패는 일반화된 503. 외부 회사 파라미터로 대상을 정하지 않는다. 예외/기기 endpoint/VAPID 값/주문 정보를 로그나 응답에 내보내지 않는다.
- lib/order-push-cron.ts: 기존 FEATURE_ORDER_WEB_PUSH_COMPANY_IDS와 PRICING/STORE_ORDERING 확인. 기본 OFF. 대표 회사 한 개만 허용하고 잘못되거나 확장된 목록은 발송 전 중단한다. 기존 dispatchOrderPush를 한 번 호출하며 claim의 20건 제한·임대/재시도를 재사용한다. 새 반복 실행·무한 drain·새 큐/발송 라이브러리는 없다.
- tests/order-push-cron.test.ts: 합성 Bearer/회사만 사용, 실제 sender를 mock해 외부 발송 0. OFF/권한/회사 범위/숫자 집계/예외 비노출을 검사한다. 기존 SQL·sender 시험과 전용 PG17도 원격 CI에서 확인한다. 로컬 npm/test/tsc/lint/build 미실행(기존 지시).
- 기존 주문 핵심/주문 화면/#1572 SQL/서비스 워커/공유 설정 파일은 수정하지 않는다. 실제 VAPID 키는 대표가 직접 등록하며 생성/열람/출력/커밋하지 않는다.

## Hobby 무료의 실행 주기 막힘

대표가 현재 Vercel Hobby 무료 사용을 직접 확인했다. [Vercel 공식 Cron 제한](https://vercel.com/docs/schedules/cron-jobs/usage-and-pricing)은 Hobby 하루1회·시간대 내 최대59분 지연, Pro는 분 단위다. 분 단위 cron 표현식은 Hobby 배포를 실패시킨다. 또한 분 단위 Cron만으로 30초 실기기 수신을 보장할 수도 없다.

따라서 vercel.json 일정은 추가하지 않았다. 하루1회 작업을 빠른 주문 알림 완료로 대체하지 않는다. **R26 O4 전체 완료가 아니라 인증된 발송 진입점 준비**다. 무료·빠른 발송의 실제 실행 주체(예: 운영 주문 커밋 후 호출 + 별도 재시도 주체)는 관제탑/06방 소유 경계와 결정이 필요하다. 유료 전환·무료 조건 변경·주문 핵심 파일 수정·외부 스케줄러 도입을 임의로 하지 않는다.

남은 문턱: 00 최신 SQL 검토 → 대표 SQL 승인/관제탑 적용 → 무료 실행 주기 결정/연결 → 대표 VAPID 등록 → 대표 회사만 ON·실기기 수신/클릭·공유 기기 로그아웃 검증 → 관제탑 배포. 이번 작업에서 어느 운영 단계도 실행하지 않는다.
