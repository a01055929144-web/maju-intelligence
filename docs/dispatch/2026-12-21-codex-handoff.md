# 2026-12-21 관제탑 → 코덱스 인계 (배포 · 남은 스티치 반영)

대표 결정(12/21 14:51): **배포와 남은 개발은 코덱스가 한다.** 관제탑(Claude Code)은 설계·검토·DB 승인 절차·문서를 맡는다.
공통 규칙: `AGENTS.md`, `docs/design/DESIGN_SYSTEM.md`, `docs/design/stitch/COMMON.md`. 한 PR = 한 고객 행동. PR 본문 첫 줄 `Ponytail: 사용함`. 새 기능은 기본 OFF + 대표 회사 allowlist.

---

## 0. [00 배포방] 묶음 배포 — main 기준, 대표 지시가 있을 때

### 대상: 2026-12-21 main에 병합된 10건 (모두 대표 회사에만 켜짐)
| PR | 내용 | 켜는 스위치 |
| --- | --- | --- |
| #2193 | 매장 홈 v2 | `FEATURE_STORE_HOME_V2_COMPANY_IDS` (있음) |
| #2199 | 매장 주문 1차 | 〃 |
| #2201 | 터치 주문 격자·주문판·장바구니 비우기·최근 주문 뱃지 | 〃 |
| #2211 | 최근 수량 넣기·주문판 스테퍼·단가 끄기 | 〃 |
| #2216 | 내 묶음·위치 편집 | `FEATURE_STORE_ORDER_BUNDLES_COMPANY_IDS` (있음) |
| #2217 | 매장 정보 PC 2단 | `FEATURE_STORE_HOME_V2_COMPANY_IDS` |
| #2220 | 레시피 | `FEATURE_STORE_ORDER_RECIPES_COMPANY_IDS` (있음) |
| #2222 | 매장 주문 내역 v2 | `FEATURE_STORE_HOME_V2_COMPANY_IDS` |
| #2223 | 고객사 홈 디자인 정리(그림자 제거·공용 버튼) | 스위치 없음 — 모든 회사, 기능 변화 없음 |
| #2225 | 기사 [사진 찍고 완료] 하나 | `MOBILE_SHELL_V2` 켜진 회사 |

- 운영 DB는 이미 적용됨(12/21, 기록 `docs/work-orders/db-approval/2026-12-21-store-order-{bundles,recipes}-applied.md`). 배포에서 DB 작업 없음.

### 배포 순서
현황판 잠금 → CI 확인 → 배포 → 스모크 → 기록(`docs/dispatch/board/2026-11-26-R19.md`).

### 스모크 (기존 목록 + 추가)
- 기존 목록: `/login` `/dashboard` `/leads` `/revenue/pricing/*` `/revenue/products` `/store`
- 추가:
  - `/store?view=order`, `/store?view=history`, `/store?view=info`가 200이고 화면이 열리는지
  - `POST /api/storefront/bundles`, `POST /api/storefront/recipes`(로그인 없음, 같은 출처)가 **403**인지
  - `/mobile/today`(대표 회사 기사 계정)에 [사진 찍고 완료] 버튼이 보이는지
- 회귀가 있으면 직전 READY로 되돌리고 관제탑에 알린다.

### 배포 뒤 대표 확인 순서 (12/23 홍곱창 리허설)
1. 매장 계정으로 로그인한다.
2. 주문 화면에서 [카테고리 | 레시피 | 내 묶음] 탭을 확인한다.
3. 내 묶음을 만들고, 주문판에 숫자를 입력한 뒤 접수한다.
4. 주문 내역에서 "외 n개"를 펼치고 배송 현황을 확인한다.
5. 기사 화면에서 [사진 찍고 완료]를 누른다.

---

## 1. [05 현장·영업방] CX-S1 모바일 영업 기록 — 사진 1장 필수 + 전송 대기

- **대표 결정(12/21)**: 영업 기록도 사진 1장이 있어야 저장된다. 기사 배송 완료와 같은 원칙이다.
- **Owner Domain**: lead(영업 기록). Related: organization(회사 설정 — CX-S2).
- **Objective**: `/mobile/sales` 기록 저장 때 사진 1장 이상을 필수로 한다. 신호가 없거나 업로드에 실패해도 기록은 잃지 않는다. "전송 대기"로 보관했다가 신호가 잡히면 자동으로 다시 보내고, [다시 보내기]로 손으로도 보낼 수 있다.
- **Files**:
  - `components/mobile-sales-workspace.tsx`(저장 흐름 약 395~430줄)
  - `app/mobile/field/contact-entry-panel.tsx`
  - `lib/offline-queue.ts`(기존 큐 재사용)
  - 사진 업로드 API(기존 `lead_actions` 첨부 경로가 있으면 그것, 없으면 관제탑과 먼저 맞춤)
- **참고 구현**: `components/mobile-delivery-proof-panel.tsx`의 quickComplete 흐름. `capture="environment"`, 사진 없으면 저장 막기, `enqueueOfflineRequest`, 전송 대기 n건과 [다시 보내기].
- **Do Not Touch**:
  - `components/mobile-delivery-proof-panel.tsx`(기사 쪽, 읽기만)
  - 매장 화면 파일들(`components/storefront/*`)
- **Required Changes**:
  1. [사진 찍고 기록] 주 버튼 하나. 카메라를 열고, 사진이 붙으면 기록 시트를 연다(스티치 `docs/design/stitch/mobile-sales/screen-record.html`).
  2. 사진 0장이면 저장 버튼을 막고 "사진 1장을 찍어 주세요"를 띄운다.
  3. 업로드 실패 또는 오프라인이면 기록과 사진을 오프라인 큐에 넣는다. 화면에 "전송 대기 n건"과 [다시 보내기]를 보인다. 같은 기록이 두 번 저장되지 않게 멱등 키를 쓴다.
