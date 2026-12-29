# 모바일 390px 화면 점검 — Stitch 시안 · 디자인 규칙 대조 (2026-12-29)

> 기준 코드: `origin/main` `895c8efa`(#2577 병합 직후). 기준 문서: [`DESIGN_SYSTEM.md`](DESIGN_SYSTEM.md), [`stitch/mobile-24/CHECKLIST.md`](stitch/mobile-24/CHECKLIST.md)(#2547), [`stitch/2026-12-29-mobile-brief.md`](stitch/2026-12-29-mobile-brief.md), `stitch/cx-r5/*.png`(#2469), `AGENTS.md` 0-0-1.
> 이 문서는 **코드와 PR 대조**만 했다. 로그인한 운영 화면을 원본과 맞춰 본 실측은 여전히 0/29다. "완료"는 전용 PR이 병합되어 체크리스트의 남은 확인 항목이 코드에서 보인다는 뜻이고, 운영 확인을 대신하지 않는다.
> 범위: 공통 · 문서 전용. 제품 코드·운영 DB 변경 없음. 합성 정보만 쓰고 연락처·실주소·비밀값은 적지 않았다.

## 1. 요약

| 구분 | 완료 | 일부 | 미착수 | 합계 |
| --- | --- | --- | --- | --- |
| Stitch 원본 24개 | 3 | 14 | 7 | 24 |
| CX-R5 시안 5장 | 4 | 1 | 0 | 5 |
| **합계** | **7** | **15** | **7** | **29** |

- 디자인 자동 검사 `node scripts/check-design-rules.mjs`: **통과**(전체 104개 파일에 기존 위반 남음 · 1개 파일은 기준선보다 줄어듦 → `--update`로 낮출 수 있음).
- 모바일 범위 정적 점검(122개 `.tsx`, `app/mobile/**` · `app/store/**` · `components/mobile*` · `components/store*` · `components/storefront*` · `components/ui/mobile|store/*`): 12px 미만 글자 **0건**, 금지 색 계열 **0건**, 큰 모서리 **0건**. 남은 것은 직접 만든 `<button>`, 색 코드, 44px 미만 누름 영역, 직접 만든 `<table>`, 기사·직원 화면에서 PC `Button` 사용(3-1절 위반)이다.
- 레이아웃 e2e(`npm run test:e2e:layout`)는 이 세션에서 **실행하지 않았다** — `next build`와 Playwright 브라우저 설치가 필요한데 작업 환경에 브라우저가 없다. PR CI 결과로 대신한다.

## 2. 화면별 반영 현황

### 2-1. Stitch 원본 24개

| 원본 | 화면 | 구현 위치 | 병합 PR(열린 PR) | 상태 | 남은 차이(한 줄) |
| --- | --- | --- | --- | --- | --- |
| 01 | 직원 리드 | `/mobile/leads` · `components/mobile-sales-workspace.tsx` | #2478 #2514 #2551 | 일부 | 검색·단계·동 표시는 반영. 시안 상단 "오늘 연락 n곳" 수와 목록↔지도 전환 없음 |
| 01_1 | 신규 리드 | `components/mobile/new-lead-sheet.tsx` | #2561 | 완료 | 운영 실측만 남음 |
| 02_1 | 직원 매장 상세 | `app/mobile/today/page.tsx` · `components/mobile/driver/stop-order-items.tsx` | #2548 | 일부 | 주문 품목만 추가. 적재 위치·최근 배송·활동을 한 화면에 묶는 부분 없음 |
| 03 | 매장 홈 | `/store?view=home` · `components/storefront/store-home-v2.tsx` | #2484 | 일부 | 즐겨찾기·지난 주문·마감·입금 안내 반영. 단가표·묶음 진입 순서와 혜택 슬롯 OFF 기본값 대조 남음 |
| 04 | 매장 주문 | `components/storefront/store-order-pos-grid.tsx` · `store-order-dock.tsx` | #2500 | 일부 | 수량·담은 품목 반영. 주문 그리드 자체 검색칸·44px 분류 칩·하단 장바구니 고정 위치 대조 남음 |
| 06 | 직원 지도 | `/mobile/map` · `components/mobile-map-sheet.tsx` | — | 미착수 | 상태 핀·하단 상세 시트 대조 전. 지도 본체는 관제탑 영역이라 이번 배정에서 제외 |
| 07 | 기사 오늘 | `app/mobile/today/page.tsx` · `components/mobile-route-action-panel.tsx` | #2564 | 일부 | 정류장 → 촬영 진입만 반영. 진행률 막대·길찾기·미완료 진입 배치 대조 남음 |
| 08 | 영업 기록 | `components/mobile/sales/sales-activity-list.tsx` | #2551 | 일부 | 활동 종류 필터 반영. "최근 7일 / 재연락" 구분과 대상 없음일 때 기록 버튼 무반응 남음 |
| 08_1 | 기록 상세 | `components/mobile/sales/activity-memo.tsx` | #2553 (#2567) | 일부 | 메모 방문 종류 반영. 선택 활동 메모 확인은 #2567 열림 |
| 09 | 내 매장 | `components/store-information-panel.tsx` | #2526 | 일부 | 배송지·구성원 바로가기 반영. 알림 설정 카드 진입 없음(`store-notification-settings.tsx`가 연결 안 됨) |
| 10 | 배송 사진 촬영 | `components/mobile-delivery-proof-panel.tsx` | — | 미착수 | 촬영 수·전송 대기 표시·한 손 조작 배치 대조 전 |
| 10_1 | 사진 확인 | `components/mobile-delivery-proof-panel.tsx` | (#2552) | 일부 | 선택 사진 미리보기 PR 열림. 재촬영·사진 구분·메모 남음 |
| 11 | 매장 주문 내역 | `components/storefront/store-history-v2.tsx` | #2522 | 일부 | 상태·상세·다시 담기 반영. 카드에서 거래명세서 진입 없음 |
| 12 | 매장 데이터 | `components/storefront-workspace.tsx` · `storefront/store-order-summary.tsx` | #2549 | 일부 | 기간 비교 반영. 불러온 쪽 기준이 아닌 월 전체 집계·가격 추이 남음 |
| 13 | 메뉴 원가 | `components/store-cost-panel.tsx` | — | 미착수 | 원가율·목표 원가율·재계산 표시 없음 |
| 14 | 거래명세서 | `components/orders/store-order-detail.tsx` | #2550 | 일부 | 품목·전표 합계 반영. 공급가·세액 분리 근거와 매장 쪽 진입은 미확인 |
| 15 | 촬영 매장 선택 | `components/mobile-route-list.tsx` | (#2566) | 일부 | 오늘 코스 검색 PR 열림. 리드 검색 쪽 선택은 남음 |
| 16 | 배송 미완료 | `components/mobile-delivery-proof-panel.tsx`(부재·사유) | — | 미착수 | 사유 칩·사진·저장 뒤 다음 방문처 이동을 한 화면으로 대조 전 |
| 17 | 리드 상세 | `components/mobile-sales-workspace.tsx` 안 | — | 미착수 | 전용 상세(상태·연락·활동·메모) 화면/시트 없음 |
| 18 | 주문 확인 | `components/storefront/store-order-review.tsx` | #2560 | 완료 | 운영 직접 비교만 남음 |
| 19 | 배송지·구성원 | `components/store-member-management-panel.tsx` | (#2565) | 일부 | 초대 권한 서버 일치 PR 열림. 적재 정보·역할별 접근 남음 |
| 20 | 적재 위치 수정 | `components/mobile-loading-attachment-panel.tsx` · `mobile-store-access-password.tsx` | — | 미착수 | 사진·위치 수정·비밀번호 가림 배치 대조 전 |
| 21 | 단가표 보기 | `components/store-received-documents.tsx` · `store-price-search.tsx` | — | 미착수 | 적용일·검색·단가 숨김·주문으로 이동 대조 전 |
| 22 | 주문 접수 완료 | `components/storefront/store-order-receipt.tsx` | #2563 | 완료 | 운영 실측만 남음(PC는 부품 시험만) |

### 2-2. CX-R5 시안 5장 (`docs/design/stitch/cx-r5/`, #2469)

| 시안 | 구현 위치 | 병합 PR | 상태 | 남은 차이 |
| --- | --- | --- | --- | --- |
| employee-leads-390 | `components/mobile-sales-workspace.tsx` | #2478 #2514 | 완료 | 위 01의 "오늘 연락 수"는 원본 24개 쪽에서 추적 |
| employee-orders-390 | `components/order-inbox-workspace.tsx` | #2479 | 완료 | — |
| store-home-390 | `components/storefront/store-home-v2.tsx` | #2484 | 완료 | — |
| store-order-390 | `components/storefront/store-order-pos-grid.tsx` | #2500 | 완료 | — |
| store-benefit-banner-390 | `components/store/store-benefit-slot.tsx` · `app/store/benefits/page.tsx` | (#2450 SQL 초안만) | 일부 | 혜택 화면이 `StoreAppShell`·하단 5칸 메뉴 없이 자체 `<h1>`을 그림(7절 위반). 광고 테이블은 초안 상태라 운영 OFF 유지 |

## 3. 디자인 규칙 위반 (모바일 범위)

자동 검사는 기준선 방식이라 **기존 위반은 통과로 나온다.** 아래는 모바일 범위에서 실제로 남아 있는 것이다. PC 전용 화면(`store-order-settings-workspace.tsx`, `store-grade-drawer.tsx` 등 고객사 설정)과 공용 부품 내부(`components/ui/mobile|store/*`의 `<button>`)는 제외했다.

| 순위 | 규칙 | 파일:줄 | 내용 | 고치는 방향 |
| --- | --- | --- | --- | --- |
| 1 | 누름 영역 44px | `components/mobile-route-list.tsx:173` | 정류장 전화 링크 `h-10 w-10`(40px) | `mobileButtonClass({ variant: "secondary", size: "sm" })` 정사각 44px |
| 2 | 직접 만든 버튼 · 44px | `components/mobile-driver-sales-stops.tsx:165` · `components/mobile-route-bulk-complete.tsx:51` | 되돌리기 `<button className="min-h-10 bg-white …">` | `MobileButton variant="ghost" size="sm"` |
| 3 | 직접 만든 주 버튼 · 색 코드 | `components/mobile-sales-workspace.tsx:884` · `:467` | `Link bg-teal-700 min-h-10`(40px) / 지도 표시 `#7c3aed`(보라)·`#0f766e` | `mobileButtonClass` 링크 / 색은 `lib/design/colors.ts` 값으로 |
| 4 | 직접 만든 탭·표 | `components/storefront-workspace.tsx:1077` · `:1440` · `components/store-order-history.tsx:37` | 하단 탭 `<button className="min-h-14 …">`, 최근 주문 `<table>` | `TabButton` / 휴대폰은 `CommonDataTable` 카드 전환 |
| 5 | 직접 만든 버튼 · 색 코드 | `components/mobile-delivery-proof-panel.tsx:794` · `:819` · `:1163-1173` | 사진 삭제·결과 선택 `<button>`, 사진 도장 그리기 색 코드 5개 | `MobileChip`·`MobileButton` / 도장 색은 `lib/design/colors.ts` |
| 6 | 직접 만든 버튼 | `components/mobile-driver-route-workspace.tsx:91` · `app/mobile/field/contact-entry-panel.tsx:156` · `components/mobile-accordion-step.tsx:50` · `components/mobile-quote-builder.tsx:339` | 지도 보기 알약 버튼·주 동작·접기 버튼·사진 삭제 | `MobileButton`(지도 보기는 `secondary sm`) |
| 7 | 직접 만든 버튼(매장) | `components/storefront/store-order-grid-card.tsx:84` · `components/storefront/store-fixed-board-order-list.tsx:56` | 밑줄 글자 버튼·발주판 빼기 | `StoreButton variant="soft"` / `IconActionButton`(Trash2) |
| 8 | 색 코드 | `app/mobile/register/page.tsx:13` · `app/mobile/join/page.tsx:34` | `bg-[#f5f7fb]` · `bg-[#111827]` | `--maju-canvas` · `--maju-sidebar` 변수 |
| 9 | 3-1절 부품 | 직원·기사 화면 14개 파일, PC `Button` 40곳(많은 순: `mobile-sales-workspace.tsx` 12 · `mobile-driver-sales-stops.tsx` 6 · `mobile-delivery-proof-panel.tsx` 5 · `mobile-route-list.tsx`·`mobile-register-workspace.tsx`·`mobile-map-sheet.tsx` 각 4) | 기사·직원 화면은 `MobileButton`만 쓰는 규칙 위반. `size="touch"`에 `min-h-10 text-xs`를 덧씌운 곳 있음(`mobile-map-sheet.tsx:87-88`, `mobile-quote-builder.tsx:304`, `mobile-sales-workspace.tsx:790`, `mobile-delivery-proof-panel.tsx:952`) | 화면 정리 PR마다 그 화면 파일만 `MobileButton`으로 |
| 10 | 화면 틀 | `app/store/benefits/page.tsx:20-21` | 매장 화면인데 `StoreAppShell` 없이 자체 `<h1>`·돌아가기 링크 | `StoreAppShell`로 감싸 제목·하단 메뉴를 틀이 그리게 |
| 참고 | 직접 만든 `<button>`(공용 부품 내부) | `components/ui/mobile/*`, `components/ui/store/store-button.tsx`, `components/storefront/first-order/cart-sheet.tsx:25`(배경 닫기) | 공용 부품의 구현 자체이거나 화면 밖 배경 클릭이라 위반으로 세지 않음 | — |

- 12px 미만 글자·금지 색 계열·큰 모서리는 모바일 범위에서 0건이다. 휴대폰 화면의 `text-xs`(12px)는 447곳으로, "휴대폰 보조 글자 13px 이상" 기준과는 차이가 있다. 이것은 화면별 정리 때 함께 본다(기능 PR에서 일괄 수정 금지).

## 4. 병렬 작업 제안 (한 PR = 한 화면, 03·05·06·07방)

원칙: 최신 main 기준, 한 파일은 한 번에 한 방만. `lib/store.ts`, `components/sales-route-map-workspace.tsx`, `components/permit-leads-view.tsx`, 메뉴·백엔드 계약·중앙 체크리스트(`docs/design/stitch/mobile-24/CHECKLIST.md`, #2572 진행 중)는 배정하지 않는다. 열린 PR이 쥐고 있는 파일(#2552 `mobile-delivery-proof-panel.tsx`, #2565 `store-member-management-panel.tsx`, #2566 `mobile-route-list.tsx`, #2567 `sales-activity-list.tsx`)은 그 PR 병합 뒤에만 시작한다. 같은 방 안에서 같은 파일을 쓰는 작업은 표의 순서대로 하나씩 한다.

| 방 | 순서 | 화면 | 파일(이 파일만) | 할 일 | 시작 조건 |
| --- | --- | --- | --- | --- | --- |
| 03 | 1 | 04 매장 주문 | `components/storefront/store-order-pos-grid.tsx` · `components/storefront/store-category-filter.tsx` | 그리드 검색칸 `SearchInput` 44px, 분류 `StoreChip` 44px, 하단 장바구니 고정 위치를 시안과 맞춤 | 바로 |
| 03 | 2 | 11 매장 주문 내역 | `components/storefront/store-history-v2.tsx` | 완료 주문 카드에 거래명세서 보기 진입(서버 근거 있는 금액만) | 바로 |
| 03 | 3 | 21 단가표 보기 | `components/store-received-documents.tsx` · `components/store-price-search.tsx` | 적용일·검색·단가 숨김 유지·"이 단가로 주문" 이동 | 바로 |
| 03 | 4 | 03 매장 홈 | `components/storefront/store-home-v2.tsx` | 단가표·묶음 진입 순서 정리, 혜택 슬롯 기본 OFF 시험 | 바로 |
| 03 | 5 | 규칙 4번 | `components/storefront-workspace.tsx`(1077·1440줄만) · `components/store-order-history.tsx` | 하단 탭 `TabButton`, 최근 주문 `<table>` → 공용 표 | 03-1~4 병합 뒤(공유 큰 파일이라 마지막) |
| 05 | 1 | 17 리드 상세 | 새 `components/mobile/sales/lead-detail-sheet.tsx` + `components/mobile-sales-workspace.tsx`(열기 연결만) | 상태·연락·활동·메모 한 시트, `BottomSheet`·`MobileButton` | 바로 |
| 05 | 2 | 01 직원 리드 | `components/mobile-sales-workspace.tsx` | 상단 "오늘 연락 n곳" 수, 목록↔지도 `TabButton segment` 전환, 884줄 링크·467줄 색 코드 정리 | 05-1 병합 뒤 |
| 05 | 3 | 08 영업 기록 | `components/mobile/sales/sales-activity-list.tsx` | 최근 7일·재연락 구분, 대상 없을 때 기록 버튼 안내 | #2567 병합 뒤 |
| 05 | 4 | 02_1 직원 매장 상세 | `components/mobile/driver/stop-order-items.tsx` + 새 `components/mobile/driver/stop-detail-sheet.tsx` | 적재 위치·최근 배송·활동을 한 상세에 | 바로(06-4와 `app/mobile/today/page.tsx`를 동시에 건드리지 않게 05가 먼저) |
| 06 | 1 | 10 배송 사진 촬영 | `components/mobile-delivery-proof-panel.tsx` | 촬영 수·전송 대기·한 손 조작, 794·819줄 `MobileChip`/`MobileButton`, 도장 색 `colors.ts` | #2552 병합 뒤 |
| 06 | 2 | 16 배송 미완료 | `components/mobile-delivery-proof-panel.tsx`(부재·사유 구역) | 사유 `MobileChip`·사진·저장 뒤 다음 방문처 | 06-1 병합 뒤 |
| 06 | 3 | 20 적재 위치 수정 | `components/mobile-loading-attachment-panel.tsx` · `components/mobile-store-access-password.tsx` | 사진·위치 수정·비밀번호 가림 | 바로 |
| 06 | 4 | 07 기사 오늘 | `components/mobile/driver/next-stop-card.tsx` · `components/mobile-driver-sales-stops.tsx` · `components/mobile-route-bulk-complete.tsx` | 진행률·길찾기·미완료 진입 배치, 되돌리기 버튼 `MobileButton` | 바로 |
| 06 | 5 | 15 후속 · 규칙 1번 | `components/mobile-route-list.tsx` | 전화 링크 44px, 리드 검색 선택 | #2566 병합 뒤 |
| 07 | 1 | 09 내 매장 | `components/store-information-panel.tsx` · `components/store-notification-settings.tsx` | 알림 설정 카드 진입, 카드마다 주 동작 하나 | 바로 |
| 07 | 2 | 19 후속 | `components/store-member-management-panel.tsx` | 적재 정보·역할별 접근 | #2565 병합 뒤 |
| 07 | 3 | 혜택 배너(CX-R5) | `app/store/benefits/page.tsx` · `app/store/benefits/benefit-consultation.tsx` | `StoreAppShell`로 감싸 자체 `<h1>` 제거, 하단 메뉴 유지. 광고 OFF 기본값 그대로 | 바로 |
| 07 | 4 | 13 메뉴 원가 | `components/store-cost-panel.tsx` | 원가율·목표·재계산 표시(서버 계산 값만) | 바로 |

배정하지 않은 것: 06 직원 지도(관제탑 지도 영역), 12 매장 데이터 후속(`storefront-workspace.tsx`를 03-5가 쓰므로 그 뒤 04방), 14 거래명세서 후속(공급가·세액 서버 근거 확인이 먼저), 규칙 8번 가입 화면 색 코드(`app/mobile/register|join`, 작은 단독 PR로 아무 방이나 03~07 끝난 뒤).

각 PR 공통 완료 조건: 디자인 규칙 3줄 체크, 390·1440 캡처 전/후, `node scripts/check-design-rules.mjs` 통과(해당 파일 숫자가 줄면 `--update`), 합성 데이터만, 단가 비공개·권한·광고 스위치 유지.
