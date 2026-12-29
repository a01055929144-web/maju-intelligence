# R23-b — [P0] 주문 → 코스 → 기사 연결의 막힘: 배송지 스냅샷 미적용 (2026-11-30 20:15)

## 관제탑 확인

- 확인 주문을 코스·기사 화면에 올리는 코드(`application/route/today-route-order-projection.ts`, #1534 U3·#1517 기사 화면)는 `store_orders.delivery_customer_name_snapshot`·`delivery_address_snapshot`·`delivery_address_detail_snapshot`·`delivery_loading_position_snapshot`을 읽는다.
- **운영 DB에 이 칸이 하나도 없다**(11/30 20:12 읽기 확인). 설계는 11/08 `docs/sql-drafts/20261108-stage-d-delivery-snapshot-02.*` + `docs/work-orders/db-approval/store-order-delivery-snapshot-02.md` — **미승인·미적용**.
- 이 경로는 플래그 `STAGE_D_ORDER_IDS`(운영 미설정)로 꺼져 있어 지금은 깨지지 않지만, **켜면 조회 실패, 안 켜면 확인 주문이 코스·기사 화면에 영원히 안 올라감.** → R22 2-1·2-2·U3 운영 완료 불가.
- 11/08 결정(유지): 기존 주문 자동 backfill 금지, 거래처 주소 변경 시 주문 스냅샷 불변, 스냅샷 없는 주문은 자동 배차 금지.

## 작업

| 순서 | 담당 | 할 것 |
|---|---|---|
| 1 | **Claude Code** (주문 핵심 함수 소유) | 11/08 초안을 **CX-157 적용 후 구조 기준으로 새로 정리**: ① 칸 추가(+ `delivery_recipient_phone_snapshot`) ② CX-157 래퍼의 새 주문·합치기·수정·고객사 추가(CX-157b) 경로가 **같은 트랜잭션에서** 스냅샷 기록 — 출처는 `normalized_customers.delivery_base_address/delivery_address_detail`, `store_profiles.access_note/delivery_contact_phone`, 거래처명 ③ 합치기 때 기존 스냅샷 유지(최초 주문 기준) vs 최신으로 갱신 중 하나를 PR에 제안 ④ 이미 있는 **미래 배송일 열린 주문(submitted/received)만** 한 번 채우는 별도 SQL(대표 승인 대상, 지난 주문은 건드리지 않음) ⑤ down + 실제 엔진 PG17 |
| 2 | Codex 00 | 독립 검토(스냅샷 기록 누락 경로·민감정보(연락처) 권한·down) |
| 3 | 관제탑 | 운영 읽기 대조 → 대표 승인 문구 → 적용 → `FEATURE_STAGE_D_ORDER_IDS_COMPANY_IDS`(대표 회사) 켜기 → 배포 → 12/1 같은 실주문으로 주문→코스→기사→완료 확인 |
| 병행 | Codex 03·08 | #1534·#1517은 플래그 꺼진 상태로 병합 유지. 스냅샷 적용 전엔 "주소 확인 필요" 목록이 맞게 보이는지만 시험 |

연락처 스냅샷은 기사 화면(당일 배정)에서만 원문, 나머지는 기존 규칙(끝 4자리/비표시).