- **Preserve**: 기존 결과 선택, 전달 자료, 구조화 기록(`structured-field-records`) 경로, 후속일 저장.
- **플래그**: `FEATURE_MOBILE_SALES_PHOTO_REQUIRED_COMPANY_IDS`(기본 OFF, 대표 회사만).
- **Test**:
  - 단위: 사진 없으면 저장 거절, 오프라인이면 큐에 들어가는지, 재전송 멱등
  - e2e 390: 카메라 열림(filechooser), 사진 첨부 뒤 저장, 오프라인 저장 뒤 전송 대기 표시
- **Completion**: CI 초록, 390 화면 근거, 플래그 OFF 회사는 기존과 같음.

---

## 2. [05 또는 03 설정방] CX-S2 회사 재연락 규칙 — 결과별 며칠 뒤 자동

- **대표 결정(12/21)**: 다시 연락 날짜는 영업자가 고르지 않고, 회사가 정한 규칙대로 자동으로 잡는다. 예: 단가표 전달 → 7일 뒤 재방문 알림. 예외일 때만 [이번만 날짜 바꾸기]를 쓴다.
- **Owner Domain**: organization(회사 설정). Related: lead.
- **Objective**: 회사 설정에 "영업 기준 > 결과별 재연락 일수"를 두고, 영업 기록을 저장할 때 `followUpAt`을 자동으로 채운다.
- **DB(운영 변경 — 승인 필요)**:
  1. `docs/sql-drafts/2026122x-company-recontact-rules.sql` 초안, `.down.sql`, `tests/sql/…pg17.test.sql`, 전용 워크플로를 만든다(형식은 `20261221-store-order-bundles*.sql` 참고).
  2. 권장 모양: `company_recontact_rules(company_id, result_key, days int 0~365, updated_at, pk(company_id,result_key))`. RLS 켜고 서버 전용.
  3. 초안 PR을 병합한 뒤 **관제탑에 알리면 관제탑이 대표 승인 문구를 받아 적용**한다. 코덱스는 운영 DB에 직접 적용하지 않는다.
- **Files**:
  - 회사 설정 화면(`app/dashboard/settings/company` 또는 영업 기준 섹션)
  - `components/mobile-sales-workspace.tsx`(저장 시 규칙 적용)
  - `domains/lead/` 아래 순수 규칙 함수(결과 → 일수 → 날짜, KST)
- **Required Changes**:
  1. 설정 화면에서 결과별 일수를 입력한다. 비우면 그 결과는 자동 재연락이 없다.
  2. 모바일 기록 시트에서 "다시 연락: 12/28(자동)"을 보여 주고, [이번만 날짜 바꾸기]로만 바꾼다. 후속일 필수 입력은 없앤다.
  3. 기본값 제안: 단가표 전달 7일, 상담함 3일, 부재 2일. 대표가 바꿀 수 있다.
- **플래그**: `FEATURE_COMPANY_RECONTACT_RULES_COMPANY_IDS`(기본 OFF).
- **Test**: 날짜 계산 단위 테스트(KST 자정 경계), 설정 저장·읽기, 플래그 OFF 회사는 기존 후속일 선택 그대로.

---

## 3. [04 주문방] CX-O1 주문 관리 `/orders` 스티치 반영 — #2205 병합 뒤

- **시안**: `docs/design/stitch/orders-manage/`, `docs/design/stitch/orders-detail/`.
- **Owner Domain**: order.
- **Objective**: 기능은 그대로 두고 모양만 바꾼다. 상태 칩 뜻 고정, 행마다 주 버튼 1개(청록), 긴 품목은 "첫 품목 + 외 n개", 공용 `CommonDataTable`·`PageHeader`·`StatusBadge`만 쓴다.
- **선행**: 04의 #2205(주문서 인쇄 기본값)·#2214(출고 완료 확인)를 먼저 병합한다.
- **참고**: 매장 쪽 같은 원칙 구현 `components/storefront/store-history-v2.tsx`(#2222).
- **Test**: e2e 1440·390 화면 배치(`npm run test:e2e:layout`), 기존 주문 흐름 e2e 유지.

---

## 4. [07 매장방] 남은 정리

- #2157(S7-07): main 기준으로 다시 맞춘 뒤 병합한다. 새 화면(STORE_HOME_V2)은 #2222가 맡고, #2157은 기존 표(플래그 OFF 회사)만 맡는다. 겹치는 곳은 표 시작 줄의 `&& !homeV2` 한 곳이다.
- #2180(T7 매장 수령 확인): 계속할지 현황판에 적는다.

## 5. [02 영업 코스방] 1순위 그대로

`/api/leads/sales-route-plan` 10초 시간 초과(#2177·#2154).

---

## 파일 담당 (겹침 방지)

- **관제탑 담당 유지**:
  - `components/storefront/store-order-pos-grid.tsx`, `store-order-bundle-editor.tsx`, `store-order-recipes.tsx`, `store-history-v2.tsx`, `store-home-v2.tsx`
  - `domains/order/store-order-bundles.ts`, `domains/order/store-order-recipes.ts`, `domains/order/store-recent-order.ts`
  - `app/api/storefront/bundles`, `app/api/storefront/recipes`
- 위 파일을 고쳐야 하면 현황판에 먼저 적는다.
- `components/storefront-workspace.tsx`는 잠금을 풀었다. 고칠 때는 열린 PR과 겹치는지 확인한다.
