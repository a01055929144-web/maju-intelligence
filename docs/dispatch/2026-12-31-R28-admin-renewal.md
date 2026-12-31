# R28 관리자 리뉴얼 2단계 (12/31 · v2 대표 승인 12:19)

설계: `docs/design/2026-12-31-admin-renewal.md` · 1단계(메뉴 재편) 병합 #2801.

## 방향 (대표 승인)
1. **마주 묶음 = 전체 고객사 비교**(영업 · 영업지역 · 상담문의), 행을 누르면 **고객사 상세**로. **고객사 상세 = 한 회사 깊게**(정보 · 계정 · 영업 · 지역 · 문의 · 매장 탭).
2. 두 화면은 **같은 application 함수**를 쓴다(같은 숫자가 두 곳에서 다르게 나오지 않게). UI에서 계산·Supabase 직접 호출 금지.
3. **영업지역이 먼저**: `company_lead_search_regions.label`과 `partner_memberships.region`이 같은 형식("서울특별시 강남구") → 새 표 없이 맞춰 "영업은 하는데 제휴 빈 지역"을 드러낸다.
4. **상담문의는 돈 흐름 끝까지**: 매장 문의 → 상담 전달(D3) → 첫 거래 → 귀속 정산(D4) 한 줄, 기한 넘김 강조.
5. **관리자 홈 = "오늘 처리할 것" 4칸**만, 예전 분석 카드는 내린다. 제휴 혜택은 제휴업체 탭으로, 시스템 점검 · 디자인 규칙은 최고 관리자만.

공통: 공용 부품만(`AdminPageHeader` · `CommonDataTable` · `components/ui/*`), DB 변경 없음(조회·기존 함수 재사용), 0건/조회 실패/기능 꺼짐 구분, 전화번호·매장 개별 위치 목록 미노출. 메뉴 추가 = `components/admin-app-shell.tsx` 한 줄 + `AdminNavKey`(겹치면 먼저 병합된 쪽 기준).

## 티켓 (순서대로)

| 순서 | 티켓 | 방 | 내용 | Files | 완료 기준 |
|---|---|---|---|---|---|
| 1 | AD-1 영업지역 | OPS 05 | `/admin/regions` 위 표 = 시군구 × 고객사(영업 지역, 겹침 강조) + **제휴 칸(분야별 참여사/빈칸)** · "영업 중인데 제휴 빈 지역" 필터. 아래 = 제휴 시군구 × 분야 빈자리판 | `application/admin/region-board.ts`(+test), `app/admin/regions/**`, 셸 1줄 | 제이에스: 강남 = 제휴 종합 채움, 송파·마포·서대문·노원 = 빈 지역 표시. 광고 "전국 · 비브" |
| 2 | AD-8 영업 현황 | OPS 08 | `/admin/sales` 고객사별 리드 수 · 이번 주 연락(`lead_actions`) · 새 매장 연결 · 첫 주문 · 마지막 사용일. 지도·현황은 탭. 셸 "영업" → `/admin/sales` | `application/admin/company-sales-summary.ts`(+test), `app/admin/sales/**` | 3곳 행, 행 클릭 → 고객사 상세 영업 탭 |
| 2 | AD-5 고객사 상세 탭 | ERP 12 | `/admin/companies/[id]` 탭: 정보 · 계정 · **영업(AD-8 함수)** · **지역(AD-1 함수)** · 문의 · 매장 · 링크 · 결제 · 가져오기 | `app/admin/companies/[id]/**` | 기존 profile·setup 주소 유지, 마주 화면과 숫자 같음(시험) |
| 3 | AD-2 상담문의 | OPS 06 | `/admin/inquiries` 고객사들이 받은 매장 문의 전체(유통사 · 매장명 · 관심 · 상태 · 경과일, 전화 가림) + D3(#2785) 병합 뒤 상담 전달 → 첫 거래 → 귀속 정산 단계 열, 기한 넘김 강조 | `application/admin/inquiry-pipeline.ts`(+test), `app/admin/inquiries/**`, 셸 1줄 | 0/실패 구분, 전화 원문 미노출 시험 |
| 4 | AD-6 관리자 홈 | OPS 07 | "오늘 처리할 것" 4칸: 새 상담 · 점주 요청 · 7일 미사용 고객사 · 수집 실패 → 각 메뉴. 예전 분석 카드(업로드 품질·추천 리드) 제거 | `app/admin/page.tsx` | 카운트 0/실패 구분 |
| 4 | AD-3 제휴업체 탭 | OPS 07 | `/admin/partners` 탭: 참여사(`CommonDataTable`, 지역은 시도·시군구 선택) · 혜택 · 승인 · 정산. `/admin/store-ads/*` redirect, "제휴 혜택" 메뉴 삭제. 시스템 점검·디자인 규칙 메뉴 super_admin만 | `app/admin/partners/**`, `app/admin/store-ads/**`, 셸 | 옛 주소 4개 redirect 시험 |
| 5 | AD-4 점주 요청함 | ERP 11 | `/admin/owners` "등록 요청 대기"(`store_owner_activation_requests`) + 기존 처리 함수로 승인/반려 | `app/admin/stores/page.tsx` 구성원 영역, `lib/store/07-store-owner-provisioning.ts` 읽기 함수 | 대기 건수 = 홈 카드 |
| 5 | AD-7 시험 | ERP 09 | e2e: 메뉴 묶음 · 메뉴당 켜짐 1개 · 마주 화면 행 → 고객사 상세 · PC 1440/모바일 390 | `tests/e2e/admin-navigation.spec.ts` | layout 시험 통과 |

PR 본문 첫 줄 `Ponytail: 사용함 (Claude Code ponytail-review)`. 한 PR = 한 티켓.
