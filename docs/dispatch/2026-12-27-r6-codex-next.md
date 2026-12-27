# 2026-12-27 6차 — 실제 확인에서 나온 장애 마무리 + T5 준비 (Codex)

## 12/27 밤 대표 실제 확인 결과 (관제탑 처리)
- 담기 모드 제이에스리테일 켬(20:4x, 대표 결정). 행사 품목 맨 위·배지(#2361).
- **QR 가입 막힘 2곳 고침**: 공개 링크(CX-140)는 같은 주소로 최신 게시본을 여는데 ① DB `prepare_public_store_owner_activation_v1`(#2362, 대표 승인 적용) ② 앱 `getPreparedStoreOwnerActivation`(#2364 배포)이 "링크 행의 처음 판"만 받았다 → 최신 게시본이면 받게.
- 대표 테스트 매장(홍곱창) 탈퇴 → 같은 카카오로 새 가입 재시도 중.
- 연락 받기 1건 저장 OK. 단 담당자 앱 알림 저장 400(아래 08).
- 행사 3개 중 2개만: 세 번째 행사(밀크마스타)가 단가표 최신판 발행 뒤에 만들어짐 → 대표가 [판매가 버전 확정]으로 재발행(아래 06).

## CX-N1 · 08 — 문의 알림 저장 400
- `notifyStoreInquiryStaff`의 `company_notifications` insert가 `company_notifications_check`(store_account_id/order_id/customer_id 중 하나 필수)에 걸림. SQL 초안: 이 체크에 `or notification_type = 'store_inquiry'`(그리고 after_values ? 'inquiry_id')를 더하는 방식 + down + PG17(CI 등록) + `01_SCHEMA.md`. 앱 알림 목록이 store_inquiry를 보여 주는지도.
- CX-M1(문의 leadId·leadName)은 그대로.

## CX-N2 · 09 — "공개 링크 = 최신 게시본" 같은 버그 전수 점검
- 남은 한 곳: `lib/pricing/store-portal-source-documents.ts`(받은 단가표 목록, 스위치·표시 전용)도 `document_version_id=eq.요청 판`으로 링크를 찾음 → 같은 규칙(링크 판 또는 그 문서 최신 게시본)으로.
- 가입 뒤 주문 이어가기(continueOrder → storefront)·개통 마무리 RPC·약관/프로필 단계에서 링크 판 고정이 더 있는지 코드·DB 함수 전수 확인, 표로 PR 본문에.
- **회귀 시험**: 링크 행이 옛판(기한 지남)·최신판 기한 남음 상태에서 QR → 담기 → 카카오(모의) → 매장 정보 → 첫 주문 접수까지 390 e2e 1개.

## CX-N3 · 06 — 행사가 발행본보다 늦게 생기면 알려 주기
- 단가표 편집 화면: 그 문서 품목에 진행 중 행사가 있는데 최신 발행본에 없으면 "새 행사 n개가 단가표에 아직 없음 · [판매가 버전 확정]" 안내(공용 Notice). 자동 재발행은 하지 않음.

## CX-N4 · 04(+02) — T5 코스 확정 준비 (이카운트 판매조회)
- 대표 파일(판매조회 26개 매장, 12/27 받음 — 저장소에 올리지 않음): 매장명 일치 13 / 불일치 13, 거래처 기본 기사·호차 0.
- ① 거래처에 기본 배송차(`delivery_vehicle_id`)·기사가 있으면 그 차로 자동 나누고, 없는 매장만 화면에서 고른 차로(지금은 한 번에 한 차). ② 한 회사 여러 계정("…(부식)/(홀)/(행사)")을 한 거래처로 묶는 매칭 기억(기존 delivery_route_import_match_memory 사용). 합성 파일로 시험. 실제 파일·기사·호차는 대표가 화면에서.

## CX-M2 · 05 — 지역별 반응 API (5차 그대로)

## T5~T9 (01·03·07 + 여유 방): 기존 기준 병렬, 공용 체크리스트 33절·현황판 자기 줄만.

## 공통
- main 기준, 한 PR = 한 고객 행동, 첫 줄 `Ponytail: 사용함`, 실제 번호·개인정보·대표 파일 커밋 금지, 스위치 기본 OFF, CI 초록이면 Ready, 운영 SQL은 관제탑만(재적용 금지: store_inquiries·cx-f3c·customer-lead-link v1/v2·cx-l2·public-onboarding-latest-version).
