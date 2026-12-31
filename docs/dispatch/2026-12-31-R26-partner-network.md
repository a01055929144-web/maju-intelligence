# R26 제휴 네트워크 개발 (12/31 08:24 대표 승인 "진행하자")

기준 설계: `docs/design/2026-12-31-partner-network-design.md` (이 문서보다 설계가 우선)
대표 결정: 강남 제이에스리테일 · 평택 중앙식자재 **같은 흐름** · 광고 전국 1곳 · 2% = 정상 수금 공급가(부가세 제외) − 반품, **거래 종료까지** · 홍보 비용은 협의 후 설정 · 분야는 서로 겹치지 않음.

## 공통 규칙
- 새 기능은 스위치 `PARTNER_NETWORK`(기본 OFF, 회사 allowlist) 뒤. 돈 관련(귀속 정산·홍보 지급)은 `feature-profiles` category `money`.
- DB가 바뀌는 단계(D1·D3·D4·D5): `docs/sql-drafts/2026123x-*.sql` + `.down.sql` + PG17 시험(워크플로) → 관제탑 검토 → 대표 승인. **코드는 표가 없으면 조용히 비활성**(오류 화면 금지).
- 재사용 우선: `lib/store-ads.ts`·`lib/store/07-store-benefits.ts`·`app/admin/store-ads`·`app/store/benefits`·`lib/store-inquiries.ts`·`lib/pricing/company-sales-link.ts`. 같은 일을 하는 새 파일 금지.
- RLS: 회사별 격리 유지. 다른 회사 데이터는 service_role 서버 경로에서만, 필요한 열만.
- 개인정보: 점주 연락처는 **동의한 대상 회사에만**. 화면·로그·시험에 실제 번호 금지(합성만).
- 디자인 규칙(`docs/design/DESIGN_SYSTEM.md`) · 390·1440 캡처 · DDD(`domains/partner/*`에 규칙, UI에 규칙 금지).

## 티켓
| # | 작업 | 산출물 | 방 | 선행 |
|---|---|---|---|---|
| **D1** | 제휴 참여 | ① SQL `partner_memberships`(company_id·category·region·status·starts_on·ends_on·plan_amount_won·note·created_by) — **부분 유일 인덱스: (region, category) where status='active' and category<>'ads'**, ads는 region='*' 1곳 ② `domains/partner/membership.ts`(분야 목록·충돌 판정 순수 함수 + 시험) ③ 관리자 `/admin/partners` 표(지역×분야, 충돌 표시, 추가·중지·종료, 감사 로그) | ERP 10 | 없음 |
| **D2** | QR 공개 혜택 | QR 공개 화면(회사 영업 링크)에서 **QR 준 회사 단가표 먼저** → 주소(시군구) 확인 → 그 지역 active 참여사의 **다른 분야** 카드 + 광고 카드. 로그인 불필요, 조회만. 주소 불명이면 "상담 요청"만. 표가 없으면 카드 영역 숨김 | OPS 07 | D1 SQL 적용 전엔 합성 시험만 |
| **D3** | 상담 전달 | ① SQL `partner_referrals`(store_key·source_company_id·target_company_id·category·consent_at·consent_policy_version·status·due_at·assignee·idempotency_key·relationship_ended_at·end_reason) — 진행 중 (store_key,target) 1건, 연락 거부 영구 차단 ② 상담 요청 API(동의 필수·멱등) ③ 대상사 받은 상담함(수락/반려/담당/다음 연락) ④ 관리자 상담 운영함(기한 넘김 강조) ⑤ 웹 푸시 알림(기존) | OPS 05 (화면) · ERP 13 (SQL·API) | D1 |
| **D4** | 귀속 정산 수동표 | ① SQL `attributed_trades`(referral_id·company_id·store_key·evidence_kind·evidence_id·supply_amount·collected_amount·refund_amount·period_month·status·exclude_reason·approved_by·approved_at) ② 월말 후보 모으기(주문·전표·입금에서, 정상 수금 공급가 − 반품) ③ 관리자 `/admin/partners/settlement` 승인·제외·2% 합계·명세 내려받기 ④ **3개월 무거래 → "종료 확인 필요"**(자동 종료 금지) ⑤ 자동 청구 없음 | ERP 13 | D3 |
| **D5** | 홍보 혜택 지급표 | ① SQL `ad_store_benefits`에 benefit_kind(`first_trade_promo`·`paid_ad`)·cost_cap_won(null 허용)·cost_bearer(null 허용) 추가, `unit_fee_krw` 과금 경로 끄기 ② 첫 정상 결제 매장당 1회 "지급 대기" 생성, 비용 값이 없으면 대기만 ③ 관리자 지급 대기·완료·취소 | ERP 11 | D4 후보 모으기 |
| **D6** | 합성 E2E 12개 | 개발구현점검서 5장 시나리오(중복 참여 차단 · 다른 분야만 노출 · 동의 없으면 저장 0 · 같은 요청 재시도 1건 · 다른 회사 접근 차단 · 수금 1,000,000/반품 100,000 → 18,000 · 홍보 1회 · 스위치 OFF 차단 · 390/1440) | ERP 09 | D1~D5 |

## ERP 확장 보류 (P2)
새로 착수 금지: ERP-35 발주 적용 · ERP-16 홈택스 · ERP-37 입고 확인 · ERP-36 · ERP-11 상품 일괄 수정. **열린 PR(ERP-46 · ERP-47 · ERP-49 · ERP-26/29 · ERP-01/02)은 마무리.**

## 방별 바뀐 대기열
| 방 | 지금 | 다음 |
|---|---|---|
| ERP 10 | **D1** 제휴 참여(SQL 초안 + 규칙 + 관리자 화면) | D3 보조 |
| ERP 13 | **D3** SQL·API 초안(D1 SQL과 같은 날 검토 가능하게) | **D4** |
| ERP 11 | ERP-46 #2727 마무리 | **D5** |
| ERP 09 | ERP-26/29 초안 해제 | **D6** |
| ERP 12 | ERP-47 #2735 마무리 | (보류 — R25 매장 화면 도움 요청 시) |
| ERP 04 | ERP-01/02 초기화 버튼 마무리 | (보류) |
| OPS 07 | R25 S-8 제휴 혜택 메뉴 | **D2** QR 공개 혜택 |
| OPS 05 | R25 S-6 품목 카드 | **D3 화면**(받은 상담함·운영함) |
| 나머지 OPS | R25 → R24 그대로 | |
