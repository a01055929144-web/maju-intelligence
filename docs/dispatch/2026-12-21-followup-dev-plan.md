# MAJU 후속 개발 문서 — 2026-12-21 (관제탑 → 코덱스)

대표 결정(12/21): **배포와 개발은 코덱스가 한다.** 관제탑(Claude Code)은 설계·검토·운영 DB 승인 절차·문서를 맡는다.

같이 볼 문서(main):
- `docs/dispatch/2026-12-21-codex-handoff.md`: 배포 10건, 작업 지시 상세
- `docs/dispatch/2026-12-21-dashboard-timeout-diagnosis.md`: 시간 초과 진단
- `docs/design/DESIGN_SYSTEM.md`, `docs/design/stitch/COMMON.md`, `AGENTS.md`

공통 규칙:
- 한 PR = 한 고객 행동이다. PR 본문 첫 줄은 `Ponytail: 사용함`이다.
- 새 기능은 기본 OFF + 대표 회사(제이에스리테일) allowlist로 켠다.
- 운영 DB 변경은 코덱스가 **초안 + down + PG17 시험까지만** 한다. 대표 승인과 적용은 관제탑이 한다.
- 화면은 공용 부품만 쓴다(`components/ui/*`, `CommonDataTable`, `PageHeader`, `StatusBadge`). 1440과 390 화면 근거를 남긴다.
- 실제 전화번호와 개인 데이터는 테스트·캡처·PR에 넣지 않는다.

---

## 1. 우선순위 한눈에

