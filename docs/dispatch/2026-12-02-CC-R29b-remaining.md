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

## 3-1. 끼워 넣기 (대표 12/02 09:16) — **CC29-17 매장 규모 기준 통일 (평 + ㎡)** · 지금 하던 PR 다음에 바로
**문제**: 리드 목록은 15/40평(소·중·대), 지도는 10/20/30평 + 스위치(`NEXT_PUBLIC_LEAD_STORE_AREA_ENABLED`, 운영에 없음 → 지도 규모 칩 "준비 중")로 따로 놂.
**기준(하나로)** — 1평 = 3.3058㎡, 저장은 지금처럼 `store_area_sqm`(㎡, 소수 2자리). 경계는 **아래 포함·위 미포함**, ㎡ 경계값은 `pyeongBoundaryToStoredSqm`(기존 함수) 그대로.

| 값 | 이름 | 평 | ㎡ |
|---|---|---|---|
| `xs` | 초소형 | 10평 미만 | 33.06㎡ 미만 |
| `s` | 소형 | 10~20평 | 33.06~66.12㎡ |
| `m` | 중형 | 20~30평 | 66.12~99.17㎡ |
| `ml` | 중대형 | 30~50평 | 99.17~165.29㎡ |
| `l` | 대형 | 50~100평 | 165.29~330.58㎡ |
| `xl` | 초대형 | 100평 이상 | 330.58㎡ 이상 |
| `unknown` | 면적 미확인 | — | 값 없음·0·이상치 |

- **표시**: 칩·선택지 `소형 · 10~20평 (33~66㎡)`, 매장 카드·상세 `규모 18평 (59.5㎡)`(평 정수 반올림, ㎡ 소수 1자리). 판정에는 반올림 값을 쓰지 않음(기존 원칙).
- **여러 개 선택 가능**(예: 소형+중형). 지도 팝오버·리드 목록·모바일 지도 모두 같은 칩.
- **함수 한 곳**: `domains/lead/store-area.ts`에 `STORE_AREA_SIZE_CLASSES`(위 표) · `classifyStoreArea(sqm)` · `formatStoreArea(sqm)` 추가. `permit-leads-view.tsx`의 `getLeadSizeBucket`(15/40평)과 지도 `STORE_AREA_RANGE_OPTIONS` 선택지는 이것으로 바꿈.
- **옛 값 호환**(저장된 지도 필터·URL): `lte10`→xs · `lte20`→xs,s · `lte30`→xs,s,m · `gte30`→ml,l,xl · `10to100`→s,m,ml,l 로 읽어서 변환(옛 리드 목록 small/medium/large는 저장 안 되는 화면 상태라 변환 불필요). `isStoreAreaInRange`·`StoreAreaRange`는 지우지 말고 변환에만 사용.
- **스위치 제거**: `LEAD_STORE_AREA_FEATURE_ENABLED` 게이트를 지도 필터에서 뺌(리드 목록과 동일하게 항상 사용). 상수 자체는 다른 곳(쓰기 `storeAreaWriteFields` 등)이 쓰는지 확인 후 그대로 둠.
- **파일 소유**: `domains/lead/store-area.ts`, `domains/lead/map-filters.ts`, `components/map/map-filter-popover.tsx`, `components/map/map-filters-bar.tsx`, `components/permit-leads-view.tsx`(규모 부분만), `components/sales-route-map-workspace.tsx`(규모 칩 부분만), 모바일 지도 필터.
- **시험**: 경계값(33.05/33.06/66.12/99.17/165.29/330.58㎡)·미확인·옛 값 변환 단위 시험 + 지도 1440/390에서 규모 칩 선택 시 걸러지는 e2e. 기존 시험 약화 금지.
- DB·플래그 없음.

## 4. 하지 않는 것
대체 품목·시장사입(문서만) · MAJU 소속 알바 · 다른 업체 겹침 · 성과 측정(지역 기준, 나중 CC29-16b) · 매장 주문 2단계 S4~S7(이 목록 끝난 뒤 별도 지시) · CX-166 매출처·매입처 통일(Codex 복귀 후).

## 5. 공통 금지
운영 DB·플래그·배포 · `lib/store.ts` 새 함수 · 시험 약화·기존 e2e 문구/요소 수 줄이기 · 실제 거래처·단가·연락처 · 비밀값 출력 · 매장 화면 매입가.
