# 2026-12-27 3차 — 운영 켬 → 실제 첫 주문 확인 + 연결 마무리 (Codex 다음 작업)

## 지금 상태 (관제탑, 17:4x)
- 운영 DB 적용(대표 승인 17:27): `store_inquiries`(CX-F2), `finalize_store_signup_v2`(CX-F3c), `link_customer_lead_v1` + 기존 거래처 22곳 전부 리드 연결(CC-F8: 연결 1·새 "기존 거래처" 리드 20·이미 1). 기록 `docs/work-orders/db-approval/2026-12-27-inquiries-signup-lead-customer-link-applied.md`.
- 11/10 가입 매장 1곳 v2 마무리 완료(사업자번호로 연결, "카카오 가입" 기록).
- 대표 회사만 켬: `FEATURE_STORE_INQUIRY_COMPANY_IDS`, `FEATURE_STORE_SIGNUP_LEAD_V2_COMPANY_IDS`, 새 비밀값 `STORE_INQUIRY_RATE_LIMIT_SECRET` → 운영 배포.
- 관제탑 화면: CC-F1 [번호 남기고 연락 받기], CC-F5 가는 길·넣고 옴, CC-F6 리드 "카카오 가입 매장" 칸, 목록 배지 "카카오 가입 · 첫 주문 전/주문 중".

## CX-L1 · Codex 02 — 새 거래처도 자동으로 리드 연결 + 지도표에서 리드 상세 열기
- 거래처가 생기는 **모든 입구**(신규 등록 / 지도 등록 / 업로드·Import / 리드 → 거래처 전환 / 관리자) 저장 성공 뒤 `rpc/link_customer_lead_v1(p_company, p_customer)` 한 번(실패해도 저장은 그대로, 로그만). 입구 목록을 PR 본문에 표로.
- 지도 화면 거래처 표·마커: 연결된 리드가 있으면 [리드 상세]로 기존 `PermitLeadDetailDrawer`를 연다(거래처 상세와 같은 옆 창). 새 화면 만들지 않음.
- Files: 거래처 생성 경로(`lib/store.ts`는 한 번에 한 작업 — 관제탑에 먼저 알림), `components/sales-route-map-workspace.tsx`의 거래처 줄.
- 시험: 입구별 호출 1회·실패 무시, 다른 회사 거래처 호출 안 함.
- **(18:2x 추가 · 대표 결정 "고객사 정보가 다 맞다고 봐야")**: 호출 함수 이름은 **한 곳(상수)** 에 두고, 지금은 `link_customer_lead_v1`로 붙인다. 관제탑이 만든 `link_customer_lead_v2`(**18:4x 운영 적용 완료 → 처음부터 v2로 붙여도 됨**; 거래처 값 우선 — 지도·검색에서 DB에 없는 상호를 등록하면 그 값 그대로 리드로, 기존 리드와 맞으면 거래처 값이 리드 값을 덮고 이전 값은 기록)가 운영에 적용되면 상수만 v2로 바꾼다. 인자는 같다(`p_company, p_customer`).

## CX-L2 · Codex 08 — "연결 확인 필요" 처리 API
- `GET /api/leads/link-reviews`: `lead_actions` `store_signup_review`·`customer_link_review` 중 아직 안 끝난 것 → 후보 리드(상호·주소·상태·좌표)와 가입 매장/거래처 요약. manage_sales, 회사 경계.
- `POST /api/leads/link-reviews {leadId, customerId}`: 고른 리드에 연결(빈 칸만 채움은 v2/v1 규칙 재사용, 새 규칙 금지) + 나머지 후보에 "확인 끝" 기록 + 감사. 이미 다른 거래처면 409.
- 필요하면 SQL 초안(+down+PG17, CI 등록, `01_SCHEMA.md`). 화면은 관제탑 CC-F9.

## CX-L3 · Codex 05 — 반응 숫자 읽기 API
- `GET /api/analytics/drop-funnel?from=YYYY-MM-DD&to=YYYY-MM-DD` → #2331 `buildLeadDropFunnel` 결과(직원·날짜별 넣고 옴 → 문의 → 카카오 가입 → 첫 주문, 직접 가입 따로). 읽기만, manage_sales, 최대 92일, 회사 경계 시험. 화면은 관제탑 CC-F7.

## CX-L4 · Codex 09 — 대표 회사 실제 흐름 확인표 + 담기 모드 요청
- 실제 확인은 대표(카카오 로그인은 사람만). 09는 **확인표**만: ① 단가표 `/c/js` 열기 ② [번호 남기고 연락 받기] 한 번 → 직원 알림·문의 행 ③ 카카오 가입 → 리드 "카카오 가입 · 첫 주문 전" ④ 첫 주문 → "주문 중" ⑤ 반응 숫자에 1씩. 단계마다 볼 화면·DB 읽기 쿼리(읽기만)·실패 시 볼 곳.
- 담기 모드(`FEATURE_PUBLIC_DOCUMENT_SHOPPING_COMPANY_IDS`) 대표 회사 켜기 요청서(390 화면 3장 + 되돌리는 법). 켜기는 관제탑.

## 관제탑(Claude Code) 이번 차수
- **CC-F7** 반응 숫자 화면(L3 API) · **CC-F9** 휴대폰 홈 [문의] 목록([전화]·[연락함]·[끝냄], #2325 API) + "연결 확인 필요" 고르기(L2 API).
- 병합·배포·운영 설정·SQL 적용(승인 문구 받은 뒤)은 관제탑.

## 공통
- 한 PR = 한 고객 행동, 첫 줄 `Ponytail: 사용함`, 실제 번호·개인정보 금지(합성 값), 새 기능은 스위치 기본 OFF.
- 다른 PR 위에 얹지(stack) 말고 `main` 기준으로. CI 전체 초록이면 Ready.