| 순위 | 작업 ID | 무엇 | 담당 방 | DB | 선행 |
| --- | --- | --- | --- | --- | --- |
| 1 | DEPLOY-1221 | 묶음 배포 10건(#2193·#2199·#2201·#2211·#2216·#2217·#2220·#2222·#2223·#2225) | 00 | 없음(이미 적용) | 대표 지시 |
| 2 | CX-P1 | 홈 리드 조회 가볍게(시간 초과 1순위 원인) | 02 또는 03 | 없음 | — |
| 3 | CX-S1 | 모바일 영업 기록 사진 1장 필수 + 전송 대기 | 05 | 없음 | — |
| 4 | CX-S2 | 회사 재연락 규칙(결과별 며칠 뒤 자동) | 05 | **필요** | — |
| 5 | CX-P2 | 홈 영업 기록 조회 범위 줄이기 | 02 또는 03 | 없음 | CX-P1 |
| 6 | CX-O1 | 주문 관리 `/orders` 스티치 반영(모양만) | 04 | 없음 | #2205·#2214 병합 |
| 7 | CX-P3 | 리드 보강 함수 느린 조회 재현·인덱스 후보 | 02 | 필요할 수 있음 | — |
| 8 | CX-M1 | 모바일 영업 홈 지도 중심(다음 방문지 경로 + 카드 하나) | 05 | 없음 | CX-S1 |
| 9 | CX-C1 | 영업 기록(CRM) 타임라인 스티치 반영 | 05 또는 01 | 없음 | — |
| 10 | 07 정리 | #2157 재정렬 후 병합, #2180 계속 여부 | 07 | 없음 | — |
| 계속 | 02 | `/api/leads/sales-route-plan` 10초 시간 초과(#2177·#2154) | 02 | — | — |

---

## 2. 작업 지시서

### DEPLOY-1221 [00] 묶음 배포
- 대상 10건은 모두 대표 회사에만 켜진다. 스위치 env는 이미 있다:
  - `FEATURE_STORE_HOME_V2_COMPANY_IDS`
  - `FEATURE_STORE_ORDER_BUNDLES_COMPANY_IDS`
  - `FEATURE_STORE_ORDER_RECIPES_COMPANY_IDS`
  - `MOBILE_SHELL_V2`(기존)
  - #2223(고객사 홈 모양 정리)만 모든 회사에 적용된다. 기능 변화는 없다.
- 운영 DB는 이미 적용됐다(내 묶음 11:24, 레시피 12:21). 배포에서 DB 작업은 없다.
- 순서: 현황판 잠금 → CI → 배포 → 스모크 → 기록(`docs/dispatch/board/2026-11-26-R19.md`).
- 스모크는 기존 목록에 아래를 더한다.
  - `/store?view=order|history|info`가 200이다.
  - `POST /api/storefront/bundles`와 `/api/storefront/recipes`를 로그인 없이 부르면 403이다.
  - 대표 회사 기사 화면 `/mobile/today`에 [사진 찍고 완료]가 보인다.
- 회귀가 생기면 직전 READY로 되돌리고 관제탑에 알린다.

### CX-P1 [02/03] 홈 리드 조회 가볍게 — P1
- **Problem**: `/dashboard`가 열릴 때마다 `listPermitLeads(limit 3000, select=*)`로 리드 3,000행을 모든 칸으로 받는다. 표는 30,741행, 66MB다. 무거운 조회와 겹치면 10초 시간 초과가 나고, 같은 시각의 다른 API도 같이 넘어진다.
- **Owner Domain**: analytics(홈 요약). Related: lead.
- **Files**: `lib/store.ts`(새 함수 추가만), `app/dashboard/page.tsx`(80~89줄 교체), `application/analytics/sales-home-summary.ts`(타입).
- **Do Not Touch**: 기존 `listPermitLeads`. 리드·지도 화면이 같이 쓴다.
- **Required**:
  - `listPermitLeadsForHomeSummary(companyId)`를 만든다. `buildSalesHomeSummary`가 쓰는 칸만 받는다: id, business_name, status, score_total, created_at, lead_period, phone, matched_customer_id, is_active, business_hour_intervals(실제 칸 이름은 확인).
  - 필터는 기존과 같게 둔다(제외·병합·기존 거래처·임시 영업 제외). count 조회는 하지 않는다.
- **Preserve**: 홈 숫자와 미리보기 3곳이 전과 같아야 한다.
- **Test**: 같은 리드 입력으로 바꾸기 전과 후 요약이 같다는 단위 테스트, `/dashboard` e2e 레이아웃.
- **Completion**: 배포 뒤 24시간 `Task timed out` 건수를 18건과 비교해 현황판에 적는다.

### CX-P2 [02/03] 홈 영업 기록 범위 — P2
- `listSalesContactLedger(companyId, 5000)` 대신 홈 전용 조회를 만든다. 최근 90일 기록 + 후속일이 오늘 이전·오늘인 기록만 받고, 필요한 칸만 받는다.
- 홈의 "다시 연락" 숫자가 같아야 한다(테스트).

### CX-P3 [02] 리드 보강 함수 — P2
- `list_leads_due_for_enrichment`가 평균 3.3초, 최대 7.4초로 DB 1위다.
- PG17 합성 데이터에서 `EXPLAIN (ANALYZE, BUFFERS)`로 재현하고 인덱스나 조건 후보를 낸다.
- 운영 DB 변경이 필요하면 `docs/sql-drafts/` 초안 + down + PG17을 만든 뒤 관제탑에 알린다.

### CX-S1 [05] 모바일 영업 기록 — 사진 1장 필수 + 전송 대기
- **대표 결정(12/21)**: 사진 1장이 있어야 영업 기록이 저장된다.
- **Owner Domain**: lead.
- **Files**: `components/mobile-sales-workspace.tsx`(저장 흐름 약 395~430줄), `app/mobile/field/contact-entry-panel.tsx`, `lib/offline-queue.ts`(재사용).
- **참고**: `components/mobile-delivery-proof-panel.tsx` 빠른 완료 흐름(카메라, 사진 필수, 오프라인 큐, 전송 대기 n건, [다시 보내기]). 이 파일은 읽기만 한다.
- **Required**:
  1. [사진 찍고 기록] 버튼 하나로 카메라를 열고, 사진이 붙으면 기록 시트를 연다(스티치 `mobile-sales/screen-record.html`).
  2. 사진이 0장이면 저장을 막는다.
  3. 업로드 실패나 오프라인이면 기록과 사진을 오프라인 큐에 넣는다. 멱등 키로 두 번 저장되지 않게 한다.
- **플래그**: `FEATURE_MOBILE_SALES_PHOTO_REQUIRED_COMPANY_IDS`.
- **Test**:
  - 단위: 사진 없이 저장하면 거절, 오프라인이면 큐에 들어감, 재전송 멱등
  - e2e 390: filechooser가 열리고 저장되며, 오프라인일 때 전송 대기가 보인다.

### CX-S2 [05] 회사 재연락 규칙 — DB 필요
- **대표 결정(12/21)**: 다시 연락할 날짜는 회사 규칙으로 자동으로 잡는다(예: 단가표 전달 → 7일). 예외는 [이번만 날짜 바꾸기]로만 바꾼다. 후속일 필수 입력은 없앤다.
- **Owner Domain**: organization. Related: lead.
- **DB 초안**: `company_recontact_rules(company_id, result_key, days 0~365, updated_at, pk(company_id,result_key))`, RLS 켬, 서버 전용.
  - 형식 참고: `docs/sql-drafts/20261221-store-order-bundles*.sql`, `tests/sql/store-order-bundles.pg17.test.sql`, `.github/workflows/store-order-bundles-pg17.yml`.
  - 초안 PR이 병합되면 관제탑에 알린다. 관제탑이 승인을 받아 적용한다.
- **화면**: 회사 설정 "영업 기준"에 결과별 일수를 둔다(빈칸이면 자동 없음). 기본 제안은 단가표 전달 7일, 상담함 3일, 부재 2일이다. 모바일 기록 시트에는 "다시 연락: 12/28(자동)"과 [이번만 날짜 바꾸기]를 둔다.
- **규칙**: `domains/lead/` 아래 순수 함수로 둔다(결과 → 일수 → KST 날짜). 자정 경계 테스트를 한다.
- **플래그**: `FEATURE_COMPANY_RECONTACT_RULES_COMPANY_IDS`.

### CX-O1 [04] 주문 관리 `/orders` — 모양만
- 시안: `docs/design/stitch/orders-manage/`, `docs/design/stitch/orders-detail/`.
- 상태 칩은 뜻을 고정한다. 행마다 주 버튼은 1개(청록)만 둔다. 긴 품목은 "첫 품목 + 외 n개"로 보이고 눌러서 펼친다. 공용 표와 머리를 쓴다.
- 참고 구현: `components/storefront/store-history-v2.tsx`(#2222).
- 선행: #2205·#2214를 먼저 병합한다. 기능·상태 전이·권한은 바꾸지 않는다.

### CX-M1 [05] 모바일 영업 홈 지도 중심 — CX-S1 뒤
- 시안: `docs/design/stitch/mobile-sales/screen.html`. 지도(내 위치 → 다음 방문지 경로선, 예상 시간·거리) + 카드 하나([전화][길안내][사진 찍고 기록]).
- 오늘 할 일(다시 연락·문자·DM)은 작은 3칸으로 줄인다. 하단 5칸 메뉴는 유지한다.
- 공용 `KakaoAddressMap`을 재사용하고, 새 지도 부품은 만들지 않는다.

### CX-C1 [05/01] 영업 기록(CRM) 타임라인
- 시안: `docs/design/stitch/` 아래 crm 관련 폴더(#2175 재작업본).
- 기능은 그대로 두고, 기록 카드·필터·상태색만 기준에 맞춘다.

### 07 정리
- #2157을 main 기준으로 다시 맞춘 뒤 병합한다. 새 화면(STORE_HOME_V2)은 #2222가, 기존 표(플래그 OFF 회사)는 #2157이 맡는다. 겹치는 곳은 `&& !homeV2` 한 줄이다.
- #2180(T7 매장 수령 확인)을 계속할지 현황판에 적는다.

---

## 3. 파일 담당 (겹침 방지)

- **관제탑 유지**:
  - `components/storefront/store-order-pos-grid.tsx`, `store-order-bundle-editor.tsx`, `store-order-recipes.tsx`, `store-history-v2.tsx`, `store-home-v2.tsx`
  - `domains/order/store-order-bundles.ts`, `store-order-recipes.ts`, `store-recent-order.ts`
  - `app/api/storefront/bundles`, `app/api/storefront/recipes`
- **공유 파일(한 번에 한 작업)**: `lib/store.ts`, 메뉴, 백엔드 계약, 중앙 체크리스트. 고치기 전에 현황판에 적는다.
- `components/storefront-workspace.tsx`는 잠금을 풀었다. 고치기 전에 열린 PR과 겹치는지 확인한다.

## 4. 관제탑이 할 일

- 코덱스 PR이 올라오면 디자인 기준·데이터 흐름·테넌트 분리를 검토한다.
- DB 초안(CX-S2, CX-P3)이 병합되면 대표 승인 문구를 받아 적용하고 `docs/work-orders/db-approval/`에 기록한다.
- 12/23 홍곱창 리허설 결과를 다음 지시서로 만든다.

## 5. 대표 결정 대기

- 시간 초과가 CX-P1·P2 뒤에도 남으면 Vercel 유료(Pro) 전환을 검토한다. 지금은 Hobby라서 함수 시간 10초 제한이 있고 로그는 1시간만 남는다.
- 제휴 광고 구좌(`STORE_PARTNER_ADS`)는 OFF를 유지한다. 켜는 시점은 대표가 정한다.
