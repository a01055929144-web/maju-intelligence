# 작업지시서 — 고객사 모바일 · 매장(PC·모바일) · 견적서/단가표 표 화면 정리 (Codex 전달용)

작성 2026-12-08 18시 · 관제탑(Claude) · 기준 main(#1999 직후) · 규칙 원본 `docs/design/DESIGN_SYSTEM.md`
증거 화면: `docs/design/audit-2026-12-08/*.png`(로컬 합성 데이터, 휴대폰 390×844 · PC 1440×900)
함께 볼 것: `docs/design/FOLLOWUP-2026-12-08.md`(전체 남은 일) · `docs/design/WO-PURCHASE-UPLOAD-2026-12-08.md`(매입가 업로드)

---

## 0. 점검 결과 요약

색·모서리·글자 크기·버튼 부품(1차 규칙)은 거의 맞췄지만 **화면 배치(레이아웃)는 손대지 않은 상태**라, 휴대폰과 매장 화면이 "부품은 같은데 엉망으로 보이는" 상태다. 가로 넘침·12px 미만 글자는 0건(측정)이라 깨진 게 아니라 **배치·위계가 정리되지 않은 문제**다.

| 영역 | 상태 | 대표 문제 |
| --- | --- | --- |
| 고객사 모바일(16개 화면 촬영) | ❌ | 머리 영역 180~240px(검은 줄+제목 줄+외톨이 📱 버튼), 제목 두 번, 버튼 들쭉날쭉 줄바꿈, 숫자 카드 1줄에 1개, 검색칸·필터 세로로 5개, 탭 모양 3가지, 아래 메뉴가 홈에서만 보임 |
| 매장 PC | ❌ | 본문이 가운데 흰 기둥 안 왼쪽에 쏠림, 홈 제목이 문서 제목("○○ 장바구니"), 버튼 높이 제각각(44/48), 넓은 빈 공간, 주문 화면 필터 버튼이 PC에서도 휴대폰 크기 |
| 매장 모바일 | △ | 홈 주 버튼 2개 높이 다름·"지난번이랑 똑같이 주문" 2줄 깨짐, 주문 필터 버튼 2줄로 넘침, 품목 카드마다 즐겨찾기·숨기기 큰 버튼, 빈 화면(내역·정보)이 휑함 |
| 견적서·단가표 표 | △ | 손님용 견적 공유 화면(`/quote/[token]`) 표가 620px 고정 → 휴대폰에서 옆으로 밀어야 봄. 단가표 공유 화면은 휴대폰 목록이 따로 있어 괜찮음. 견적 서랍 표 920px·인쇄 HTML 색 코드 |

측정(390px): 가로 넘침 0 · 12px 미만 글자 0 · 높이 40px 미만 누름 대상 1~12개/화면(작업 대상).

---

## 공통 규칙(모든 티켓)

- 브랜치 `codex/<티켓>-...` → PR → CI 5개 초록 → 병합. **PR 첫 줄 `Ponytail: 사용함 (...)`**. 한 PR = 한 티켓.
- 공용 부품만: `Button`·`Chip`·`TabButton`·`ListRowButton`·`MobileButton`·`StoreButton`·`StoreChip`·`StatusBadge`·`PageHeader`·`Tabs`·`CommonDataTable`·`EmptyState`·`Dialog`. **새 색·새 버튼 모양·새 크기 금지.** 필요한 부품이 없으면 `components/ui/`에 추가 + `DESIGN_SYSTEM.md` + 견본(`app/admin/design/design-sample.tsx`)까지 같은 PR.
- 휴대폰 누름 대상 실제 44px 이상(`min-h-[44px]`, `h-11` 금지 — PC 글자 88% 배율). PC 버튼 40/36.
- 동작·문구·접근 이름(aria-label·버튼 글자)·데이터 흐름은 바꾸지 않는다(배치만). 기능 플래그 기본값 그대로.
- 시작 전 `git fetch` + 열린 PR 파일과 겹침 확인. **건드리지 말 것: #1917(매입가), #1879(`store-order-grid-card.tsx`), #1889·#1891(`store-fixed-board-order-list.tsx`), #1785(`app/mobile/field/page.tsx`), #1865(`contact-entry-panel.tsx`)**.
- 검증: `npx tsc --noEmit` · `npm run lint` · `npm test` · `npm run build` · `node scripts/check-design-rules.mjs`(기준선 늘면 실패) · `npm run test:e2e:layout`(PC 1440·휴대폰 390). 화면 바꾼 PR은 **전/후 스크린샷(390·1440)을 PR에 첨부**.
- DB 변경 없음(전 티켓).

---

## 티켓 D-M1 — 고객사 모바일 공통 틀(머리 영역·아래 메뉴)

- **Objective**: 고객사(유통사 관리자·직원) 화면을 휴대폰으로 열면 첫 화면에 일이 보이게. 머리 영역을 1줄(56px)로 줄이고, 아래 메뉴를 모든 화면에서 같게.
- **Owner Domain**: organization(앱 틀) / Related: 전 화면
- **Files**: `components/customer-app-shell.tsx`(137줄) · `components/customer-mobile-bottom-nav*`(CustomerMobileBottomNav) · `lib/customer-navigation.ts` · 각 `app/**/page.tsx` 중 `CustomerAppShell`에 `companyMobileV1`을 넘기는 곳(지금 `app/dashboard/page.tsx`만 넘김)
- **증거**: `_dashboard.png` `_leads.png` `_crm_timeline.png` `_revenue_pricing_documents.png`
- **Required Changes**
  1. 휴대폰(<lg)에서 머리 영역 = **검은 줄 1개(로고·회사명·메뉴 버튼·알림)** + 페이지 제목은 본문 `PageHeader` 하나만. 지금의 두 번째 흰 줄("홈 ⓘ" + 📱 버튼만 있는 줄)을 없앤다.
  2. 📱"기사 화면" 링크(`components/customer-app-shell.tsx` 102줄 `href="/mobile/today"`)는 휴대폰에서는 **메뉴(서랍) 안 항목**으로 옮기고, PC(xl)에서는 지금처럼 머리줄에.
  3. 하위 메뉴 탭(예: 판매가·카탈로그 / 견적서·단가표 / 행사·임박, 거래처 통합 화면/목록/원장/기록)은 `TabButton variant="underline"` 한 줄 **가로 스크롤 + 오른쪽 흐림 표시**. 잘린 탭이 안 보이는 문제 해결.
  4. `COMPANY_MOBILE_V1` 플래그가 켜진 회사는 **모든 고객사 화면에서** 아래 메뉴(`CustomerMobileBottomNav`)가 보이게: 플래그 판정을 `CustomerAppShell`(또는 공용 레이아웃) 한 곳으로 올리고 페이지마다 넘기지 않는다. 아래 메뉴가 있으면 본문 아래 여백(`pb-[calc(64px+env(safe-area-inset-bottom))]`).
  5. 페이지 제목이 하위 메뉴 이름과 같으면(견적서·단가표 / 매입가 업로드) 본문 `PageHeader` 제목만 남기고 머리줄 제목은 숨김.
- **Preserve**: PC(1280 이상) 모양 그대로 · 알림 숫자 배지 · 회사 전환·로그아웃 · `hidePageTitle`/`fullBleed`(지도) 동작
- **Test**: `tests/e2e/layout.spec.ts`(390) 통과 + 새 시험: 390px에서 `/dashboard` `/crm/timeline` `/revenue/pricing/documents`의 첫 본문 요소 top ≤ 72px, 플래그 켠 회사에서 3개 화면 모두 아래 메뉴 보임, 플래그 끈 회사는 안 보임.
- **Completion**: 휴대폰 첫 화면에서 머리 영역 ≤ 72px, 제목 1번, 📱 버튼 메뉴 안, 아래 메뉴 일관.

## 티켓 D-M2 — 고객사 모바일 화면 안 배치 패턴 4가지

- **Objective**: 화면마다 따로 놀던 휴대폰 배치를 4가지 공용 패턴으로.
- **Owner Domain**: 화면별(pricing·product·sales·erp) / 공용 부품은 `components/ui/`
- **새 공용 부품(같은 PR 또는 선행 PR)**:
  - `PageActions`(가칭): 주 동작 1개는 보이고 나머지는 "더 보기" 메뉴(`DropdownMenu`)로. 휴대폰에서 버튼 줄이 2~3줄로 들쭉날쭉한 것 해결. PC는 지금처럼 나란히.
  - `FilterBar`(가칭): 휴대폰에서 **검색 1칸 + "필터 N" 버튼 → 아래 시트(Dialog)** 안에 나머지 select·검색칸. PC는 지금처럼 펼침.
  - `StatGrid`: 숫자 카드 휴대폰 2열·PC 4열(`grid grid-cols-2 lg:grid-cols-4`), 카드 높이 통일.
- **패턴 적용 대상(파일 · 증거)**:

| 화면 | 파일 | 바꿀 것 | 증거 |
| --- | --- | --- | --- |
| 견적서·단가표 목록 | `components/pricing-documents-workspace.tsx`(열린 초안 #1498 겹침 확인) · `pricing-document-sheets.tsx` | 버튼 5개(주문 설정·직전 변동분 복구·변동분 일괄 계산·+견적서·+단가표) → 주 동작 "+ 새 문서" 1개 + 더 보기 / 숫자 카드 4개 → `StatGrid` / "인쇄 기본값" 버튼 위치 → 더 보기 | `_revenue_pricing_documents.png` |
| 매입가 업로드 | `purchase-cost-workspace.tsx` | **#1917 병합 뒤**, `WO-PURCHASE-UPLOAD` PR-1과 같이: ①②③ 단계 버튼 세로 한 줄 정렬(폭 100%), 인상/인하/확인 필요/신규/전체/매입 이력 → `Chip` 가로 스크롤 | `_revenue_pricing.png` |
| 상품관리 | `product-catalog-admin.tsx` · `product-catalog-workspace.tsx` | 검색칸 5개(ERP 코드·상품명·규격·단위·바코드) → `FilterBar`(검색 1칸 + 필터 시트) / 위 동그란 탭(전체 상품·분류·마진·업로드·환산) → `TabButton underline` / 분류·매입처 → `TabButton segment` | `_revenue_products.png` |
| 전표·거래처원장 | `business-document-workspace.tsx` | 날짜 2·select 3·체크 → `FilterBar` / "매장 주문 ID" 칸은 더 보기 안으로 | `_operations_documents.png` |
| 거래처 관리 | `app/crm/timeline/page.tsx` | 등록·엑셀 올리기·전표 쓰기·새 매장 확인 → `PageActions` / 검색칸 폭 100% | `_crm_timeline.png` |
| 리드 | `permit-leads-view.tsx`(#1501·#1785 겹침 확인) | select 4개+면적 → `FilterBar` / 빠른 보기 칩 가로 스크롤 유지 | `_leads.png` |
| 매입처·영업 기록·거래 | `app/purchasing/suppliers` · `/revenue/contacts` · `/revenue/transactions` | 같은 패턴 점검 후 적용 | `_purchasing_suppliers.png` 등 |

- **탭 모양 규칙(재확인)**: 페이지 안 하위 메뉴 = `underline` · 보기 전환(표/지도, 분류/매입처) = `segment`(회색 틀 안) · 필터 = `Chip`. 같은 화면에 `rounded-full` 탭 금지.
- **Preserve**: 모든 필터 값·URL 쿼리·저장 필터·CSV 내보내기·열 설정 키
- **Test**: 각 화면 기존 e2e + `layout.spec`(390) + 새 시험: 390px에서 `/revenue/products` 첫 화면에 검색칸 1개, "필터" 버튼 누르면 시트에 나머지 칸.
- **Completion**: 대상 화면 390px 스크린샷에서 버튼 줄 1줄, 숫자 카드 2열, 필터 접힘. 전/후 비교 PR 첨부.

## 티켓 D-Q — 견적서·단가표 표(손님이 보는 화면 우선)

- **Objective**: 점주가 카톡으로 받은 견적을 휴대폰에서 옆으로 밀지 않고 본다.
- **Owner Domain**: pricing(document·quote) / Related: sales
- **Files**: `app/quote/[token]/page.tsx`(49줄, 표 `min-w-[620px]`, 머리줄 `bg-slate-900`) · `components/map/quote-drawer.tsx`(827줄, 표 `min-w-[920px]`, 인쇄 HTML 466~476줄 색 코드·radius 12px) · `components/pricing-doc-paper.tsx`(accent `#1d4ed8/#047857/#1f2937`, 행사 칸 amber) · `components/public-pricing-document.tsx`(참고: 이미 `md:hidden` 휴대폰 목록 있음 — 이 방식을 따라감)
- **Required Changes**
  1. `/quote/[token]`: 휴대폰(<md)에서 표 대신 **품목 카드 목록**(상품명 / 규격·단위 / 수량 × 단가 = 금액, 합계 고정), PC·인쇄는 표 그대로. 머리줄 검정 → `bg-slate-50` + 글자 `slate-700`(표 머리 공용 모양, `CommonDataTable` 머리와 같게).
  2. `quote-drawer.tsx`: 펼친 표(920px)는 휴대폰에서 카드 목록, 버튼 `maju-button-secondary h-8` 3개 → `Button size="sm" variant="outline"`·닫기 `size="icon"`. 인쇄 HTML의 색 코드는 인쇄 전용이라 **문서 표 예외**(`// design-exception: document-print`)로 표시하되 radius 12px → 8px, 머리 배경 `#f1f5f9` 그대로.
  3. `pricing-doc-paper.tsx`: 문서 테마 색(파랑/초록/회색)은 **문서 꾸미기 기능이라 예외 유지**(DESIGN_SYSTEM 7절에 "문서 테마 색" 한 줄 추가). 행사 칸 amber는 "행사 배지만 orange" 규칙에 맞게 칸 배경 `bg-orange-50`·글자 `text-orange-900`으로 통일(행사 = 주황 하나).
  4. 문서·인쇄 표(`pricing-doc-paper` 2 · `quote-drawer` 3 · `app/quote` 1)는 raw-table **예외 지정**(`FOLLOWUP` D항 방식, 검사기 주석 예외).
- **Preserve**: 금액 계산·부가세 표시·인쇄 결과(PDF) 모양·공유 토큰 보안(내부 매입가·마진 미노출)
- **Test**: `tests/e2e/pricing-document-vat.spec.ts` · 견적 공유 관련 e2e + 새 시험: 390px `/quote/<합성 토큰>`(API 가짜 응답) 가로 넘침 0, 카드 목록 보임, 합계 같음; 1440px 표 보임.
- **Completion**: 손님 견적 화면 휴대폰 가로 스크롤 없음, PC·인쇄 변화 없음.

## 티켓 D-S1 — 매장(점주) PC 화면

- **Objective**: 매장 PC 화면을 "넓은 화면용"으로. 지금은 휴대폰 화면을 PC에 늘려 놓은 모양.
- **Owner Domain**: storefront / Related: order
- **Files**: `components/store-app-shell.tsx` · `components/storefront-workspace.tsx`(1,128줄) · `components/store-member-views.tsx` · `app/store/page.tsx` · `components/ui/store/store-button.tsx`(부품 크기만 참고)
- **건드리지 말 것**: `store-order-grid-card.tsx`(#1879) · `store-fixed-board-order-list.tsx`(#1889·#1891)
- **증거**: `store-home-1440.png` `store-order-1440.png` `store-data-1440.png`
- **Required Changes**
  1. 본문 폭: 흰 기둥이 가운데 있고 내용은 그 안 왼쪽에 쏠림 → 본문 최대 폭 `max-w-6xl mx-auto`, 회색 배경 위 흰 카드들로(고객사 화면과 같은 틀).
  2. 머리 제목: 지금 문서 제목("합성 공용 장바구니")이 모든 화면 제목 → **매장 이름**(작은 글자로 유통사명) + 화면 이름(홈/주문/주문 내역/데이터/매장 정보). 문서 제목은 주문 화면 안에서만.
  3. 홈: 오늘 배송 카드 + 다음 배송일 + 주 동작(주문하기, `StoreButton size="lg"` 1개) + 보조 동작(주문 품목 전체 보기·지난번이랑 똑같이·즐겨찾기 → `StoreButton variant="outline"` 같은 높이) 2열 격자. 버튼 높이 통일.
  4. 주문: PC에서는 필터(전체·즐겨찾기·자주 주문한·최근·숨긴) → `StoreChip` 한 줄, 분류 칩 같은 줄 또는 다음 줄, 정렬·격자형/표형 → 오른쪽 `TabButton segment`. 버튼 높이 PC 40. 장바구니 칸 그대로.
  5. 데이터·매장 정보·주문 내역: 빈 공간 → 카드 격자 정렬, 빈 상태는 `EmptyState`.
  6. 비활성 주 버튼(주문 확인으로, 연한 청록) → 공용 `disabled` 모양(opacity) 그대로 두되 이유 문구를 버튼 위에(지금 "품목을 담아 주세요" 주황 → `text-slate-600` 안내).
- **Preserve**: 주문·장바구니·공유 장바구니 충돌 처리·배송일 계산·접근 이름 전부
- **Test**: `tests/e2e/store-*.spec.ts` 전부(특히 store-member-journey · store-catalog-order · store-mobile-checkout) + `layout.spec` 1440 + 전/후 스크린샷
- **Completion**: 1440px에서 내용이 가운데 정렬, 제목 = 매장 이름, 버튼 높이 통일, 빈 공간 정리.

## 티켓 D-S2 — 매장(점주) 휴대폰 화면

- **Objective**: 점주가 한 손으로 주문. 버튼 정리·필터 1줄·품목 카드 가볍게.
- **Owner Domain**: storefront
- **Files**: D-S1과 같음(+ `components/storefront/first-order/*`는 #1989에서 정리됨 — 참고 모양)
- **증거**: `store-home-390.png` `store-order-390.png` `store-history-390.png` `store-info-390.png`
- **Required Changes**
  1. 홈: "주문하기" `StoreButton size="lg"` **폭 100% 맨 위 1개**, 나머지(주문 품목 전체 보기·지난번이랑 똑같이 주문·즐겨찾기 품목 보기) → `StoreButton variant="outline"` 폭 100% 세로 목록(글자 1줄, 2줄 깨짐 없음). 지금 두 주 버튼 높이 다름(44/48) 해결.
  2. 주문: 필터 버튼 5개 2줄 → `StoreChip` **가로 스크롤 1줄**, 분류 칩 다음 줄 같은 모양, "판매가 변동만"·정렬·오름차순 → 한 줄 `StoreChip` + 정렬 select.
  3. 품목 카드: 즐겨찾기·품목 숨기기 큰 버튼 2개 → 카드 오른쪽 위 아이콘(별) 1개 + "…" 메뉴(숨기기), 수량 −/숫자/＋ 한 줄 오른쪽 정렬. 카드 높이 약 40% 줄이기. (`store-order-grid-card.tsx`는 #1879 영역이니 **목록형 카드만**, 격자형은 #1879 병합 뒤)
  4. 주문 내역·매장 정보·데이터: 빈 상태 `EmptyState`(그림+문장+주 동작 "주문하기"), 이전/다음은 내역 있을 때만.
  5. 아래 메뉴: 5칸(홈·주문·내역·데이터·내 정보) 글자·아이콘 같은 모양, 선택 청록. (스크린샷의 왼쪽 첫 칸 가림은 로컬 개발 배지라 무시)
- **Preserve**: 장바구니 시트·공유 장바구니·주문 확인 흐름·숫자 입력 키패드
- **Test**: store e2e 전부(390) + `store-mobile-checkout` + 전/후 스크린샷
- **Completion**: 390px에서 홈 주 버튼 1개·보조 버튼 1줄 글자, 주문 필터 1줄, 품목 카드 높이 감소.

---

## 진행 순서 권장(Codex 방 배정 예시)

| 순서 | 티켓 | 크기 | 방 | 막힘 |
| --- | --- | --- | --- | --- |
| 1 | D-M1 고객사 모바일 틀 | 중 | 01 또는 02 | 없음 |
| 2 | D-Q 손님 견적 휴대폰 | 소 | 03 | 없음 |
| 3 | D-S2 매장 휴대폰 | 중 | 05 | 격자 카드는 #1879 뒤 |
| 4 | D-S1 매장 PC | 중 | 05 | D-S2와 같은 파일 → 순서대로 |
| 5 | D-M2 공용 패턴 부품(PageActions·FilterBar·StatGrid) | 중 | 02 | D-M1 뒤 |
| 6 | D-M2 화면 적용(상품·전표·거래처·단가 문서) | 큼(화면별 PR) | 02·03 | 매입가는 #1917 뒤, 리드는 #1501·#1785 확인 |

공유 파일(`customer-app-shell.tsx`·`storefront-workspace.tsx`·`components/ui/*`)은 **한 번에 한 방만**.

## 대표 확인 포인트(배포 뒤)

1. 휴대폰으로 고객사 화면: 첫 화면에 일이 바로 보이는지, 아래 메뉴가 어느 화면에서나 같은지
2. 점주 휴대폰: 홈 → 주문하기 → 필터 1줄 → 담기 흐름
3. 점주 PC: 가운데 정렬·매장 이름 제목
4. 카톡으로 받은 견적을 휴대폰에서 옆으로 밀지 않고 보는지

## 진행률

| 항목 | 진행률 | 비고 |
| --- | ---: | --- |
| 점검(촬영·원인) | 100% | 고객사 16화면·매장 5화면×2크기 |
| 작업지시서 | 100% | 티켓 6개 |
| 구현 | 0% | Codex 배정 대기 |
