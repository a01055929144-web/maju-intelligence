# 2026-12-27 2차 — 넣고 옴 → QR → 문의·첫 주문 (Codex 다음 작업)

1차 분배서: `docs/dispatch/2026-12-27-drop-qr-first-order.md`. 관제탑 쪽 병합 상태: CC-F5 #2321(가는 길·넣고 옴) 운영 배포 완료, CC-F1 #2327([번호 남기고 연락 받기] 화면, 스위치 OFF) 병합.

## 0. 먼저 정할 것 — 출처 코드 모양 (관제탑 판단, 대표 이견 없으면 이대로)
인쇄한 브로셔·단가표의 QR은 **모든 매장에 같은 그림**이다. "넣고 온 정류장 id"(#2323 현재안)는 매장마다 다른 QR을 찍어야 해서 실제로 들어올 일이 거의 없다.
- **기본 출처 = 직원 QR**: `/c/<회사>?src=<직원 코드>`(직원마다 QR 1장, 인쇄 가능). 서버가 직원·QR 열람 날짜만 남긴다.
- **매장 연결 = 서버 짝맞추기**: 문의·가입·첫 주문이 들어오면, 그 직원이 **최근 14일 안에 [넣고 옴]한 매장**(`delivery_route_stops` stop_type=sales·completed → lead) 중 **매장 이름(공백·기호 무시) 또는 휴대폰 끝 4자리**가 맞는 곳에 잇는다. 못 맞추면 "직원 출처만"으로 센다.
- 정류장 id `sourceCode`는 직원이 휴대폰 화면으로 QR을 보여 주거나 링크를 보낸 경우에만 쓰는 **보조 경로**로 남긴다(지금 계약 그대로 유효).

## CX-F4b · Codex 05 — 직원 QR 출처 + 짝맞추기 (#2323 이어서)
- Files: `application/analytics/drop-funnel*`, `lib/pricing/company-sales-link*`, `app/c/**`, `app/s/**`, SQL 초안(출처 칸·이벤트 표).
- 할 일: ① `src`(직원 코드: 회사 안에서만 풀리는 짧은 불투명 값, 직원 id 원문 노출 금지) 검증·보존 ② `matchDropLead(companyId, staffId, {storeName, phoneLast4}, at)` 순수 함수 + 시험(동명이인·14일 경계·다른 회사) ③ 집계 "넣고 옴 n → QR 열람 n → 문의 n → 가입 n → 첫 주문 n"을 직원·날짜별로.
- 같이: `docs/backend/01_SCHEMA.md`는 `node scripts/gen-schema-doc.mjs`로 생성해서 **PR에 포함**(이 파일은 05방이 써도 됨 — 관제 허용). 새 PG17 시험 파일은 CI 목록(`.github/workflows` 의 pg17 단계)에 **등록한 채로** 올린다.
- Do Not Touch: `components/**`(화면은 관제탑), `app/api/public/store-inquiries/**`(08), 주문 접수 경로(09).

## CX-F2b · Codex 08 — 문의 API 마무리 (#2325 이어서)
- ① `storeInquiryEnabled`는 #2327의 `lib/store-inquiry-feature.ts`를 가져다 쓰고 자체 정의를 지운다(기준 한 곳).
- ② PG17 시험 `docs/sql-drafts/2026-12-27-store-inquiries.pg17.test.sql`을 CI 목록에 **남긴 채로** 통과시키고, `01_SCHEMA.md` 생성 갱신을 PR에 포함.
- ③ 직원용 상태 바꾸기 `PATCH /api/public/store-inquiries/:id {status:"contacted"|"closed"}`(manage_sales, 회사 경계, 감사 기록). GET 응답에 `sourceStaffName?`(05 짝맞추기 결과 있으면) 자리만 열어 둔다.
- ④ 화면은 만들지 않는다 — 직원 목록 화면은 관제탑 CC-F6.
- 끝나면 Ready + 본문에 "운영 SQL 승인 요청 문구 초안" 한 줄.

## CX-F3b · Codex 09 — 담기 → 가입 → 첫 주문 (#2324 이어서)
- ① order-intent의 정류장 조회 복사본을 지우고, #2323 병합 뒤 `resolveDropSource`(또는 4b의 직원 출처 검증)를 **가져다 쓴다**(같은 규칙 두 벌 금지). #2323이 아직이면 출처 부분은 빼고 한 줄 수정만 먼저 Ready.
- ② 첫 주문 접수 성공(`app/api/storefront/route.ts`) 때 "이 고객의 첫 유효 주문"이면 `recordDropEvent(..., "first_order", orderId)` 호출 — 05 계약.
- ③ 대표 회사 담기 모드(`FEATURE_PUBLIC_DOCUMENT_SHOPPING_COMPANY_IDS`) 켜기 요청서: 켜면 바뀌는 화면 3장(390) + 되돌리는 법 한 줄.

## 관제탑(Claude Code) 이번 차수 — 겹치지 않게
- **CC-F6** 직원 [문의] 목록 화면(휴대폰 홈 + PC 리드): 새 문의 배지, [전화]·[연락함]·[끝냄], 출처 직원 표시. CX-F2b API만 호출. Files: `components/mobile-*`, 새 `components/store-inquiry-*`, 메뉴 한 줄.
- **CC-F7** 직원 휴대폰 [내 QR]: 직원 코드 QR 크게 보기·저장(인쇄용) — CX-F4b 계약 나오면.
- 병합·배포·운영 SQL 적용(승인 문구 받은 뒤)은 관제탑.

## 공통
- 한 PR = 한 고객 행동, 첫 줄 `Ponytail: 사용함`, 실제 번호·개인정보 금지(합성 값), 스위치 기본 OFF.
- Draft로 두면 관제탑이 병합 못 한다(GraphQL 막힘) — **CI 전체 초록이면 Ready로** 바꿔 둔다.
