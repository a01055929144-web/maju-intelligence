# ERP-35 · 발주 저장 계약

[R18 발주 명세](2026-12-30-r18-cutoff-purchasing-tax.md) / [초안](../sql-drafts/20261230-erp-35-purchase-orders.sql) / [down](../sql-drafts/20261230-erp-35-purchase-orders.down.sql) / [합성 시험](../../tests/sql/erp-35-purchase-orders.pg17.test.sql)

관제탑 검토용 초안. 자동 마이그레이션에 넣지 않는다. 적용 승인과 RPC 준비 전에는 ERP-36 기능을 기본 OFF로 두고 데이터 요청과 발송을 생략한다. 이 PR은 화면·발송·입고·전표·재고·거래처 원장을 변경하지 않는다.

## ERP-36 저장과 목록

서버에서 회사와 담당자를 세션으로 정하고 매입 관리 권한을 확인한 뒤 service_role 전용 `public.save_purchase_order`를 부른다. 브라우저에 서비스 키를 전달하지 않는다. 매입처별로 각각 주문 ID와 출처 키를 고정한다.

```json
{
  "p_company_id": "10000000-0000-4000-8000-000000000001",
  "p_order_id": "40000000-0000-4000-8000-000000000001",
  "p_expected_revision": 0,
  "p_action": "confirm",
  "p_header": {
    "supplierId": "20000000-0000-4000-8000-000000000001",
    "orderDate": "2026-12-30",
    "expectedReceiptDate": "2026-12-31",
    "sourceType": "purchase_sheet",
    "sourceKey": "synthetic:sheet:1",
    "memo": "합성 예시"
  },
  "p_lines": [{"supplierProductId":"30000000-0000-4000-8000-000000000001","quantity":1.125,"unitPrice":125.25,"unit":"kg"}],
  "p_actor_name": "합성 담당자"
}
```

응답 예시 `{"orderId":"40000000-0000-4000-8000-000000000001","status":"ordered","revision":1,"lineCount":1}`.

- 사입표는 `purchase_sheet`, 매입처 발주서는 `supplier_order`. 회사·매입처·출처 종류·출처 키가 같으면 두 번째 발주를 차단한다. 취소 후 새 발주는 새 키를 사용한다.
- 신규 revision 0, 저장 `save` → 작성 `draft`, 확정 `confirm` → 발주 `ordered`. 신규에서 직접 확정할 수 있다. 작성 중에는 응답 revision으로 전체 줄을 다시 보낸다. 수량은 양수 소수 3자리, 단가는 0 이상 소수 2자리, 단위 필수. 줄은 한 발주당 1~5,000개이며 배열 순서가 line_no다. 여러 파일 행이 같은 상품인 경우 별도 줄을 유지한다.
- 취소 `cancel`은 현재 revision, 빈 머리글 `{}`와 빈 줄 `[]`을 사용한다. 입고 전 작성·발주만 취소할 수 있다. 확정 후 수량·단가 덮어쓰기는 막는다.
- 응답이 유실되면 같은 ID·revision·동일 내용으로 재요청한다. 직전 요청과 같으면 저장된 결과를 반환한다. `purchase_order_stale`은 최신 자료를 다시 열고, `purchase_order_locked`는 확정 이후 수정 중단, `purchase_order_invalid_line`은 매입처·상품·수량·단가·단위를 확인한다. 화면에서는 문제 줄의 원본 번호를 보여 주고 정상 줄은 별도 확인해 저장한다.
- 목록은 `purchase_orders`를 회사로 제한하고 order_date desc, id desc로 읽는다. 상세는 같은 회사 및 purchase_order_id로 `purchase_order_lines`를 line_no 순으로 읽는다. 차후 ERP-37은 확정된 줄 ID를 사용한다. 임시 저장 중 줄 ID는 교체된다.

## ERP-37 경계와 검토 항목

입고 RPC는 같은 회사의 발주 머리글을 먼저 잠그고, 입고 누계 received_quantity와 상태 partially_received 또는 received를 한 트랜잭션 안에서 갱신한다. 확정 발주 줄을 기준으로 별도 전표 출처 키를 사용한다. ERP-35에서는 입고 상태를 저장 요청으로 지정할 수 없다.

기존 초안 order-and-purchasing-foundation.sql에 동명 머리글이 있어 실제 동명 테이블이 있으면 적용을 중단하도록 했다. 기존 supplier_products에 회사·매입처·상품 복합 참조용 고유 인덱스 1개를 추가한다. 적용 검토 시 잠금 비용을 확인한다. down은 데이터가 한 건이라도 있으면 중단한다.

검증용 새 PostgreSQL 17 클러스터에서만 cluster_name=erp35_synthetic, DB erp35_fixture로 지정해 빈 DB에 psql -X -v ON_ERROR_STOP=1 -f tests/sql/erp-35-purchase-orders.pg17.test.sql을 실행한다. 합성 부모 테이블과 권한 역할을 만들며 테스트 종료 시 두 신규 테이블과 전용 인덱스·함수를 제거한다. 기존 DB에는 실행하지 않는다.
