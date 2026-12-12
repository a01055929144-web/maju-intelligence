# R29 — Claude Code 개발 작업지시서 (12/1 21:35, 관제탑)

> 대표 12/1 21:31: "대체 품목·시장사입은 문서로만. 나머지는 Claude Code로 개발, 작업지시서 자세하게 어긋나지 않도록, 개발 속도는 빠르게."
> 기준 문서: `2026-12-01-S-store-order-redesign.md`(S1~S8) · `2026-12-01-R27-flows-100-finish.md` · `2026-12-01-R28-claude-only.md`.
> 역할: **Claude Code(대표 PC) = 구현·시험·PR** / **관제탑(클라우드) = 검토·병합·SQL 검토·운영 DB 적용(승인 문구 후)·배포(대표 "배포해")**. Codex는 12/4 복귀 후 남은 칸만.

## 0. 속도·충돌 규칙 (반드시)
1. **한 번에 한 작업지시서만**, 아래 순서대로. 다음 작업은 앞 PR을 올린 직후 시작해도 되지만 **같은 파일을 고치는 작업은 앞 PR 병합 후** `git fetch && git rebase origin/main`.
2. 브랜치 `claude/cc29-<번호>-<짧은이름>` → PR 1개. 본문 첫 줄 `Ponytail: 사용함 (Claude Code ponytail-review)`. **Draft로 올리지 말 것**(관제탑이 CI 초록이면 바로 병합).
3. 로컬 검증은 **고친 파일 시험 + `npx tsc --noEmit` + 고친 파일 lint**까지만(속도). 전체 e2e는 CI에 맡김. 화면을 바꾸면 해당 e2e 파일 하나는 로컬로 돌림.
4. 새 기능은 **기능 플래그 기본 OFF**(`lib/feature-flags.ts` `companyFeatures`에 추가, 회사 allowlist `FEATURE_<이름>_COMPANY_IDS`). 플래그 켜기·운영 DB·배포는 하지 않음.
5. **SQL**: `docs/sql-drafts/2026-12-0X-<ID>-<이름>.sql` + `.down.sql` + `.pg17.test.sql`(CI `lead-customer-continuity-pg17`가 도는 체인에 `\ir` 추가). `begin; set local lock_timeout='3s'; set local statement_timeout='30s'; … commit;` 형식, 새 함수는 `security invoker`(꼭 필요할 때만 definer) + `set search_path=''` 또는 `public,pg_temp`, `revoke … from public,anon,authenticated` + `grant … to service_role`. **SQL PR은 SQL·시험만**(화면 코드와 섞지 않음). 관제탑이 검토 후 대표 승인 문구를 받는다.
6. 금지: `lib/store.ts`에 **새 함수 추가**(기존 함수 수정은 최소로 가능), `components/ui/mobile/*` 수정(07방 소유), 기존 e2e 문구·요소 수 줄이기, 시험 약화, 실제 거래처·단가·연락처를 코드·시험·문서·로그에 넣기(공개 저장소), 비밀값 출력, 매입가를 매장 화면에 노출.
7. 새 비즈니스 규칙은 `domains/<도메인>/` 순수 함수, 서버 흐름은 `application/<도메인>/` Use Case, 화면은 호출만(CLAUDE.md 11절).
8. 막히면 추측으로 우회하지 말고 PR 본문 "막힌 점"에 적고 다음 작업으로 넘어감.

