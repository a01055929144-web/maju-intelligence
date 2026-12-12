# R29b — Claude Code 남은 작업 지시서 (12/2 01:15, 관제탑) — **이 문서 하나만 보고 진행**

> `2026-12-01-CC-R29-claude-code.md`는 길어져서 기록용으로만 둔다. 이 문서가 남은 일의 **유일한 목록**이다(R29의 0절 "속도·충돌 규칙"은 그대로 유효).
> 역할: Claude Code = 구현·시험·PR / 관제탑 = 검토·병합·SQL 검토·운영 DB 적용(승인 후)·배포(대표 "배포해" 후).

## 0. 중복 작업 막는 규칙 (새로 추가)
1. **작업을 시작할 때마다** `git fetch origin && gh pr list --state open --author @me` + `git ls-remote --heads origin 'claude/cc29*'` 로 이미 있는 브랜치·PR 확인. 같은 ID 브랜치가 있으면 **새로 만들지 말고 그 브랜치에서 이어서**.
2. **동시에 열린 화면 PR은 1개**(SQL PR은 따로 1개까지 허용). 앞 화면 PR이 병합되기 전에 다음 화면 작업을 시작해도 되지만 **아래 "파일 소유" 표에서 겹치는 파일이면 기다린다.**
3. PR을 올리면 관제탑에 `CC29-xx PR #번호 head 앞7자리` 한 줄. 관제탑이 병합/수정 요청을 PR 댓글로 남긴다 — **다음 작업 시작 전에 열린 내 PR의 댓글 확인**.
4. SQL·시험 파일은 **파일 쓰기 도구로만**(heredoc 금지 — `\--` 사고 2번).
5. 브랜치 `claude/cc29-promo-audience`는 11/11 옛 브랜치(이번 작업과 무관) — 건드리지 않음.

## 1. 끝난 것 (다시 하지 않음)
01 #1621 · 02 #1622(DB 적용) · 03 #1624 · 04 #1628 · 05① #1636(DB 적용 12/2 00:59) · 09 #1644 · 13 #1633 · 13b① #1646 · (관제탑) #1620 출고 준비 메뉴 · #1626 호차 기사 배송 완료 · #1645 기사 출고 준비 열기.

## 2. 지금 열려 있는 것
| ID | PR | 상태 | 할 일 |
|---|---|---|---|
| 06 ① 공용 장바구니 SQL | #1638 | ✅ 병합·운영 적용 12/02 03:41 | 06② 화면 시작 가능 |
| 13b②-b 일부 [배송 완료] 두 번·문제 3버튼 | #1650 | CI 진행 중 | 관제탑 검토·병합. **이어서 아래 2번(13b②-b 나머지)** |

