# CX-164 기사 [배송 완료] 운영 DB 함수 (11/30 밤, 관제탑)

## 왜
- 대표 11/30 22:57 "전부 배포해". 주문→코스(STAGE_D_ORDER_IDS)는 켜져 배포됐지만, 기사 화면 [배송 완료]는 **켤 수 없다**.
- `app/api/routes/delivery-completions` → `application/delivery/complete-order-delivery.ts`가 부르는 `rpc/complete_store_order_delivery_09`와 표 `store_order_delivery_completion_orders_09`가 **운영에 없다**(11/30 22:58 읽기 확인: 함수 0, 표 null). 원래 SQL은 #410(09 Draft)에 있었고 병합·적용 없이 닫혔다. 앱(#414)만 병합됐다.
- 지금 플래그를 켜면 기사가 누를 때마다 500. 그래서 `STAGE_D_ORDER_COMPLETION`은 꺼둔 채 유지.
- 그 사이 대안: 고객사 주문 관리의 수동 배송 완료(N2, 운영 적용 완료)로 완료 처리 가능.

## 담당
Claude Code(주문 핵심 파일 소유). CX-163 화면·API 다음 순서. 바쁘면 Codex 02(배차/배송) — 겹치는 파일은 `docs/sql-drafts/`와 PG17 시험만.

## 할 일
1. #410 head `220b9c1`의 09 완료 SQL을 **현재 운영 스키마 기준**으로 다시 쓴다.
   - 배송지 스냅샷은 R23-b(`store_orders_r23b_stamp_delivery_snapshot`·불변 가드, 운영 적용 완료)를 그대로 쓴다. #410/02 초안의 snapshot 칸·트리거를 다시 만들지 않는다.
   - 상태 전이는 CX-157/N2와 같은 규칙: `received`/`in_delivery` → `delivered`, revision 일치 확인, `store_order_change_events`에 기록(N2의 `manual_delivery_completed`와 구분되는 kind, 예: `driver_delivery_completed`), 같은 `completion_event_id` 재요청은 멱등.
   - 앱이 보내는 인자 그대로: `p_actor_key, p_company, p_completed_at, p_completion_event_id, p_customer_id, p_delivery_date, p_expected_revisions, p_note_id, p_attachment_ids, p_order_ids`. 앱 코드 변경 최소.
   - 권한: security definer + `service_role`만 execute. 회사 경계(company_id) 필수.
2. down SQL, 실제 엔진 PG17 시험(`tests/sql/stage-d-completion-api.pg17.setup.sql` 재사용 가능): 정상 완료 / revision 불일치 거부 / 다른 회사 거부 / 멱등 재요청 / 이미 delivered·cancelled 거부 / 스냅샷 없는 주문 처리.
3. PR 본문에 SQL SHA-256·head·승인 문구 초안. 00방 검토 → 대표 승인 → 관제탑 적용(같은 트랜잭션 audit).
4. 적용 뒤 관제탑이 `FEATURE_STAGE_D_ORDER_COMPLETION_COMPANY_IDS`=대표 회사로 켜고 배포(대표 지시 시).

## 완료 기준
기사 모바일에서 12/1 시험 주문 [배송 완료] → 주문 `delivered` → 매장 주문 내역·고객사 주문 관리에 같은 상태, 서버 오류 0.
