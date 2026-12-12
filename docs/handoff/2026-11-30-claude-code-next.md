# Claude Code 다음 창 넘김 메모 (2026-11-30 밤)

## 열린 PR (내 담당)
| PR | 내용 | 상태 | 다음 |
|---|---|---|---|
| #1540 | R23-b 배송지 스냅샷 SQL(칸·생성 시 기록 트리거·불변 가드·백필·down) | CI 초록, 00방 지적 반영(head `a113745`) | 00방 재검토 → 대표 승인 → 관제탑 적용(스냅샷 → 백필 별도 승인) |
| #1547 | N2 고객사 수동 배송 완료 처리(SQL 초안+API+화면)·N6 문구 | PG17 초록, build 확인 중 | CI 초록이면 관제탑 병합. **SQL 적용 전에는 화면이 503 "준비 중"** |
| #1549 | CX-163 관리자 테스트 주문 삭제 SQL 초안·down·PG17 | PG17 수정본 CI 확인 중 | 초록 → 00방 검토 → 대표 승인. 화면·API는 **미착수** |

병합된 것(이번 창): #1514 U1 · #1516/#1523/#1526 F5 엑셀·인쇄 · #1522 긴급(품목 0개) · #1529 U7 · #1532 X4·X5 · #1538 U8 · #1541 U6. 병합은 관제탑(CI 초록이면), 배포는 대표 지시 때만.

## 워크트리 (동시에 최대 3개, 병합되면 바로 정리)
- `~/wt/snap` = #1540 · `~/wt/n2` = #1549 브랜치(#1547 브랜치 `claude/n2-manual-delivery-complete`는 같은 폴더에서 체크아웃했던 것 — 필요하면 `git worktree add`로 다시) · `~/wt/handoff` = 이 PR.
- **`node_modules`는 `~/wt/snap/node_modules`에 실제 폴더가 있고 나머지는 정션**(`mklink /J`). snap을 지우기 전에 다른 워크트리의 정션을 `rmdir`로 풀고 폴더를 옮길 것(정션을 `rm -rf`하면 원본이 지워진다).
- 이 폴더의 `node_modules`는 오래 설치돼 `web-push`가 없다(로컬 `tsc`에서 그 오류 1건은 무시, CI는 정상). 필요하면 `npm ci`.
- 디스크가 한 번 가득 찼다(11/30 밤). `~/wt` 아래 다른 이름 폴더 45개는 **다른 클론(`~/OneDrive/문서/New project/maju-intelligence`)의 워크트리**라 손대지 않았다 — 정리하려면 그 클론에서 브랜치별 PR 상태 확인 후 대표 허락.

## 남은 순서 (R23 / 야간 점검 / CX-163)
1. **CX-163 화면·API**: MAJU 관리자(어드민 세션)만, 회사 선택, 주문 줄 [테스트 주문 삭제], 여러 건 선택, 확인 창(주문번호·매장·배송일·합계·품목 수 + 사유 필수 + "되돌릴 수 없음"), 고객사 직원·매장 403, 플래그 기본 OFF. 함수는 #1549(`admin_delete_test_store_order_v1`, 함수 없으면 503 "준비 중" 패턴은 #1547 참고).
2. **F4 품목 요청사항**: 빠른 배지(상태 확인 부탁·작은 것·큰 것·대체 가능·대체 불가·급함)+자유 글, 고객사 설정에서 배지 편집, 기존 `line_memo/memo_kind/memo_tags` 사용(DB 변경 없음), 고객사 상세·출고 준비·기사 화면·엑셀(`domains/order/order-export.ts` 열 정의)·인쇄(`order-print.ts`)에 표시. 주문 목록 줄에는 이미 `memo`(line_memo)가 내려온다.
3. **X8 매장 홈 첫 카드**: "내일 배송 주문 n품목 합계 · 마감 n시간 [이어서 담기]" / "아직 주문 없음 [주문하기]".
4. **F3 잔여**: 스테퍼 길게 누르면 빠르게, 고객사 주문 상세 [품목 추가]에도 스테퍼(`components/order-add-lines.tsx`), 표형 수량 칸.
5. **N3 DB 알림 통일**: 매장 앱 주문의 회사 알림 생성 통일 — **#1540 적용 뒤** 후속(알림 생성은 CX-157 합치기에서 `company_notifications.order_id`를 옮기는 부분과 겹침).
- 대표 결정 반영 대기: 기사 모바일 전체 번호·`tel:`은 Codex 08. ERP 양식 호환은 대표가 양식 파일을 주면(열 정의는 `order-export.ts` 한 곳).

