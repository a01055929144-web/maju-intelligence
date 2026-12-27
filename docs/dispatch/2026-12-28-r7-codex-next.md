# 2026-12-28 7차 — Codex 지시서 (관제탑 Claude Code)

기준: 2026-12-28 08:15 KST, main `#2384` 이후. 운영 배포 `dpl_GCsrLnra…`(main 85a1d84f) + DB 적용 4건(아래).
규칙 그대로: 한 PR = 한 고객 행동, `Ponytail: 사용함` 첫 줄, Files 밖 수정 금지, 디자인 시스템만, 운영 DB 변경은 초안+down+PG17 → 대표 승인 문구 → 관제탑/승인받은 쪽 적용.

## 0. 지금 운영 상태 (6차 보고와 달라진 점)

| 항목 | 상태 |
|---|---|
| 새 QR 가입 매장 "테스트" | QR → 카카오 → 매장 등록 → 배송 정보 → **첫 주문 접수(12/28 04:01, 27,230원, 배송 12/29, 04:09 접수 처리)** |
| 리드 연결 | 리드 105f9788 생성·연결, 주문 1건. 매장 `registration_pending`, 가격 공개 `pending`, 거래처 검토 `confirmed` |
| DB 적용 (12/27~28) | ① 상세주소 선택 허용(`20261227-public-owner-detail-optional`) ② 매장 프로필 자동 연결 + 트리거(`20261228-store-account-profile-ensure`) ③ `/store` 시간 초과 수정 — 상품 목록은 50건만 가격 계산(`20261228-store-catalog-page-first`) ④ 문의 알림 제약(`2026-12-27-cx-n1-store-inquiry-notification`) — 기록은 `docs/work-orders/db-approval/2026-12-2[78]-*` |
| 배포된 화면 수정 | 저장하고 버전 확정(#2366), 매장 정보 기본값(#2371), 첫 주문 버튼 맨 위(#2380), 주문 화면 행사 맨 위·배지·주문번호 숨김(#2382) |
| 6차 Ready 10건 | #2357 #2358 #2359 #2360 #2372 #2373 #2374 #2375 #2377 #2378 **모두 병합·배포** |
| 매장 홈 10초 초과 | **원인 확정·수정**: `store_member_catalog_v2`가 품목 945개 전부 `self_order_price_v2`(받은 문서 전체 파싱) 후 자름 |

## 1. 마무리할 것 (작은 확인·정리)

| ID | 방 | 할 일 | Files | 완료 조건 |
|---|---|---|---|---|
| CX-P0 | 00 | 공용 체크리스트·현황판을 0절 상태로 갱신(T1 부분→2매장, S2·S5 진행, 매장 홈 시간 초과 원인 확정). 오래된 초안 7건(#2065 #2064 #2062 #1865 #1770 #1672 #1556) 유지·수정·종료 판정표 | `docs/work-orders/2026-11-08-stage-checklist.md`, `docs/dispatch/board/*` | 판정표 + 근거 링크, 종료는 관제탑에 목록만 |
| CX-P1 | 08 | 새 문의 → 직원 알림 1건 실제 확인(대표가 /c/js에서 문의 1건 남김) — `company_notifications`(store_inquiry) 저장·회사 알림 목록 표시·읽음 처리 대조. 직원 휴대폰 푸시 경로가 store_inquiry를 보내는지 읽기 점검(안 보내면 설계만) | 읽기 전용 + `docs/qa/2026-12-28-cx-p1-inquiry-alert.md` | 알림 1건·읽음 1건 근거, 푸시 여부 판정 |
| CX-P2 | 09 | 첫 주문 실제 흐름 SELECT 묶음(#2358)을 "테스트" 매장 주문 44a6a64f…로 실행해 문의·가입·리드·주문·반응 숫자 대조표 | `docs/qa/2026-12-28-first-order-live-result.md` | 숫자 대조표(전화·주소 원문 금지) |

## 2. 진행할 것 (병렬, 파일 안 겹침)

| ID | 방 | 고객 행동 | Files (이것만) | 핵심 |
|---|---|---|---|---|
| CX-Q1 | 09 | 점주가 품목 많이 담아도 장바구니·주문 확인이 느려지지 않는다 | `docs/sql-drafts/20261228-cx-q1-*.sql`(+down, PG17), 필요 시 `lib/pricing/*` 한 파일 | `self_order_price_v2`→`received_document_price_candidates_v1`가 **품목마다 받은 문서 전체를 다시 파싱**. 주문 제출·장바구니 가격·`received_document_products_v1` 경로 측정(운영 읽기 전용, 945품목·50품목 장바구니) → 후보를 한 번만 계산하는 SQL 초안. 결과 동일성 PG17 테스트(12/28 `store-catalog-page-first` 테스트 방식) |
| CX-Q2 | 06 | 확인 전 매장이 홈·단가 화면에서 같은 말을 본다 | `components/store-relation-preview*.tsx`, `components/storefront/first-order/store-home-checklist.tsx` | 홈 "주문은 지금 미리 보낼 수 있어요" vs 단가 화면 "주문은 확인 뒤에 가능합니다" 모순, "아직 보여 드릴 상품이 없습니다" 바로 아래 가격 목록 노출. 실제 동작(주문 가능·받은 단가표 가격 표시)에 맞춰 문구 하나로. 390/1440 e2e |
| CX-Q3 | 07 | 고객사가 QR 가입 매장을 [매장 확인]하면 가격이 열린다 | 읽기 전용 점검 → 필요 시 `lib/store/*confirm*` 한 파일 + 테스트 | 프로필 자동 연결 후 `confirm_new_store_account_v1`가 "테스트" 매장에서 막히지 않는지 합성 재현. 가격 공개 `pending`인데 받은 단가표 가격이 주문 화면에 보이는 것이 의도(받은 문서 가격)인지 판정·문서화 |
| CX-Q4 | 01 | 기사가 12/29 "테스트" 매장 배송을 도착·완료로 남긴다 (T6) | 시험 계획 `docs/qa/2026-12-28-t6-test-order.md`만 | 테스트 주문 44a6a64f… 코스 배정은 **대표 지시 전 금지**. 지정 기사 단말 기록 순서·확인 SELECT만 준비 |
| CX-Q5 | 04·02 | 판매조회 파일 26곳이 기본 기사·호차로 코스에 들어간다 (T5) | 기존 #2368 경로, 파일 대조 표 `docs/qa/2026-12-28-t5-file-match.md` | 이카운트 거래처 목록 파일 도착 전에는 불일치 13곳 대조 표·매칭 규칙만. 실코스 확정은 대표 지시 대기 |
| CX-Q6 | 03 | 테스트 주문 입금 안내 금액 = 전표 금액 (T8 준비) | `docs/qa/2026-12-28-t8-test-order.md` | 27,230원(과세 17,300 + 세 1,730 + 면세 8,200)과 안내·전표·원장 계산 대조 SELECT. 실입금 기록은 대표 지시 전 금지 |
| CX-Q7 | 05 | (#1865 사진 위치) 충돌 정리 또는 종료 제안 | `docs/qa/2026-12-28-cx-q7-1865.md` | main 기준 재작성 가능 여부·범위만 |

## 3. 관제탑(Claude Code)이 직접 하는 것 — 위 파일과 안 겹침

**12/28 08:20 대표 현장 지적 (관제탑 우선 처리, Codex는 아래 파일 건드리지 말 것)**
- CC-F13 매장 휴대폰 아래 메뉴(홈·주문·주문 내역·내 매장): 화면에 고정 + 눌러도 이동 안 됨 → `components/storefront-workspace.tsx`, `components/store-portal.tsx`의 하단 메뉴만
- CC-F14 리드 동선 걸어서·차 둘 다 거리·시간 부정확(목록 줄마다 직선거리 30m·0m, "걸어서" 표기 고정 의심) → `domains/route/time-budget-route.ts`, `domains/route/nearby-visit-route.ts`, `components/mobile-sales-workspace.tsx` 동선 부분
- CC-F15 지도 목록 업종 필터(양식)에 중식·한식 섞임 — DB 업종 값은 맞음(보배반점=중식). 동선(가는 길) 후보를 받을 때 지역·업종 필터가 빠진 것으로 의심 → 같은 파일 동선 후보 부분 + 해당 API 한 곳

- CC-F11 문의 목록 [리드 열기] (`components/store-inquiry-list.tsx`) — M1(#2360) 병합됨
- CC-F12 인사이트 직원별·지역별 (`components/drop-funnel-section.tsx`, `app/insights/page.tsx`) — M2(#2357) 병합됨
- 리드 화면 "카카오 가입 · 주문 중" 배지·퍼널 숫자 운영 확인, `/store` 응답 시간 감시
- SQL 승인·적용·기록, 묶음 배포

## 4. 공통 금지

운영 주문·코스·입금 쓰기, 테스트 데이터 삭제(T9 보류), 실제 전화번호·주소 원문을 PR·스크린샷에 넣기, 단체 문자·스크래핑, 06:00–07:30 KST 운영 데이터 변경.