## 1. 순서 한눈에
| 순서 | ID | 고객 행동 | DB | 주요 파일 |
|---|---|---|---|---|
| 1 | CC29-01 | 고객사 주문 관리에 배송 상태(#1599 이어받기) | 없음 | `application/delivery/order-delivery-status-read.ts` 외 |
| 2 | CC29-02 | 매장 추가·수정 주문도 고객사 알림(N3b) | **SQL** | `docs/sql-drafts/` |
| 3 | CC29-03 | 지도 체크 표시 = 주문 완료 기준 | 없음 | 지도 정류장 상태 계산 |
| 4 | CC29-04 | 매장 주문 화면: 탭 머리줄 + 표 크게 + 오른쪽 장바구니 패널 + 과세·부가세 칸(S1+S1e) | 없음 | `components/storefront-workspace.tsx` |
| 5 | CC29-05 | 품목 요청사항 저장(S1b) | **SQL** + 화면 | 제출 API |
| 6 | CC29-06 | 매장 공용 장바구니(S1c) | **SQL** + 화면 | `store_order_cart` |
| 7 | CC29-07 | 전체 상품 분류·최근 주문 5건·즐겨찾기 탭(S2) | 없음 | storefront |
| 8 | CC29-08 | 주문 내역 공용화 + 배송 현황 + 매장 알림(S3) | 없음(알림은 기존 표) | `store-order-history`·`order-inbox-workspace` |
| 9 | CC29-09 | 배송 편성 미연결 점검·일괄 호차 지정(V4) | 없음 | 배송 편성 페이지 |
| 10 | CC29-10 | 장바구니 자동 주문(S1d) | **SQL** | 06 뒤 |
| 11 | CC29-11 | 선주문 배지·분류별 일괄 마감 지정(S8 ①) | 없음 | 상품관리·storefront |
| 문서만 | S8 ② | 대체 품목·시장사입 — **개발하지 않음**, `S-store-order-redesign.md` S8 설계만 유지 | — | — |
| 뒤로 | S4·S5·S6·S7 | 확인 단계·자주 주문·단가표 배지·발주판 — 이 R29 끝난 뒤 별도 지시 | — | — |

---

## CC29-01 고객사 주문 관리에 배송 상태 (#1599 이어받기)
- **Objective**: 고객사 주문 관리 목록·상세에 매장 주문 내역과 **같은** 배송 상태(코스 확정 호차, 배송 완료 시각, 사진 있음)를 보여 준다.
- **시작점**: 열린 PR #1599(`codex/…` 브랜치, Draft). 브랜치를 받아 main으로 rebase 후 이어서 고치고, **같은 PR에 push**(새 PR 만들지 말 것). 권한이 없으면 같은 diff로 `claude/cc29-01-order-delivery-status` 새 PR을 만들고 #1599 본문에 "CC29-01로 대체" 댓글(닫지 않음).
- **실패 원인부터**: CI `build`의 unit `tests/today-route-completion-read-model.test.ts` 1건 실패. #1599가 `application/route/today-route-completion-read-model.ts`를 18+/50− 줄여 공용 읽기(`application/delivery/order-delivery-status-read.ts`)로 옮기면서 기존 반환 모양이 바뀐 것 — **시험 기대값을 바꾸지 말고** 기존 반환(필드·순서·revision 계산)을 그대로 내도록 Use Case를 맞춘다.
- **Files**: `application/delivery/order-delivery-status-read.ts`, `application/route/today-route-completion-read-model.ts`, `app/api/orders/route.ts`, `components/order-inbox-workspace.tsx`, `lib/feature-flags.ts`, 시험 2개.
- **Do Not Touch**: `store-order-history.tsx`(매장 쪽은 CC29-08), DB.
- **Preserve**: 기존 `r23-order-status-cross-flow` e2e 문구, 매장 화면 결과 동일.
- **Done**: CI 초록, 주문 관리 목록에 "1호차 · 배송완료 19:17 · 사진" 형태(합성 fixture) 캡처 1440.

## CC29-02 매장 추가·수정 주문 → 고객사 알림 (N3b, SQL만)
- **문제**: N3 트리거 `notify_company_store_order_n3`(운영 적용됨)가 `store_order_change_events.kind='created'`만 알림. 이벤트 종류는 `created·merged·edited·reopened·customer_added·manual_delivery_completed·driver_delivery_completed`. 매장이 같은 날 추가(`merged`)·재접수(`reopened`)·수정(`edited`)해도 고객사 알림 0.
- **SQL** `docs/sql-drafts/2026-12-02-N3b-store-order-change-notification.sql`:
  - 새 트리거 함수 `notify_company_store_order_change_n3b()` (after insert on `store_order_change_events`), `kind in ('merged','edited','reopened')`이고 **행위자가 매장 쪽**(`actor_member_id`가 매장 구성원 / 기존 이벤트 detail 기준 — 기존 CX-157 SQL에서 행위자 구분 방법 확인 후 같은 방식)일 때만.
  - `company_notifications(notification_type='order_changed', order_id, store_account_id, customer_id, idempotency_key='n3b:order:'||order_id||':'||revision)` — **같은 주문에 미처리(`processed_at is null`) `order_changed` 알림이 이미 있으면 새로 만들지 않음**(묶기).
  - 기존 N3 함수·트리거는 건드리지 않음.
  - `queue_order_web_push_v1`(O4, 운영 적용됨)는 `created·reopened`만 큐에 넣음 → `merged` 포함 여부는 **이번 SQL에서 바꾸지 않고** PR 본문에 "검토 필요"로만 적기(웹 푸시 발송 연결 전이라 영향 없음).
  - down: 트리거·함수 drop. PG17 시험: merged·edited·reopened 각 1회 → 알림 1개(묶임), 처리 후 다시 merged → 새 알림 1개, 고객사 쪽 `customer_added`는 알림 없음.
- **화면**: 이번 PR에서 안 함. 알림 목록 부품(`components/ui/notification-list.tsx`)이 `order_changed` 종류를 "주문 변경"으로 표시하는지 확인만 하고, 안 되면 CC29-08에서.
- **Done**: PG17 CI 초록, 승인용 up SHA-256을 PR 본문에.

## CC29-03 지도 체크 표시 = 주문 완료 기준
- **문제(12/1 19:17 실사용)**: 기사 [배송 완료] 중 주문 완료가 실패했는데, 지도는 배송 메모(`customer_notes.note_type='delivery'`)만 보고 체크를 붙였다 → 지도와 주문 상태 불일치.
- **변경**: 지도 정류장 완료 판정에서, **그날 그 거래처에 주문이 있으면** `store_orders.status='delivered'`(또는 `store_order_delivery_completion_orders_09` 존재)일 때만 "완료" 체크. 주문이 없는 거래처는 지금처럼 메모 기준. 메모만 있고 주문 미완료면 **주황 "확인 필요"** 표시 + 카드 문구 "사진·메모는 저장됨, 주문 완료 안 됨".
- **찾기**: 완료 체크를 만드는 곳 — `components/sales-route-map-workspace.tsx`·`application/route/today-route-*`에서 delivery note/완료 판정 검색(`delivery` note, `completionHistory`). 규칙은 `domains/delivery/`에 순수 함수로.
- **기사 화면**: `components/mobile-delivery-proof-panel.tsx`의 주문 완료 실패 문구를 빨간 상자 + "다시 누르기" 버튼으로(기존 재시도 로직 그대로).
- **Done**: 순수 함수 시험 3경우(주문 있음·완료 / 주문 있음·미완료 / 주문 없음·메모), CI 초록.

## CC29-04 매장 주문 화면 개편 (S1 + S1e)
- **Objective**: 주문 품목 표를 크게, 머리줄 탭, 오른쪽 장바구니 패널, 과세·부가세를 칸으로.
- **Files**: `components/storefront-workspace.tsx`(924줄 — **새 부품은 `components/storefront/` 아래 새 파일로 분리**: `storefront-tabs.tsx`, `storefront-cart-panel.tsx`, `storefront-order-header.tsx`), `components/store-order-dock.tsx`(PC에서 숨김), e2e `tests/e2e/` 중 storefront 관련 파일.
- **변경**:
  1. 머리줄 한 줄: 탭 `[받은 단가표] [전체 상품] [즐겨찾기]`(최근 주문·자주 주문·발주판 탭은 이번엔 자리만 만들지 말 것 — CC29-07에서 추가) + 오른쪽에 `배송 12/2(수) [변경] · 마감 23:59 (2시간 58분)`. 지금의 마감 안내 상자·배송 가능 요일·배송 요청일 3줄을 이 한 줄로 합침(문구 내용은 유지, 툴팁/작은 글씨로).
  2. 본문: 왼쪽 표(가능한 넓게) + 오른쪽 **장바구니 패널 340px, sticky**. 패널: 매장명·배송일, 품목 줄(이름·규격·수량 스테퍼 ±·삭제·소계), 공급가/부가세/합계, 요청 사항, [주문하기]. 표에서 수량을 바꾸면 패널이 즉시 바뀌고 반대도 같음(같은 상태 하나).
  3. 화면 폭 < 1024px: 패널 대신 기존 하단 고정줄 + 누르면 아래 시트(지금 동작 유지).
  4. 표 칸: 품목 | 분류(전체 상품일 때) | 규격 | **과세/면세** | **부가세(별도/포함)** | 단가 | 수량 | 합계. 단가 아래 작은 글씨 "과세 · 부가세 별도" 제거. 인쇄·엑셀에도 같은 두 칸.
  5. "품목 요청사항" 입력칸은 **패널 줄마다 자리만**(접힘 "요청 추가") 만들고 저장은 CC29-05.
- **Preserve**: 주문 제출 payload·서버 API 불변, 기존 e2e의 버튼 이름("장바구니", "주문하기", "최근 주문 다시 담기" 등)·요소 수, 받은 단가표 없음 안내 문구, 행사·임박 배지, 시가 표시, 가격 숨김(`pricesVisible`) 규칙.
- **Test**: 새 부품 단위 시험(패널 합계 계산은 기존 함수 재사용), storefront e2e 1440·390 캡처.
- **Done**: CI 초록 + 1440·390 캡처 PR에 첨부.

## CC29-05 품목 요청사항 저장 (S1b)
- **사실**: `store_order_lines.line_memo`·`memo_kind`·`memo_tags` 칸은 운영 DB에 있음. 쓰기는 고객사 `/api/orders`만. 매장 제출(`app/api/storefront/route.ts` → `place_store_order`·`place_store_member_order`·`place_store_catalog_order_v1`·`place_store_catalog_member_order_v1`·`place_store_order_with_delivery_snapshot_09`)은 `productId·promotionId·quantity`만 넘김.
- **방식(빠르고 안전하게)**: 제출 RPC 5개를 고치지 않고 **새 RPC 하나** `set_store_order_line_requests_v1(p_company uuid, p_store_account_id uuid, p_order_id uuid, p_expected_revision int, p_requests jsonb)` — `[{productId, promotionId, memo}]`, memo ≤ 200자, 해당 주문이 그 매장 것이고 revision 일치·수정 가능 상태일 때만 `line_memo`·`memo_kind='store_request'` 갱신, 이벤트 `edited` 남기지 않음(알림 폭주 방지). 제출 성공 직후 화면이 이어서 호출, 실패하면 "요청사항만 저장 실패 [다시 저장]".
- **PR 2개**: ① SQL(+down+PG17) ② 화면·API(`app/api/storefront/route.ts`에 `lineRequests` 받아 제출 후 호출, 플래그 `STORE_LINE_REQUESTS` 기본 OFF). ②는 ① 승인·적용 전 병합 가능(플래그 OFF).
- **고객사 쪽**: 주문 관리 상세의 기존 `line_memo` 표시가 매장 요청도 보여 주는지 확인(`memo_kind` 구분 배지 "매장 요청").

## CC29-06 매장 공용 장바구니 (S1c)
- **사실**: 운영 DB `store_order_cart`(매장×품목×행사 고유, RLS on, service_role만), RPC `store_order_cart_lines(p_company,p_account,p_user)`·`save_store_order_cart_line(…, p_quantity)`(마지막 쓰기 승리) 있음. 사용처는 `app/api/pricing-documents/shopping-cart/route.ts`(공개 문서 쇼핑)뿐. 매장 주문 화면은 `localStorage`(브라우저별).
- **SQL**(PR ①): `save_store_order_cart_line_v2(p_company, p_account, p_user, p_product, p_promotion, p_quantity numeric, p_expected_updated_at timestamptz)` → 현재 줄의 `updated_at`이 기대값과 다르면 저장하지 않고 `{conflict:true, quantity, updated_by_name, updated_at}` 반환, 같으면 저장 후 새 `updated_at` 반환. 새 줄은 기대값 null. `store_order_cart_lines_v2`는 `updated_by` 이름·`updated_at` 포함. 주문 접수 시 그 매장 장바구니 비우기 — 기존 제출 RPC가 비우는지 **먼저 확인**(`cx75_place_store_account_order_impl`은 참조함), 안 비우면 제출 후 화면이 `clear_store_order_cart_v1` 호출(새 RPC, 같은 PR).
- **화면**(PR ②, 플래그 `STORE_SHARED_CART` 기본 OFF): 로그인한 매장 구성원일 때만 공용 장바구니, 토큰 링크(비로그인)는 지금처럼 브라우저 저장. 처음 켜질 때 브라우저 장바구니를 공용에 한 번 합침(같은 품목은 큰 수량). 15초마다 다시 읽기(실시간 `ORDER_LIVE_UPDATES` 켜진 회사는 그것 사용), 줄마다 "김OO · 3분 전". 충돌이면 덮어쓰지 않고 "김OO님이 3→5로 바꿈 [5로 두기] [내 값 3으로]".
- 같은 배송일 기존 주문이 있으면 패널에 "이미 주문됨 n개" 표시, [주문하기] 문구를 "기존 주문에 추가"로(제출 경로는 지금 하루 1건 규칙 그대로).
- **Test**: 충돌 시나리오 단위 시험, PG17 시험(동시 두 세션 기대값).

## CC29-07 전체 상품 분류 · 최근 주문 · 즐겨찾기 탭 (S2)
- 전체 상품(`source='all'`)에 분류 칸·분류 버튼 — 받은 단가표에서 쓰는 `categories` 계산(`storefront-workspace.tsx` 325줄 근처)을 공용 함수로 빼서 두 탭이 같이 씀. 분류 없으면 "미분류". 정렬 기본 분류→품목명.
- 탭 `[최근 주문]`: 최근 5건 카드(배송일·품목 수·합계) + 건별 [다시 담기](지금 `fromOrder(data.orders[0])`을 일반화). `[즐겨찾기]`: 기존 `productView='favorites'`를 탭으로.
- DB 없음. **Done**: e2e 1개(탭 전환·다시 담기).

## CC29-08 주문 내역 공용화 + 배송 현황 + 매장 알림 (S3)
- 공용 부품 `components/orders/order-list-detail.tsx`(목록 + 오른쪽 상세) 만들고 고객사 `order-inbox-workspace.tsx`와 매장 `store-order-history.tsx`가 같이 씀. **보는 사람별 칸 목록**을 props로(`audience: "company" | "store"`) — 매장에는 매입가·내부 메모·확인/출고 버튼 없음(시험으로 고정).
- 상태 배지·배송 상태는 CC29-01의 `order-delivery-status-read` 재사용. 사진은 기존 `OrderDeliveryPhotos`.
- 매장 홈 "오늘 배송" 카드(호차·상태·완료 시각·사진 1장).
- 매장 알림: 고객사가 수량 조정·품목 추가(`customer_added`)·배송 완료하면 매장 알림 목록에 표시 — 기존 매장 알림 표/부품이 있으면 재사용, 없으면 **SQL 필요 여부를 PR 본문에 적고 화면은 주문 내역 "변경됨" 배지까지만**.
- 엑셀·인쇄: 고객사 주문 목록 내보내기(`ORDER_LIST_EXPORT`) 부품을 매장 보기에도.
- 플래그 `STORE_ORDER_HISTORY_V2` 기본 OFF.

## CC29-09 배송 편성 미연결 점검 · 일괄 호차 지정 (V4)
- 사실: 대표 회사 거래처 22곳 중 21곳 배송차 없음(12/1 21:30).
- 설정 › 배송 편성(`app/dashboard/settings/route-unit-management-panel.tsx`, 플래그 `DELIVERY_OPS_ONE_PAGE` 대표 회사 ON)에 "미연결" 칸: 배송차 없는 거래처 n · 호차 없는 기사 n · 차량 없는 호차 n. 거래처 목록에서 여러 개 골라 [호차 지정] 일괄 저장(기존 거래처 저장 API 재사용, 값 = 호차 이름 — #1613과 같은 규칙).
- 시험: 호차 이름 바꿔도 배송 완료 매칭이 깨지지 않는지(이름 변경 시 거래처 값 같이 바뀌는지 확인 → 안 바뀌면 **호차 이름 변경 시 거래처 값 일괄 갱신**을 같은 PR에).

## CC29-10 장바구니 자동 주문 (S1d) — CC29-06 병합 후
- 점주 설정(기본 OFF) "담아 둔 장바구니 자동 주문" + 시각(기본 마감 30분 전). 저장 표 `store_auto_order_settings(company_id, store_account_id, enabled, run_at time, updated_by_member_id, updated_at)` — **SQL PR**.
- 실행기: `app/api/cron/store-auto-order/route.ts`(CRON_SECRET 확인) — 실행 주기는 Vercel 요금제 제한이면 **GitHub Actions 예약(10분마다, 무료)**이 호출. 30분 전 매장 알림, 시각이 되면 공용 장바구니를 **기존 제출 함수**로 접수(멱등 키 `auto:<store>:<deliveryDate>`), 빈 장바구니 건너뜀, 이미 주문 있으면 추가, 품절·가격변경 품목 빼고 접수 후 알림. 감사 로그 `store_auto_order_submitted`.
- 플래그 `STORE_AUTO_ORDER` 기본 OFF, 매장에 켜는 것은 **대표 승인**.

## CC29-11 선주문 배지 · 분류별 일괄 마감 (S8 ①)
- 사실: 상품별 마감 `product_catalog.order_cutoff_days_before/time`, 상품관리 "주문 마감" 칸(`components/product-catalog-admin.tsx` 269줄), 매장 표시·차단(`storefront-workspace.tsx` `productCutoffLabel`) **이미 있음**. 설정 0/793.
- 변경: 상품관리에서 분류 골라 일괄 "N일 전 HH:MM" 지정(기존 `update-cutoffs` 액션 재사용, ids 여러 개). 매장 표에 **"선주문 · 배송 전날 14:00 마감"** 배지(지금 작은 글씨 → 배지), 마감 지남이면 "다음 가능 배송일 12/4" 안내.
- DB 없음.

## 문서만 (개발 금지)
- **S8 ② 대체 품목·시장사입** — `2026-12-01-S-store-order-redesign.md` S8 설계 유지. 구현·SQL·플래그 만들지 않음.

## 관제탑이 할 일
- PR 오면 CI 초록 확인 → 병합(Draft 해제 포함). SQL PR은 관제탑 검토(00방 없음) → 대표 승인 문구 요청 → 적용·기록.
- 배포는 대표 "배포해"에 묶음으로.

## 추가 (12/1 23:10, 관제탑)
### 진행 상태
CC29-01 #1621 · CC29-02 #1622(운영 DB 적용 22:38) · CC29-03 #1624 병합. 다음 CC29-04.

### 배운 것 (다음 작업에 그대로 적용)
- **PG17 시험은 ci.yml에 새 줄로 넣지 말고**, 같은 준비 상태를 쓰는 기존 시험 파일 안에 `\ir`로 잇는다(예: 주문 관련은 `tests/sql/store-order-one-per-day-cx157.pg17.test.sql`의 (8j) 다음). 로컬 PG17이 없으면 PR 본문에 "PG17 로컬 미실행"이라고 적는다.
- CI e2e `purchase-cost-atomic-batch` 390px 1건이 가끔 실패한다(이번 변경과 무관하면 관제탑이 재실행). 직접 고치지 말 것.
- PR 본문에 **바꾼 것 / 지킨 것 / 로컬 검증 / 막힌 점** 4칸.

### CC29-08 보충
- 고객사 알림 목록·주문 관리 배지에 `order_changed`(N3b, 운영 적용됨)를 "주문 변경"으로 표시. 배지는 `new_order` + `order_changed` 미처리 합계. 주문을 확인(처리)하면 그 주문의 두 알림 모두 처리됨(기존 `lib/store/07-company-notifications.ts` 주문 단위 처리 재사용).

### CC29-12 웹 푸시 발송 연결 (O4b) — CC29-08 뒤
- 사실: 운영 DB 큐(`order_push_subscriptions`·`order_push_deliveries`·`claim_order_web_push_v1`) 적용됨(12/1 18:03), 발송 입구 `app/api/cron/order-push/route.ts`(CRON_SECRET 확인)·`lib/order-push-sender.ts` 있음, Vercel Production에 `ORDER_PUSH_VAPID_*` 3개·`CRON_SECRET` 등록됨(12/1 22시대, 값 미확인·출력 금지). `vercel.json` 크론은 하루 1회 2개뿐.
- 변경: `.github/workflows/order-push-cron.yml` — 5분마다 `curl -fsS -H "Authorization: Bearer $CRON_SECRET" https://maju-intelligence.vercel.app/api/cron/order-push`(GitHub Secret `CRON_SECRET`는 대표 PC에서 `vercel env pull` 값으로 `gh secret set` — **값 출력 금지**, 이름만 보고). 실패 시 워크플로 실패로 남김(로그에 응답 본문 출력 금지).
- 고객사 화면 "이 기기에서 새 주문 알림 받기"(`components/order-push-settings.tsx` 있음) 연결 확인 + 플래그 기본 OFF 유지.
- 완료: 워크플로 PR + 시험(발송기 단위 시험은 기존 것 유지). 켜기·첫 발송 확인은 관제탑·대표.

## CC29-13 모바일 새 틀(MOBILE_SHELL_V2) 마무리 점검 — CC29-04 다음, 우선 (12/1 23:30 대표 "모바일 화면 작업이 아직 마무리 안 된 것 같아")
- 사실: 직원 모바일(M1 #1580)·지도 리드 시트(M2 #1586)·매장 모바일 틀(M3 #1592)·390 회귀(M4 #1606)는 main 병합·배포됐지만 **`MOBILE_SHELL_V2`가 운영에서 꺼져 있어** 대표는 예전 화면(하단 메뉴 누르면 스크롤 이동)을 보고 있다.
- 할 일: 로컬에서 `MOBILE_SHELL_V2` 켠 상태(대표 회사 합성 fixture)로 390px 실제 흐름을 순서대로 확인·캡처 — 기사: 오늘 코스 → 정류장 카드 → [배송 완료](사진·메모·수령 수량) → 다음 정류장 / 영업: 지도 → 리드 시트 3단 → 기록 / 매장: 홈 → 주문 → 장바구니 시트 → 주문 내역. 하단 메뉴 = 주소 이동(스크롤 아님), 뒤로가기, 시트 높이, 빈 상태·오류 문구.
- 결과: 깨지거나 빠진 화면 목록 + 작은 것은 같은 PR에서 수정, 큰 것은 PR 본문 "남은 것"으로. `components/ui/mobile/*`는 이번 작업에 한해 수정 허용(07방 부재).
- 완료: 390 캡처 묶음 + "켜도 됨/안 됨" 판단을 PR 본문에. 플래그 켜기는 관제탑·대표.

### CC29-13 추가 (12/1 23:41 대표 모바일 캡처)
- **"밀어서 운행 시작/종료" 슬라이더 제거 + 근무 중·위치 공유 중·운행 종료·오늘 요약 표시/버튼도 모두 제거**(대표 23:43, 영업·기사 화면 둘 다). **위치는 "배송 중"에만 자동 공유**(대표 23:47·23:48: 접속만으로 근무 추적은 안 됨, 배송할 때는 계속 보여야 함). 배송 중 = 그 기사에게 **오늘 확정된 코스가 있고 아직 완료 안 된 정류장이 남아 있음**(데이터로 판정, 버튼 없음). 이때 기사 화면이 열려 있으면 기존 주기 위치 전송을 자동 시작, **마지막 정류장 배송 완료(주문 완료 기준, CC29-03 규칙)** 또는 오늘 날짜가 지나면 자동 중지. 영업 화면(영업·리드)은 위치를 보내지 않는다. [배송 완료]를 누를 때 그 순간 위치도 완료 기록에 붙인다. 화면에는 표시·버튼·스위치·동의 화면·근무 중·운행 종료·오늘 요약 없음. 고객사 지도는 배송 중인 기사만 실시간 위치, 끝나면 마지막 완료 지점. 화면 꺼짐 방지는 배송 중 + 오늘 코스 화면일 때만. 오늘 요약 집계는 배송 기록 탭으로.
- **하단 메뉴 통일**: 지금 영업(오늘·지도·카메라·리드·코스)과 기사(오늘 코스·배송 기록·더보기)가 다르다 → `MOBILE_SHELL_V2`의 공용 `BottomNav` 하나로, 역할별 탭만 다르게(기사에게 배송 탭, 영업에게 리드 탭). 위쪽 "배송/신규/영업/가는 길" 칩과 "배송 화면" 버튼은 하단 메뉴와 겹치면 정리.
- 기사 정류장 카드의 개발용 문구 **"revision 5" 숨김**(주문 n건만).
- 기사 화면 "1/1곳 완료 · 모두 완료"가 메모 기준이면 #1624와 같은 규칙(주문 미완료 = "확인 필요")으로 맞춤.

## 모바일 UX 최적화 (12/1 23:53 대표 "모바일 화면을 잘 활용해서 고객사·매장 쪽 UI/UX 최적화", 카카오퀵처럼 단순·직관)
> 공통 원칙: **한 화면 = 할 일 하나 + 맨 아래 큰 버튼 하나**, 하단 메뉴 최대 4칸(역할별 내용만 다름), 상태 색 4개(대기 회색 · 다음/진행 파랑 · 완료 초록 · 확인 필요 주황), 내부 용어(revision·원장·스냅샷) 화면 금지, 오류 = "무엇이 안 됐는지 + 버튼 하나". 부품은 `components/ui/mobile/*`(MobileShell·BottomNav·BottomSheet·BottomActionBar·MobileListRow) 재사용 — 새 공용 부품이 필요하면 이 폴더에 추가(이번 R29에 한해 허용). `slide-to-confirm.tsx`는 더 쓰지 않음(사용처 제거, 파일은 남김). 모두 `MOBILE_SHELL_V2` 뒤.

### CC29-13 에 합침 — 기사 (카카오퀵식)
1. 홈 = **"다음 정류장" 카드 하나**: 매장명·주소·적재위치·출입방법(배정 기사만, 비밀번호는 누를 때)·품목 n개 · 아래 [길안내](카카오내비/티맵 앱 바로 열기, 기존 `navigation-kakao-navi` 재사용) [전화](매장 대표번호) · 맨 아래 큰 [배송 완료]. 나머지 정류장은 그 아래 짧은 목록(상태 색).
2. **[배송 완료] = 두 번**: 누르면 바로 카메라 → 찍으면 사진·메모 저장 + 주문 완료(기존 완료 API) + 다음 정류장 카드로 자동 이동. 수령 수량은 주문 수량 그대로, 다를 때만 [수량 다름] 시트.
3. **문제 배송 = 큰 버튼 3개** [부재] [일부만] [파손·반품] → 사진 → 끝(사유 상세는 선택). 기존 `driver-stop-outcomes` 그대로.
4. 정류장 길게 눌러 끌어서 순서 바꾸기(기존 코스 순서 저장 API가 있으면 재사용, 없으면 "남은 것").
- (이미 지시) 위치는 배송 중에만 자동, 슬라이더·근무 중·운행 종료·오늘 요약 없음, revision 숨김, 완료 표시 = 주문 완료 기준.

### CC29-14 매장 모바일 (CC29-13 다음, 플래그 `MOBILE_SHELL_V2`)
- 하단 메뉴 4칸: **홈 · 주문 · 주문 내역 · 매장**(지금 M3 `mobileItems` 정리).
- **홈**: 맨 위 "오늘 배송" 카드 — 카카오택시처럼 `1호차 · 3곳 전 · 약 25분`(남은 정류장 수 = 확정 코스에서 이 매장 앞 미완료 정류장 수, 시간은 정류장당 평균 8분 가정, 문구에 "약"), 도착·완료 시 사진. 그 아래 **[지난번이랑 똑같이 주문]** 큰 버튼(최근 주문 다시 담기 재사용) · 마감 안내 한 줄.
- **주문**: 3단계 — 품목 고르기(분류 칩 + 검색 + 줄마다 − 수량 +) → 장바구니 확인(아래 시트, 품목 요청사항) → [주문하기]. 각 단계 맨 아래 큰 버튼 하나. 데스크톱 개편(CC29-04)과 **같은 상태·같은 계산 함수** 사용.
- **주문 내역**: 카드 목록(배송일·상태 색·품목 n·합계·사진 아이콘) → 누르면 아래 시트 상세. 배송 완료 알림/카드에서 바로 **[다 받았어요] / [다르게 왔어요]**(기존 수령 확인 `store-order-receipt-action` 재사용).
- 단가 표시는 매장 사람별 보이는 칸 설정(S7) 전까지 지금 규칙(`pricesVisible`) 그대로.

### CC29-15 고객사(운영) 모바일 (CC29-14 다음, 플래그 `COMPANY_MOBILE_V1` 기본 OFF)
- 대상: 대표·관리자·영업이 휴대폰으로 `/dashboard`·`/orders` 등을 열 때(390px). 지금은 PC 사이드바 화면이 줄어든 형태.
- `CustomerAppShell`에서 화면 폭 < 640px이고 플래그 ON이면 `MobileShell` + 하단 메뉴 4칸: **오늘 · 주문 · 코스 · 더보기**.
  - **오늘**: "확인할 것"만 위로 — 새 주문 n · 주문 변경 n(N3b) · 확인 필요 정류장 n(CC29-03) · 배송 문제 n · 수량 다름 n. 각 줄 누르면 해당 목록/정류장. 0이면 "모두 정상".
  - **주문**: 오늘·내일 배송일 탭, 카드 목록(매장·품목 n·합계·상태 색) → 아래 시트 상세 → 맨 아래 큰 버튼 하나(접수 확인 / 출고 준비 보기). 기존 주문 관리 API·확인 함수 그대로.
  - **코스**: 지도 + 아래 시트(호차별 진행 `3/8`, 정류장 상태 색). 배송 중 호차만 움직이는 점, 끝나면 마지막 완료 지점.
  - **더보기**: 출고 준비(인쇄는 PC 안내) · 매출처/매입처 · 설정 링크.
- 알림은 회사 알림 표 하나(새 주문·주문 변경·배송 문제·수량 다름)로 — 상단 종 아이콘, 누르면 시트.
- 완료 위치 점검: 배송 완료 위치가 매장 좌표에서 300m 이상이면 "위치 확인" 표시(순수 함수 `domains/delivery/`, 좌표 없으면 표시 안 함).

### 순서 갱신
CC29-04 → **CC29-13(기사 카카오퀵식 포함)** → **CC29-14 매장 모바일** → **CC29-15 고객사 모바일** → CC29-05 → 06 → 07 → 08 → 09 → 12 → 10 → 11.
(05~08의 매장·고객사 기능은 14·15에서 만든 화면 틀 위에 PC·모바일 둘 다 붙인다.)

### 권한별 화면 (12/2 00:00 대표 결정 — 23:56 담당 업무 표 대체)
- **원칙**: 알바를 뺀 직원·관리자는 **기본 전부 보이고 전부 사용**. 대표가 사람마다 권한을 꺼서 줄인다(예: 직원 A = 배송만, 직원 B = 전부).
- **이미 있는 것**: `domains/organization/role-settings.ts` 권한 10개(PC 화면·영업/리드/지도·견적/단가표·단가/매입가 보기·주문관리/출고 준비·배송 앱·매입/매출/입출금·거래처 연락처·직원/권한 변경·엑셀) + 권한 묶음(대표·관리자·영업·배송·필드 영업·경리) + 사람별 켜고 끄기(`company_members.permission_group_key`·`permission_overrides`, 서버 `lib/store/07-staff-access.ts`, 환경 `ROLE_PERMISSIONS_ENABLED`). **새 표·SQL 없이 이걸 쓴다.**
- 할 일:
  1. 새 직원 초대 기본 묶음 = **"전체"**(관리자와 같은 권한, 단 "직원·권한 변경"만 끔). 알바(`temporary`) 기본 묶음 = 아래 알바 제한.
  2. 설정 › 직원 화면에서 사람마다 권한 체크(이미 있으면 그대로, 문구만 쉽게: "배송 화면", "영업·지도·리드", "주문·출고", "금액 보기", "거래처 연락처", "매출·매입·입출금", "엑셀", "PC 화면").
  3. **PC 메뉴와 모바일 하단 메뉴 모두 이 권한으로 결정**(순수 함수 `domains/organization/menu-by-permission.ts` + 시험). 모바일 하단 메뉴 4칸은 권한 있는 것 중 우선순위(배송 → 영업 → 주문 → 더보기)로 채우고 나머지는 더보기 안으로. 권한 없는 메뉴는 아예 안 보임.
  4. **서버도 같은 권한 확인**: 배송 완료(배송 화면 권한 또는 호차 기사), 리드 기록(영업), 주문 확인(주문·출고), 금액이 담긴 응답(금액 보기 없으면 금액 칸 빼고 응답). 빠진 API는 같은 PR에서 막기.
  5. 운영에 `ROLE_PERMISSIONS_ENABLED`가 꺼져 있으면 켜기 전 기존 직원들을 "전체"로 채우는 방법을 PR 본문에 적기(관제탑이 승인 받고 처리). 켜기 전에는 지금 동작 그대로.
- **알바(`temporary`)** 기본: 배송 화면 **또는** 영업·지도·리드 중 대표가 고른 하나 + ① 오늘 자기에게 배정된 것만 ② 금액 숨김 ③ 매장 전화는 버튼만(번호 미표시) ④ 만료 3일 전 대표 알림, 만료일 지나면 기존 규칙대로 차단. 알바도 대표가 체크로 더 열 수 있음.

## CC29-16 현장 컨택 기록 — v2 (12/2 00:16 대표 피드백 반영, v1 대체)
- **원칙: 영업도 기사처럼 단순하게** — 사진 + 칩 + 메모만. 관심도·지금 거래처·동의 체크는 **넣지 않음**.
- **모바일 흐름(카메라 버튼 하나)**: ① 사진(매장 앞/건넨 자료) ② **명함 사진**(있으면, OCR 없음 — 사진만 저장) ③ 준 자료 칩(전단지·단가표·견적서·샘플·명함) ④ 만난 사람 칩(대표·키맨·직원·부재) ⑤ 메모(선택) ⑥ 휴대폰 번호(선택, 010 검사) → [저장].
- **위치 인증(블랙야크식)**: 매장 좌표에서 **반경 안**일 때만 [저장]/[인증] 버튼 활성. 반경 기본 **500m**(대표: 300m는 짧음), 회사 설정으로 300·500·1000m 선택. GPS 정확도가 200m보다 나쁘거나 위치 권한 거부·매장 좌표 없음이면 **막지 않고** 저장 + 고객사 화면 "위치 확인 필요" 표시(지하·골목에서 일을 못 하게 되는 것 방지). 판정은 순수 함수 `domains/field/geofence.ts` + 시험. **배송 완료(CC29-13)에도 같은 규칙 적용.**
- **전파 약할 때**: 사진·기록을 휴대폰에 먼저 쌓고(IndexedDB, 멱등 키) 연결되면 자동 전송, 화면에는 "전송 대기 n건"만. 위치 인증은 **찍은 순간의 위치**로 판정. 배송 완료도 같은 대기열.
- **재컨택**: 시스템이 날짜를 정해(자료+대표/키맨 3일 · 자료+직원 2일 · 부재 다음 영업일, 휴일 밀기) **영업 기록 화면에 "재컨택" 목록**으로 둔다(오늘·지난·다가오는 탭, 담당자 = 리드 담당자 없으면 대표). 고객사 모바일 "오늘"에는 숫자만.
- **알바 제한**: 기록·번호 입력 가능, 저장 뒤 번호는 끝 4자리만, 다른 매장 연락처 열람 불가, 금액 없음.
- **저장 위치**: 기존 `field_records`(+사진·명함 사진은 `field_record_photos` media_kind 구분) · `lead_actions`(`action_type='contact'`, `collateral_types`, `follow_up_at`, metadata에 만난 사람) · 번호 받으면 `lead_contact_field_sources`. 새 표 없음.
- **이번 PR에서 하지 않음(대표 결정 대기, 아래 "결정 필요")**: 단가표 QR 스캔으로 문서 연결 · 성과 연결 · 다른 업체 컨택 겹침 표시 · MAJU 소속 알바.

### 대표 결정 (12/2 00:21) — 지금은 문서만, 개발하지 않음
1. **MAJU 소속 알바(여러 고객사 대행)** → **나중에.** 설계만 보관: 새 표 `field_agents`(MAJU 사용자) · `field_agent_assignments`(요원·고객사·기간·담당 지역) · 컨택 저장 시 `field_records.assignment_id` 채움 · 요원은 배정된 회사·지역·기간 안에서만 기록 가능 · 같은 요원이 A사 지역에선 A사, B사 지역에선 B사 컨택.
2. **성과 측정 = 지역(주소) 기준.** 사람을 지역별로 보내므로, 가입·첫 주문한 매장의 **주소 → 담당 지역 → 그 지역에 배정된 직원**에게 성과를 붙인다(이미 있는 `territory_staff_assignments`·`delivery_territories` 사용). 컨택 기록은 근거로 함께 보여 줌(그 매장 최근 컨택 사진·시각). QR 개인 코드·매장 일치 점수 방식은 쓰지 않음. → 구현은 **CC29-16b(나중)**: 직원별 "담당 지역 매장 · 컨택 n · 가입 n · 첫 주문 n" 표.
3. **다른 업체와 겹침**(카카오로 이미 가입해 다른 고객사와 거래 중인 매장) → **문제 생기면 그때 처리.** 현재 규칙: 고객사 직원은 자기 회사 기록만 보임(다른 회사 정보 노출 없음), 같은 회사 안에서는 "오늘 10:20 김OO 방문" 보임. MAJU 알바용 "이미 MAJU 거래 매장 — 관리자 확인"(업체명 비공개) 안은 1번과 함께 나중에.

## 진행 상태 (12/2 00:30, 관제탑)
- 병합: CC29-01 #1621 · 02 #1622(운영 DB 적용) · 03 #1624 · **04 #1628** · **13 점검 #1633**(코드 수정 없음, 회귀 시험 추가, 판단 "켜도 됨 — 로그인 매장 주문 단계·지도 타일은 대표 눈 확인").
- 수정 요청: **05 ① #1636**(build: `01_SCHEMA.md is stale` → `node scripts/gen-schema-doc.mjs` 결과 커밋) · **06 ① #1638**(PG17: `column u.name does not exist`).
- **#1633은 23:41 이후 추가 사항 전에 만든 점검**이라 아래가 남음 → **CC29-13b**(다음 순서 맨 앞): 슬라이더·근무 중·운행 종료·오늘 요약 제거 / 위치는 배송 중에만 자동 / 권한별 메뉴(기본 전부, 사람마다 끄기, 알바 제한) / 기사 카카오퀵식(다음 정류장 카드·두 번 완료·문제 3버튼) / revision 숨김 / 완료 표시 = 주문 완료 기준 / 위치 인증 500m(CC29-16 규칙) / 전송 대기열.
- 순서: 05·06 수정 → **13b** → 16 → 14 → 15 → 05② → 06② → 07 → 08 → 09 → 12 → 10 → 11.

## 진행 상태 (12/2 01:05, 관제탑 검토)
| ID | PR | 상태 | 관제탑 검토 메모 |
|---|---|---|---|
| 01 | #1621 | 병합 | — |
| 02 | #1622 | 병합 + 운영 DB 적용 | — |
| 03 | #1624 | 병합 | — |
| 04 | #1628 | 병합 | storefront 924줄에서 표·패널·머리줄을 `components/storefront/*`로 분리, 제출 payload 불변 |
| 13 점검 | #1633 | 병합 | 회귀 시험만 |
| 09 | #1644 | 병합 | 일괄 지정은 기존 `/api/customers/bulk-vehicle`(manage_customers) 재사용. 호차 이름 변경 시 거래처 값 동기화는 비원자(실패 시 안내) — 허용 |
| 13b ① | #1646 | 병합 | 슬라이더·근무 표시 제거, 위치는 배송 중만, 완료=주문 기준, revision 숨김, geofence·menu-by-permission 순수 함수(화면 미연결) |
| 05 ① SQL | #1636 | **CI 초록 · 운영 사실 대조 끝 → 대표 승인 문구 요청** | line_memo 50자·memo_kind 4종·쌍 CHECK·`cx157_order_lock_reason`·`reconfirm_policy` 운영에 있음 확인. `memo_source` 칸 추가(nullable) |
| 06 ① SQL | #1638 | 수정 요청 | 시험 7줄 `\--` → `--` |

### 다음 순서 (그대로 진행)
1. **06 ①** 시험 파일 7줄 고치기(파일 쓰기 도구로).
2. **13b ②** — #1646 "남은 것" 1~5: 공용 하단 메뉴(권한별) · 기사 카카오퀵식 홈(다음 정류장 카드·두 번 완료·문제 3버튼·순서 끌기) · 권한별 메뉴 연결 + 서버 권한 보강 + 신규 직원 기본 "전체" + 알바 제한 · geofence를 배송 완료·현장 기록에 연결 + 회사 설정 + "위치 확인 필요" 표시 · 전송 대기열(IndexedDB). **크면 2~3개 PR로 나눌 것**(메뉴/권한 · 기사 홈 · 위치 인증+대기열).
3. **16** 현장 컨택 v2 → **14** 매장 모바일 → **15** 고객사 모바일 → **05 ②**(화면, 05① 적용 뒤 플래그 OFF로 먼저 병합 가능) → **06 ②** → **07** → **08** → **12** → **10** → **11**.
- 13b ②의 "PC 고객사 지도 근무 중 N명"은 15에서.