## 주의점
- **병합 전 SQL 적용 순서**: 화면이 새 DB 함수를 부르는 PR은 함수가 운영에 없으면 503 "준비 중"으로 막히게 만들었다(#1507·#1547). 대표 회사 플래그(`STORE_ONE_ORDER_PER_DAY`, `STORE_PROFILE_SETTINGS`, `STORE_MOBILE_ORDER_PAGES`)는 켜져 있다.
- **운영 DB는 읽기만**. SQL은 초안+down+실제 엔진 PG17(`store-order-one-per-day-cx157.pg17.test.sql` 안 `\ir` 훅 (8d)~(8g)) → 00방 → 대표 승인 문구 → 관제탑 적용 → 같은 트랜잭션 audit. PR 본문에 SQL SHA-256·head·승인 문구 초안.
- PG17 시험 DB 사정: `admin_audit_logs` 표가 없어 시험마다 합성 표를 만든다. **`business_documents.status`는 함수로만 바뀐다**(UPDATE 불가, 확정 전표 주문은 처음부터 `confirmed`로 INSERT). 시험 DB에 매장 프로필이 없다(필요하면 직접 INSERT: `store_name, origin, terms_version, terms_accepted_at`). 이름이 같은 시험 함수는 `zz_*` 접두어.
- 셸 함정: Bash 도구에서 **긴 heredoc(≈90줄+)·템플릿 리터럴·`\ir`/`\set` 줄은 깨진다**(백슬래시·`$`·백틱 소실). 긴 파일은 Write 도구로, `\ir`가 필요한 줄은 편집 후 반드시 `grep -n "ir ../../docs"`로 확인.
- CI는 PR 단위로만 돈다(브랜치 푸시만으로는 안 돎). main이 움직여 CONFLICTING이면 CI가 안 돌아 `git merge origin/main`. build 잡 e2e는 15~20분. 병합은 `[ "$(git show origin/main:docs/dispatch/board/2026-11-26-R19.md | grep -c '^| 진행 중')" = 0 ] && gh pr merge N --squash` 처럼 조건으로(규칙상 관제탑이 병합).
- 기존 e2e가 문구·요소 수를 정확히 센다: 새 `strong`/`alert` 추가, "과세 · 부가세 포함/별도" 같은 문구 변경은 `storefront-price-direction`·`pricing-spec-flow`·`store-member-journey`를 깬다. 달력은 접혀 있으므로 `tests/e2e/delivery-day.ts`의 `openDeliveryCalendar`를 쓴다.
- 개인정보: 매장 연락처 원문은 주문 목록·엑셀·인쇄에 넣지 않는다(인쇄는 고객사 대표번호). 스냅샷 SQL의 수령 연락처는 주문 행에만 저장.

## 관제탑이 확인해 줄 것 (운영 읽기 대조 요청)
- **CX-163**: `store_orders`를 참조하는 모든 FK(배송 사진·수령 기록·입금 배분·코스 정류장/완료·알림·웹 푸시) 표 이름과 `on delete` 규칙 — 삭제 함수가 알고 지우는 표(줄·이력·멱등 기록·엔진 요청 기록·회사 알림·draft 전표와 줄) 밖에 cascade 되지 않는 표가 있으면 `order_delete_blocked_linked`로 거부되므로, 지워야 하는 표가 더 있는지 확인.
- **#1547(N2)**: `store_order_change_events` kind 제약 이름(`store_order_change_events_kind_check`)과 CX-157b 함수 존재.
- **#1540**: `store_profiles.access_note`·`delivery_contact_phone` 열 형식(관제탑이 이미 대조), 백필 전 대상 건수.

## 12/1 새벽 추가 (Claude Code → Codex 인계, 새 작업 시작 안 함)
- **#1549** CX-163 SQL: 00방 보강(전표 `FOR UPDATE`·삭제 직전 재확인, 시험 ①~⑤) 반영, head `6678702` PG17·build 초록, 본문 해시·승인 문구 갱신 완료 → 00방 재검토 대기.
- **#1557** CX-163 화면·API(`/admin/test-orders`, super_admin, `FEATURE_ADMIN_TEST_ORDER_DELETE_COMPANY_IDS` 기본 OFF, 함수 없으면 503). #1549 기준 브랜치로 쌓음 — #1549 병합 뒤 기준을 main으로 바꿈. CI 미확인.
- **#1558** CX-164 기사 배송 완료 SQL 초안·down·PG17(체인 (8h)): PG17 초록, build 확인 중. 승인 문구는 CI 초록 head로 본문에 추가해야 함. 완료된 주문은 CX-163 삭제가 `blocked_linked`로 거부됨(의도).
- #1549·#1558 모두 `cx157 PG17` 체인 `\ir` 줄이 같은 곳이라 둘째 병합 때 충돌 가능 — 둘 다 남기고 (8g)·(8h) 순서로.
- 워크트리 3개 남음(`~/wt/n2`=#1549, `cx163-ui`=#1557, `cx164`=#1558). 병합되면 정리. `node_modules` 원본은 `~/wt/n2`(나머지는 정션) — n2를 지우기 전에 정션부터 `rmdir`.
- 남은 순서(미착수): F4 요청사항, X8 매장 홈 카드, F3 잔여, N3 알림 통일 — Codex로 넘김.
