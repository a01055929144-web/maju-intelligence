# Codex 인계 — 12/19 재개용 (작성 12/14 22:4x, 관제탑)

Codex 사용 한도로 12/14~12/19 13시까지 Claude가 전부 진행. 재개 시 아래 상태에서 이어받는다.
공통 규칙: main만 배포, 한 기능 = 한 PR, 운영 DB는 초안+down+PG17 → 대표 승인 문구 → 적용, 기능 플래그 기본 OFF.

## 1. 리드 업종 카카오 기준 보정 (PR #2109)

| 항목 | 상태 | 다음 |
| --- | --- | --- |
| 업종 분류 도메인 (`domains/lead/industry-classification.ts`) | 완료: 표준 업종표 `STANDARD_LEAD_INDUSTRIES`, `classifyKakaoCategoryIndustry`(카카오 2번째 구간), `resolveLeadIndustry`(카카오 > 인허가) | 유지 |
| 인허가 동기화가 카카오 업종을 덮어쓰지 않게 | 완료 (`lib/store.ts` ingest `storedClassification`) | 유지 |
| 리드 보강 시 카카오 업종 우선 | 완료 (`performPermitLeadExternalInfoEnrichment`) | 유지 |
| 업종 필터 다중 선택 | 완료: 공용 `components/ui/multi-select-menu.tsx`, API `industry=` 반복 | 지도 업종 필터도 같은 부품으로 통일 가능(선택) |
| 업종 출처 표시 | 완료: 표에 "인허가" 표시 + 근거 툴팁 | 리드 상세에도 같은 표시(선택) |
| 보정 도구 (`/api/leads/industry-kakao`, `components/leads/lead-industry-kakao-panel.tsx`) | 완료, 플래그 `LEAD_KAKAO_INDUSTRY` OFF | 대표 승인 후 대표 회사에 켜고 실행 |
| SQL `20261215-lead-industry-kakao.sql` (칸 `kakao_industry_checked_at` + 백업 표) | 초안·down·PG17 완료, **미적용** | 승인 문구: `fcmdvveqmcgtioelzqun 운영 DB에 20261215-lead-industry-kakao.sql 적용 및 대표 회사 리드 업종 카카오 보정 실행 승인` |

실행 순서(승인 후): SQL 적용 → 플래그 켜기(대표 회사) → ① 표준 업종 다시 계산 → ② 카카오에서 찾아 맞추기(대표 회사 영업 중 인허가 리드 7,528건, 15건씩) → 무작위 200건 사람 대조(목표 일치 90%↑) → 다른 회사 확대는 대표 승인.

남은 개선(우선순위 낮음):
- 네이버 지역 검색으로 카카오 미일치 건 재확인(3단계, 하루 25,000건 한도).
- 새로 들어오는 인허가 리드도 하루 1회 카카오 대조(크론) — 지금은 수동 도구만.
- 공개 단가표 분류 묶음(발행 때 분류 저장, `pricing_p1_clean` 변경·승인 필요).

## 2. 링크 관리 단순화 (대표 확인 12/14 22:38 — 모델 확정 대기)

대표 지적: 링크 화면이 여전히 복잡하고, 매장 주요 품목은 "매장별 단가표"가 아니라 즐겨찾기(★)로 하기로 했음.

제안 모델:

| 링크 | 개수 | 용도 |
| --- | --- | --- |
| 회사 영업 링크 (`/c/js`) | 회사당 1개 | 새 매장 가입·로그인 → 승인 대기 → 카탈로그 배정 |
| 단가표 링크 | 단가표마다 1개(여러 개 가능) | 영업용 공유, 항상 최신 발행본 |
| 견적서 링크 | 견적서마다 1개(여러 개 가능) | 특정 매장 제안 |
| 카탈로그 링크 | 만들지 않음 | 카탈로그는 매장에 배정 → 로그인한 매장이 자기 카탈로그·★ 즐겨찾기로 주문. 영업용으로 보여 줄 땐 그 카탈로그로 만든 단가표 링크 |
| 매장별 링크 | 화면에서 관리하지 않음 | 매장 주문 화면이 내부적으로 쓰는 "전체 상품 링크"는 승인·카탈로그 배정 때 자동 발급. 이미 보낸 링크는 계속 동작 |

화면 변경(대표 확정 후):
- "공개 범위 · 매장 링크"(링크 만들기 폼)와 "매장별 링크" 표를 기본 화면에서 빼고 "이전 방식" 접힘으로 이동(또는 제거).
- "단가표 링크"와 같은 표에 견적서 링크도 함께(종류 열), 긴 주소 대신 "복사·열기·QR" 버튼.
- 매장 승인/카탈로그 배정 시 전체 상품 링크 자동 발급 여부 코드 확인 필요(`lib/store/07-store-portal.ts` catalogHref, `readStoreRelationHome`).
- 셀프주문(전체 상품 주문) 켜짐 여부가 즐겨찾기 주문의 전제 — 주문 설정 확인.
- 관련 파일: `components/store-links-workspace.tsx`, `app/revenue/pricing/links/page.tsx`, `components/company-sales-link-card.tsx`, `app/api/pricing-store-links/route.ts`.

## 3. 그 밖의 열린 일
- S7 입금 계좌 저장, S8 리허설 매장 선정(대표).
- Codex 초안 #2062·#2064·#2065(출고 후 되돌리기·잠금) 보류 유지.
- 미리보기 칸 이름 "점주 휴대폰 화면 / PC·인쇄 화면" 변경 제안(대표 결정 대기).
