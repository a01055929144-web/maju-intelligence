# R28 관리자 리뉴얼 2단계 (12/31)

설계: `docs/design/2026-12-31-admin-renewal.md` · 1단계(메뉴 재편)는 관제탑 PR #2801.
공통 규칙: 공용 부품만(`AdminPageHeader` · `CommonDataTable` · `components/ui/*`), 0건/조회 실패/기능 꺼짐 구분, 전화번호 목록에서 가림, DB 변경 없음(전부 조회·기존 함수 재사용). 메뉴 추가는 `components/admin-app-shell.tsx` 한 줄 + `AdminNavKey` — 겹치면 먼저 병합된 쪽 기준으로 맞춤.

| 티켓 | 방 | 내용 | Files | 완료 기준 |
|---|---|---|---|---|
| AD-1 영업지역 | OPS 05 | `/admin/regions` 시군구 × 분야 빈자리판. 행=시군구(시도 필터), 열=종합·수산·축산·주류·유지·광고, 칸=참여사/빈칸. 아래 표: 유통사별 영업 지역(`company_lead_search_regions`) 겹침 | `app/admin/regions/**`, `domains/partner/region-board.ts`(+test), 셸 1줄 | 강남·평택 종합 칸이 채워져 보임, 광고는 "전국 · 비브" 한 줄 |
| AD-2 상담문의 | OPS 06 | `/admin/inquiries` 전 유통사 매장 문의(`store_inquiries`) 목록: 유통사 · 매장명 · 관심 · 상태 · 경과일, 전화 가림. D3(#2785) 병합 뒤 "상담 전달" 탭으로 `/admin/partners/referrals` 이동 | `app/admin/inquiries/**`, `lib/store-inquiries.ts`에 관리자용 목록 함수 1개(+test), 셸 1줄 | 0건/실패 구분, 전화번호 원문 미노출 시험 |
| AD-3 제휴업체 탭 | OPS 07 | `/admin/partners` 탭: 참여사 · 혜택 · 승인 · 정산. `/admin/store-ads/*` → 해당 탭 redirect. 참여사 목록을 `CommonDataTable`로, 지역 입력은 시도·시군구 선택 | `app/admin/partners/**`, `app/admin/store-ads/**` | 옛 주소 4개 redirect 시험, "제휴 혜택" 메뉴 삭제 |
| AD-4 점주 요청함 | ERP 11 | `/admin/owners`에 "등록 요청 대기" 표(`store_owner_activation_requests`) + 기존 처리 함수로 승인/반려 | `app/admin/stores/page.tsx` 구성원 영역, `lib/store/07-store-owner-provisioning.ts` 읽기 함수 | 대기 건수가 관리자 홈 카드와 같음 |
| AD-5 유통사 상세 탭 | ERP 12 | `/admin/companies/[id]` 탭: 정보 · 초기 설정 · 계정 · 링크 · 결제 · 가져오기 이력(기존 화면 재사용, 회사 고정) | `app/admin/companies/[id]/**` | 기존 profile·setup 주소 유지 |
| AD-6 관리자 홈 | OPS 08 | "오늘 처리할 것" 카드 4개: 새 상담 · 점주 요청 · 7일 미사용 유통사 · 수집 실패 → 각 메뉴로 | `app/admin/page.tsx` | 카운트 0/실패 구분 |
| AD-7 시험 | ERP 09 | e2e: 메뉴 묶음 · 메뉴당 켜짐 1개 · PC 1440/모바일 390 레이아웃 | `tests/e2e/admin-navigation.spec.ts` | layout 시험 통과 |

순서: AD-1 · AD-2 · AD-3 먼저(대표 요청 메뉴), AD-4~7은 이어서. PR 본문 첫 줄 `Ponytail: 사용함 (Claude Code ponytail-review)`.