## 3. 남은 작업 — 순서대로 (한 줄 = PR 1개)
| 순서 | ID | 내용(자세한 규칙은 R29 문서의 같은 ID 절) | 파일 소유(이 작업 동안 다른 작업이 건드리지 않음) | DB |
|---|---|---|---|---|
| 1 | **13b②-a** 메뉴·권한 (지금 13b 작업 중이면 **2번부터** 해도 됨 — 둘은 파일이 안 겹침) | 공용 하단 메뉴(`BottomNav`)로 기사·영업 통일 + `menu-by-permission`을 PC 사이드바·모바일 하단 메뉴에 연결 + 서버 권한 확인 보강(배송 완료·리드 기록·주문 확인·금액 응답) + 새 직원 기본 묶음 "전체"(직원·권한 변경만 끔) + 알바(`temporary`) 제한(배정된 일만·금액 숨김·전화 버튼만·만료 3일 전 알림) + 위쪽 "배송/신규/영업/가는 길" 칩·"배송 화면" 버튼 정리 | `components/ui/mobile/bottom-nav.tsx`, `lib/customer-navigation.ts`, `domains/organization/*`, `app/dashboard/settings/staff*`, 모바일 페이지 머리줄 | 없음(`ROLE_PERMISSIONS_ENABLED` 운영 켜기 방법은 PR 본문에) |
| 2 | **13b②-b 나머지** 기사 카카오퀵식 홈 | (#1650에서 끝난 것: 큰 버튼 두 번·문제 3버튼 — 다시 하지 않음) 다음 정류장 카드 하나(매장·주소·적재·출입·품목 n · [길안내] [전화] · 큰 [배송 완료]) · 받은 수량 기본=주문 수량, 다를 때만 [수량 다름]으로 펼침 — **`cx65`는 [수량 다름]을 누른 뒤 입력칸을 확인하도록 바꿔도 됨(단언 개수·내용 유지, 약화 아님)** · [부재]는 품목·수량 입력 없이 저장 가능하게(서버 검증에서 `reason=absent`만 예외, 나머지 문제 배송 필수값 그대로) · 길게 눌러 순서 바꾸기(저장 API 없으면 "남은 것") | `app/mobile/today/*`, `components/mobile-delivery-proof-panel.tsx`(새 부품은 `components/mobile/driver/*`로 분리) | 없음 |
| 3 | **13b②-c** 위치 인증·대기열 | `domains/field/geofence.ts`를 배송 완료·현장 기록 저장에 연결(반경 안일 때만 버튼, 정확도 나쁨·좌표 없음은 저장 + "위치 확인 필요") · 회사 설정 300/500/1000(기본 500) · 고객사 화면 "위치 확인 필요" 표시 · 배송 완료·현장 기록 전송 대기열(IndexedDB, 멱등 키, "전송 대기 n건") | `domains/field/*`, `lib/offline-queue*`(새), 설정 화면 회사 탭 | 회사 설정 저장 칸이 없으면 **SQL PR 따로** |
| 4 | **16** 현장 컨택 v2 | 사진·명함 사진·준 자료 칩·만난 사람 칩·메모·번호 → field_record + lead_action(contact, follow_up_at) + 연락처 출처 · 재컨택일 규칙 · **영업 기록 화면 "재컨택" 목록** · 같은 회사 안 "오늘 10:20 김OO 방문" · 알바 제한 · 위치 인증(3번 사용) · 플래그 `FIELD_CONTACT_V1` | `app/mobile/field/*`, `domains/lead/follow-up-rule.ts`(새), 영업 기록 화면 | 없음 |
| 5 | **14** 매장 모바일 | 하단 4칸 홈·주문·주문 내역·매장 · 홈 "오늘 배송"(1호차 · n곳 전 · 약 n분) + [지난번이랑 똑같이 주문] · 주문 3단계(품목 → 장바구니 시트 → 주문하기, 04의 `components/storefront/*` 상태·계산 재사용) · 주문 내역 카드 → 시트, [다 받았어요]/[다르게 왔어요] | `components/store-app-shell.tsx`, `components/storefront/*`, `components/store-order-history.tsx` | 없음 |
| 6 | **15** 고객사 모바일 | `CustomerAppShell` 390px + `COMPANY_MOBILE_V1`: 하단 오늘·주문·코스·더보기 · 오늘 = 확인할 것(새 주문·주문 변경·확인 필요 정류장·배송 문제·수량 다름·재컨택) · 주문 카드 → 시트 → 큰 버튼 하나 · 코스 지도 + 호차 진행 · 종 아이콘 알림 시트 · PC 지도 "근무 중 N명" → 배송 중 기사만 | `components/customer-app-shell.tsx`, `app/dashboard/*` 모바일 분기 | 없음 |
| 7 | **05②** 품목 요청사항 화면 | 장바구니 패널(04)·모바일 시트(14)의 줄마다 "요청 추가" → 제출 성공 직후 `set_store_order_line_requests_v1`(운영 적용됨) 호출, 실패 시 "요청사항만 다시 저장" · 고객사 주문 상세에 "매장 요청" 배지(`memo_source='store'`) · 플래그 `STORE_LINE_REQUESTS` | `app/api/storefront/route.ts`, `components/storefront/storefront-cart-panel.tsx` | 없음(적용됨) |
| 8 | **06②** 공용 장바구니 화면 | 06① 운영 적용 뒤. 로그인 매장 구성원만 공용 장바구니(토큰 링크는 브라우저 저장 그대로) · 처음 한 번 합치기 · 15초 다시 읽기 · "김OO · 3분 전" · 충돌 시트 · "이미 주문됨 n개" · 접수 뒤 `clear_store_order_cart_v1` · 플래그 `STORE_SHARED_CART` | `components/storefront/*`, `app/api/storefront/*` 장바구니 경로 | 06① 승인 필요 |
| 9 | **07** 분류·최근 주문·즐겨찾기 | 전체 상품 분류 칸·칩(받은 단가표와 같은 함수) · [최근 주문] 탭 5건 다시 담기 · [즐겨찾기] 탭 | `components/storefront/*` | 없음 |
| 10 | **08** 주문 내역 공용화 | `components/orders/order-list-detail.tsx` 공용(고객사·매장, audience별 칸) · 배송 상태·사진·엑셀/인쇄 · 매장 홈 "오늘 배송" · 고객사 알림·배지에 `order_changed` "주문 변경" · 매장 알림(고객사 수량 조정·추가·완료) · 플래그 `STORE_ORDER_HISTORY_V2` | `components/order-inbox-workspace.tsx`, `components/store-order-history.tsx`, `components/orders/*`(새), `lib/order-notification-count.ts` | 매장 알림 표가 없으면 SQL PR 따로 |
| 11 | **12** 웹 푸시 발송 | `.github/workflows/order-push-cron.yml` 5분 → `/api/cron/order-push`(GitHub Secret `CRON_SECRET`, 값 출력 금지) · 고객사 "이 기기에서 알림 받기" 연결 확인 | `.github/workflows/*`, `components/order-push-settings.tsx` | 없음 |
| 12 | **10** 자동 주문 | 06② 뒤. 점주 설정 + 30분 전 알림 + 같은 제출 함수로 접수(멱등 `auto:<store>:<date>`) · 실행기 GitHub Actions 10분 · 플래그 `STORE_AUTO_ORDER`(매장에 켜기 = 대표 승인) | `app/api/cron/store-auto-order/*`(새) | **SQL PR**(설정 표) |
| 13 | **11** 선주문 배지 | 상품관리 분류 골라 일괄 "N일 전 HH:MM"(기존 `update-cutoffs`) · 매장 표 "선주문 · 배송 전날 14:00 마감" 배지 · 마감 지남 → 다음 가능 배송일 | `components/product-catalog-admin.tsx`, `components/storefront/store-order-table.tsx` | 없음 |

## 3-1. 끼워 넣기 (대표 12/02 09:16·09:24) — 지금 하던 PR 다음에 바로, 순서대로

### CC29-17 매장 규모 필터 — (09:27 Claude Code가 6단계 분류 도메인을 먼저 만듦 → **분류 표·칩은 쓰지 않음**. 브랜치 `claude/cc29-17-store-area`를 이어받아 min/max 범위로 바꿈. 경계 계산·옛 값 변환·단위 시험은 살려서 재사용) **범위 슬라이더 하나 (평 ↔ ㎡ 전환)** · 09:24 대표: "정보가 많으면 복잡하니 부동산 앱 면적 필터처럼"
**문제**: 리드 목록은 15/40평 선택, 지도는 10/20/30평 + 스위치(`NEXT_PUBLIC_LEAD_STORE_AREA_ENABLED`, 운영에 없음 → 지도 규모 칩 "준비 중")로 따로 놂.
**화면(이것만)** — 칩을 누르면 작은 팝오버:
```
면적                                   [↻]   ← 초기화(전체)
20평~ ✎   [↻ ㎡]                            ← 현재 범위(초록) · ✎ 숫자 직접 입력 · 단위 전환 버튼(누르면 평↔㎡, 버튼엔 바꿀 단위 표시)
○━━━━━━━━●━━━━━━━━━━━━━━━━━━━━━━━━━━━━━●   ← 손잡이 2개 범위 슬라이더(선택 구간 초록)
최소   10평   20평   30평   40평   최대     ← 평일 때 눈금
최소   33㎡   66㎡   99㎡   132㎡  최대     ← ㎡일 때 눈금(같은 위치)
```
- 눈금 6칸: 최소 · 10 · 20 · 30 · 40평 · 최대(=제한 없음). 손잡이는 눈금에 딱 붙음. 아래쪽 문구·분류 이름(소형/중형…)·설명 없음.
- 현재 범위 표시: `20평~` · `~30평` · `10~30평` · ㎡면 `66㎡~` · `33~99㎡`. **지도 위 칩 글자도 같은 문구**(예: `20평~ ⌃`), 전체면 `면적`.
- ✎ 누르면 최소·최대 숫자 칸 2개(현재 단위). 눈금 사이 값(예: 15평)도 허용.
- 단위 전환은 **보여주기만** 바뀜(같은 범위). 마지막 단위는 브라우저에 기억(try/catch).
- 면적 미확인 매장: 범위를 고르면 빠짐(전체일 땐 보임). 별도 옵션 없음.
- 계산: 1평 = 3.3058㎡, 저장 `store_area_sqm`(㎡) 그대로, 경계는 최소 포함·최대 포함, ㎡ 경계값은 기존 `pyeongBoundaryToStoredSqm`. 판정에 반올림 값 안 씀.
- **함수 한 곳**: `domains/lead/store-area.ts`에 `StoreAreaFilter = { minSqm?: number; maxSqm?: number }` · `matchesStoreAreaFilter` · `formatStoreAreaFilterLabel(filter, unit)` · `formatStoreArea(sqm, unit)`. 리드 목록(`getLeadSizeBucket` 15/40평 선택 상자)·PC 지도·모바일 지도 **모두 같은 팝오버 부품** `components/map/store-area-range-filter.tsx`(새).
- 옛 값 호환(저장 필터·URL): `lte10`→~10평 · `lte20`→~20평 · `lte30`→~30평 · `gte30`→30평~ · `10to100`→10~100평(✎ 직접 입력 값으로). `StoreAreaRange`·`isStoreAreaInRange`는 지우지 말고 변환에만 사용.
- **스위치 제거(09:3x 관제탑 확정)**: 화면 `NEXT_PUBLIC_LEAD_STORE_AREA_ENABLED`(지도 칩)와 서버 `LEAD_STORE_AREA_ENABLED` **둘 다** 뺌 — ① `app/api/leads/permits/route.ts` 면적 조건 ② `lib/store.ts` 리드 목록 서버 조건(8410줄 부근) ③ `lib/store.ts` 인허가 수집 때 `store_area_sqm` 쓰기(7162·7169·7177줄 부근, `storeAreaWriteFields(..., enabled)`는 항상 true로 호출). `lib/store.ts`는 **기존 줄 수정만**(새 함수 금지). 운영 DB에 칸은 이미 있음(`business_permit_leads.store_area_sqm`).
- **데이터 현황(운영, 12/02 09:3x)**: 대표 회사 리드 14,070곳 중 면적 있는 곳 **254곳(1.8%)** — 쓰기 스위치가 꺼져 있어 수집 때 면적을 안 넣었기 때문. 스위치를 빼면 이후 수집분부터 채워짐. 기존 리드 채우기(백필)는 운영 데이터 변경이라 **이 PR에서 하지 않음** — 다음 정기 수집/재수집으로 채울지 대표 결정 후 관제탑이 진행.
- 그래서 범위를 고르면 미확인 매장이 대부분 빠짐 → 팝오버 아래 작은 회색 한 줄 "면적 정보 있는 매장 n곳 중"(n = 현재 보이는 리드 중 면적 있는 수)만 표시. 다른 설명 없음.
- 매장 카드·상세의 면적 표시: `18평` 한 줄(㎡ 단위 선택 중이면 `59㎡`). 괄호로 둘 다 쓰지 않음.
- 390px: 팝오버 화면 폭 맞춤, 손잡이 터치 영역 44px.
- 파일: `domains/lead/store-area.ts`, `domains/lead/map-filters.ts`, `components/map/store-area-range-filter.tsx`(새), `components/map/map-filter-popover.tsx`, `components/map/map-filters-bar.tsx`, `components/permit-leads-view.tsx`(규모 부분만), `components/sales-route-map-workspace.tsx`(규모 칩 부분만), 모바일 지도 필터.
- 시험: 경계(33.05/33.06/66.12/99.17/132.23㎡)·제한 없음·미확인·옛 값 변환·문구 단위 시험 + 1440/390 e2e(손잡이 이동 → 걸러짐, 단위 전환 → 결과 동일). 기존 시험 약화 금지. DB·플래그 없음.

### CC29-18 지도 마커·상호명 작게 (카카오맵처럼) · 09:24 대표: "지금은 상호명이 너무 크다"
**지금**: 리드·거래처 마커가 색 알약 안에 `번호 · 상호명` + 배지(N/S·등급·★)를 12px 굵게 넣어 지도를 가림(`components/kakao-address-map.tsx` 마커 HTML 1840~1980줄 부근).
**바꿀 모양**:
- **아이콘 핀** 24px 원(테두리 흰 2px, 그림자 작게) 안에 흰 아이콘 하나. 색 = 지금 종류 색 그대로(신규 리드·영업 중·거래처·완료 등). 모양으로 종류 구분 유지(신규 = 둥근 사각, 나머지 원).
- **상호명은 핀 아래 맨 글자**: 11px · 굵기 600 · 진회색(#334155) · 흰 글자 테두리(halo, `text-shadow` 4방향 또는 `-webkit-text-stroke` 대신 그림자) · 배경 상자 없음 · 가운데 정렬 · **최대 2줄, 한 줄 8글자 안팎에서 줄바꿈, 넘치면 …**. 지점명(예: "의정부점")은 둘째 줄.
- **배지 최소화**: 번호·등급·★·N/S 글자를 핀 밖으로 빼지 않음. 꼭 필요한 상태(확인 필요 !, 완료 ✓)만 핀 오른쪽 위 10px 점. 등급·★는 마커 누르면 나오는 카드에서만.
- **배송 코스 번호 핀**(정류장 순서)은 번호가 핵심이라 원 안 숫자 유지(24px), 상호명은 위와 같은 맨 글자.
- **확대 단계**: 많이 축소하면 상호명 숨기고 핀만(지금 `isCompactCustomerLevel` 기준 재사용), 묶음 마커는 그대로.
- **겹침**: 선택한 마커·확인 필요 마커가 위(기존 `marker-z-index.ts`).
- 접근성: 버튼 `title`·`aria-label`에 전체 상호명 + 상태(지금 title 문구 유지).
- 파일: `components/kakao-address-map.tsx`(마커 HTML 부분만), `components/map/customer-marker-label.ts`. 새 부품이 필요하면 `components/map/marker-html.ts`(새)로 분리.
- 시험: 마커 HTML 단위 시험(상호명 2줄 자르기·배지 규칙) + 기존 지도 e2e 그대로 통과(마커 개수·클릭 동작 유지). 1440/390 캡처를 PR에 첨부.
- DB·플래그 없음.

## 4. 하지 않는 것
대체 품목·시장사입(문서만) · MAJU 소속 알바 · 다른 업체 겹침 · 성과 측정(지역 기준, 나중 CC29-16b) · 매장 주문 2단계 S4~S7(이 목록 끝난 뒤 별도 지시) · CX-166 매출처·매입처 통일(Codex 복귀 후).

## 5. 공통 금지
운영 DB·플래그·배포 · `lib/store.ts` 새 함수 · 시험 약화·기존 e2e 문구/요소 수 줄이기 · 실제 거래처·단가·연락처 · 비밀값 출력 · 매장 화면 매입가.
