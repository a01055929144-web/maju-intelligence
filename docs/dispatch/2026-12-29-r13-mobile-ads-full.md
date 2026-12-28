# 13차 — 모바일 화면 적용 · 매장 제휴 광고 · 위치 정리 · 업로드 실사용 (2026-12-29 08:34 대표 지시)

기준 main 최신(광고 DB 운영 적용 #2473·#2474 포함) · 관제탑 작성
**대표 지시: Codex 토큰 리셋 전에 최대한 많이 진행.** 방마다 1번 작업이 끝나면 PR 올리고 바로 2번으로. 기다리지 말 것.

## 대표 결정 (그대로 따를 것)

1. PMF 단계 — 새 기능 범위는 기본 **공통**. 돈이 오가는 것만 **돈**(스위치 기본 OFF, 켜기는 대표 승인).
2. 모바일은 영업자·배송기사가 같이 쓴다(12/26). 영업 화면이 기본, 배송기사는 [오늘]만 더.
3. 매장 제휴 광고 = 상단 띠 1줄(자동 넘김) + "제휴 혜택" 모음 화면 + [상담 신청]. 과금은 **상담 건당**. 지역은 관리자가 만든 **지역 묶음**(시·군·구 + 동). 목록 중간 끼워 넣기 없음.
4. 화면 모양은 `docs/design/DESIGN_SYSTEM.md`만: 공용 부품, 주색 청록 하나, 버튼 PC 40/36 · 휴대폰 44/48, 12px 미만 글자 금지, 새 색·raw `<button>` 금지. `check-design-rules` 통과 필수.

## 이미 된 것

| 무엇 | 어디 |
|---|---|
| 동(행정동) 칸·채우기 — 리드·거래처·매장 | `administrative_dong` (#2452 #2460 #2462 #2463 #2468) |
| 리드 목록·지도 동 필터, 동 동선 담기 | #2459 #2464 #2470 |
| 광고 DB 표 3개 **운영 적용 완료** | `ad_region_groups` · `ad_store_benefits` · `ad_store_events` — 기록 `docs/work-orders/db-approval/store-ads.md`. 서버(service role)만 접근, 브라우저 직접 조회 금지 |
| 모바일 Stitch 시안 5장 | `docs/design/stitch/cx-r5/*.png` + 브리프 `docs/design/stitch/2026-12-29-mobile-brief.md` |
| 광고 설계 | `docs/design/2026-12-29-store-inventory-slots.md` (#2450) |

## 방별 작업 (위에서부터 순서대로)

### 00 — 현황판
1. **CX-13-00a** 13차 현황판(`docs/dispatch/board/`): 아래 전 작업 표 + PR 번호·초록 여부를 1시간마다 갱신.
2. **CX-13-00b** 12차 운영 숫자 갱신(읽기 조회만): 회사별 리드·좌표·동, 거래처·매장 동.

### 01 — 고객사용 안내서 · 개시 점검
1. **CX-13-01a** 고객사용 안내서 초안 `docs/guides/customer-guide-v1.md`: 로그인(카카오) → 영업 지역 고르기 → 리드 보기(동 필터) → 지도 동선 → 매장 연결 링크 → 주문 받기 → 거래처·상품 업로드. 화면 캡처는 **합성 데이터** e2e 화면만.
2. **CX-13-01b** 관리자 "개시 체크리스트"(#2420 계열)를 중앙식자재 기준으로 점검해 빠진 칸 목록(문서). 코드 수정은 02와 겹치지 않는 `app/admin/companies/[id]/setup/*`만.

### 02 — 위치 못 찾은 리드 정리 (공통)
1. **CX-13-02a** 관리자 화면 `app/admin/operations/unlocated-leads/` (새 폴더): 회사별 "위치 못 찾은 리드" 수와 목록(상호·주소·회사), [주소 고치기] → 저장.
   - 저장 API 새 파일 `app/api/admin/leads/fix-address/route.ts`: 관리자만, 회사 범위 확인, `address` 수정 후 `latitude/longitude/administrative_dong`를 null로 → 다음 채우기 회차에 다시 찾음. 즉시 찾기는 `geocodeAddress(trimAddressForGeocode(...))` + `lookupAdministrativeDong` 재사용(`lib/gov-area-backfill.ts`, `lib/kakao-region-dong.ts`). 감사 로그 `lead_address_fixed`.
   - `lib/store.ts`에 새 함수 넣지 말 것(새 파일 `lib/lead-address-fix.ts`).
2. **CX-13-02b** 같은 화면에 "주소 없음" 리드 따로 묶기(비브 186곳).

### 03 — 매장 모바일 2화면 (공통)
1. **CX-13-03a** 매장 홈 390(`store-home-390.png`) 적용 — `app/store/page.tsx`·매장 홈 컴포넌트. PC 1440 깨짐 없음.
2. **CX-13-03b** 매장 주문 390(`store-order-390.png`) 적용.
- 광고 띠 자리는 **비워 둔 슬롯 컴포넌트**만(08이 채움): `components/store/store-benefit-slot.tsx` 이름으로 export, 스위치 꺼져 있으면 아무것도 안 그림.

### 04 — 업로드 실사용 (공통)
1. **CX-13-04a** 중앙식자재 실제 파일 형식(열 이름만 — `docs/work-orders/`에 이미 있는 조사 기준)으로 거래처 업로드 4단계(#2455)와 마스터 상품 업로드(#2453)를 **합성 파일**로 처음부터 끝까지 시험. 같은 사업자번호 여러 줄(#2449) 포함. 실패하면 고치기.
2. **CX-13-04b** 업로드 결과 화면에 "저장 N곳 · 건너뜀 N곳(이유별)" 요약과 건너뛴 줄 엑셀 내려받기.

### 05 — 동별 영업 현황 (공통)
1. **CX-13-05a** 리드 화면 위 "동별 현황" 접는 칸(새 컴포넌트 `components/leads/dong-summary.tsx`): 선택한 시·군·구의 동별 리드 수 · 진행 중 · 거래 전환 · 아직 손 안 댄 수. 숫자는 이미 받은 리드로 계산(새 API 없이). 동 누르면 #2459 동 필터 적용.
2. **CX-13-05b** 공용 매장 원장(`shared_business_places`, 0건) 전환 설계 문서 `docs/design/2026-12-29-shared-ledger.md`: 회사별 리드 → 공용 원장 + 회사별 상태 분리 방법, 단계, 위험. SQL은 `docs/sql-drafts/` 초안 + down + PG17 시험까지만.

### 06 — 고객사 모바일 2화면 (공통)
1. **CX-13-06a** 영업 리드 390(`employee-leads-390.png`) 적용 — `app/mobile/leads`·`app/mobile/sales` 쪽. 동 필터 포함.
2. **CX-13-06b** 주문 390(`employee-orders-390.png`) 적용.
- `components/permit-leads-view.tsx`(PC 리드)는 손대지 말 것 — 05가 위쪽 칸만 붙임.

### 07 — 매장 제휴 광고: 서버 · 관리자 (돈)
1. **CX-13-07a** 서버 `lib/store-ads.ts`(새 파일) + API `app/api/admin/store-ads/*`: 지역 묶음 CRUD, 혜택 등록·승인(승인 전 켜기 불가 — DB check와 같게), 기간별 노출·누름·상담 집계. 관리자만.
2. **CX-13-07b** 매장용 API `app/api/store/benefits/route.ts`: 매장의 시·군·구·`store_profiles.administrative_dong`가 지역 묶음에 맞고, 회사가 `company_ids`에 있거나 비어 있으면 노출. 노출·누름·상담 기록(상담은 매장당 1번 — 중복이면 200 + `already`). 스위치 `STORE_ADS_COMPANY_IDS` OFF면 빈 목록.
3. **CX-13-07c** 관리자 화면 `app/admin/store-ads/`: 지역 묶음 만들기(시·군·구 고르고 동 체크), 혜택 등록·승인·끄기, 상담 목록(매장명·연락처는 관리자만), 기간 정산표(상담 수 × 건당 금액).
- `AGENTS.md` 0-0-5: PR 본문에 범위 **돈** 명시.

### 08 — 매장 제휴 광고: 매장 화면 (돈)
07a API 계약(타입)이 올라오면 시작. 그 전엔 07 PR의 타입 파일만 보고 목업으로.
1. **CX-13-08a** `components/store/store-benefit-slot.tsx` 채우기: 상단 띠 1줄, 4초 자동 넘김, 높이 44(PC)/48(휴대폰), 누르면 "제휴 혜택" 화면.
2. **CX-13-08b** `app/store/benefits/page.tsx` 제휴 혜택 모음 + [상담 신청] → 확인 → 완료 표시(다시 누르면 "이미 신청함").

### 09 — 시험
1. **CX-13-09a** 03·06 모바일 4화면 회귀 e2e(390·1440, 메뉴 이동·무한 렌더 없음).
2. **CX-13-09b** 광고 e2e: 지역 묶음 밖 매장엔 띠 없음 · 스위치 OFF면 없음 · 상담 2번 → 1건 · 승인 전 혜택 안 보임 · 다른 회사 매장에 안 보임.
3. **CX-13-09c** 02 위치 정리 화면 e2e(관리자만, 다른 회사 리드 수정 불가).

## 파일 겹침 규칙
- `lib/store.ts` · `components/sales-route-map-workspace.tsx` · `components/permit-leads-view.tsx`: 이번 차수 **누구도 수정 금지**(필요하면 관제탑에 요청).
- `components/store/store-benefit-slot.tsx`: 03이 빈 껍데기 export, 08이 내용 채움.
- 메뉴(`lib/customer-navigation.ts`·`lib/store-navigation.ts`·`lib/navigation-links.ts`)에 새 항목: 07(관리자 광고)·02(위치 정리)만, 한 PR에 하나씩.

## 공통 규칙
PR 첫 줄 `Ponytail: 사용함 (...)` · 한 PR = 한 고객 행동 · 범위 표기(공통/회사 전용/돈) · 실제 전화번호·개인정보·실제 상호 금지(합성만) · 운영 DB 변경 금지(필요하면 초안만) · 디자인 시스템 부품만 · e2e는 390·1440 둘 다.
