# CX-Q6 · 12/29 배송 테스트 주문의 입금 안내와 전표 대조

[7차 지시서 #2385 · CX-Q6](../dispatch/2026-12-28-r7-codex-next.md) · 03 ERP · T8 준비. 12/28 KST에 접수한 주문 `44a6a64f…` 한 건만 확인한다. **과세 공급가 17,300원 + 부가세 1,730원 + 면세 공급가 8,200원 + 배송비 0원 = 27,230원**이다. 12/22 리허설 주문과 구분한다.

## 확인 순서

1. 관제의 승인된 읽기 전용 연결에서 [첫 주문 확인표 Q4](2026-12-27-first-order-live-check.sql)의 동일 회사·거래처·매장 계정·주문을 사용한다. 같은 날짜나 금액으로 다른 주문을 대신 고르지 않는다.
2. 매장 **후결제 현황 → 주문별 결제 상태**에서 해당 주문의 남은 금액을 읽는다. 월 합계나 다른 전표의 잔액을 쓰지 않는다. [화면 계산](../../domains/order/store-payment-status.ts)은 확정 전에는 주문 합계, 확정 후에는 전표 합계에서 해당 전표의 배분액만 뺀 금액을 안내한다. [화면 표시](../../components/store-payment-status-panel.tsx)와 [조회 범위](../../lib/store/07-store-payment-status.ts)를 따른다.
3. 아래 한 문장에 순서대로 `$1` 회사, `$2` 거래처, `$3` 매장 계정, `$4` 주문을 UUID로 비공개 바인딩한다. `$5`에는 직접 확인한 안내 금액을 원 단위 정수로 전달한다. 화면이 비공개이거나 금액을 못 봤다면 `NULL`로 둔다. 기대 금액을 관측값으로 대신 넣지 않는다. 원문·바인딩 값·화면 캡처를 공유 로그에 남기지 않는다.

```sql
WITH target AS (
  SELECT o.id, o.company_id, o.customer_id, o.status, o.known_total,
         o.taxable_supply, o.tax_amount, o.exempt_supply, o.delivery_fee, o.has_market_price
  FROM public.store_orders o
  JOIN public.store_accounts s ON s.company_id = o.company_id
    AND s.customer_id = o.customer_id AND s.id = o.store_account_id AND s.status = 'active'
  WHERE o.company_id = $1::uuid AND o.customer_id = $2::uuid
    AND o.store_account_id = $3::uuid AND o.id = $4::uuid
    AND left(o.id::text, 8) = '44a6a64f'
    AND o.submitted_at >= timestamptz '2026-12-28 00:00:00+09'
    AND o.submitted_at <  timestamptz '2026-12-29 00:00:00+09'
    AND o.delivery_date = date '2026-12-29'
), lines AS (
  SELECT count(*) AS line_count,
         count(*) FILTER (WHERE l.is_market_price OR l.total_amount IS NULL) AS unpriced,
         sum(l.supply_amount) FILTER (WHERE l.tax_type = 'taxable') AS taxable,
         sum(l.tax_amount) AS vat,
         sum(l.supply_amount) FILTER (WHERE l.tax_type = 'exempt') AS exempt,
         sum(l.total_amount) AS gross
  FROM target o JOIN public.store_order_lines l ON l.company_id = o.company_id AND l.order_id = o.id
), candidates AS (
  SELECT d.id, d.company_id, d.customer_id, d.status, d.taxable_supply_amount,
         d.tax_amount, d.exempt_supply_amount, d.total_amount,
         d.source_id = o.id AND d.source_key = 'order:' || o.id::text AS linked
  FROM target o JOIN public.business_documents d
    ON d.company_id = o.company_id AND d.customer_id = o.customer_id
   AND d.source_type = 'order' AND d.document_type = 'sale'
   AND (d.source_id = o.id OR d.source_key = 'order:' || o.id::text)
), sale AS (
  SELECT * FROM candidates WHERE linked AND (SELECT count(*) FROM candidates) = 1
), ledger AS (
  SELECT count(*) AS ledger_count, sum(e.amount) AS sale_won,
         bool_and(e.entry_type = 'sale' AND e.supply_amount = 25500 AND e.tax_amount = 1730) AS sale_ok
  FROM sale d JOIN public.partner_ledger_entries e
    ON e.company_id = d.company_id AND e.source_document_id = d.id
   AND e.partner_type = 'customer' AND e.customer_id = d.customer_id
), allocations AS (
  SELECT count(*) AS allocation_count, coalesce(sum(a.allocated_amount), 0) AS allocated
  FROM sale d JOIN public.business_document_payment_allocations a
    ON a.company_id = d.company_id AND a.document_id = d.id
), comparison AS (
  SELECT o.status AS order_status, o.known_total AS order_won, l.line_count,
         l.gross + o.delivery_fee AS lines_and_fee_won,
         (l.line_count > 0 AND l.unpriced = 0 AND NOT o.has_market_price AND o.delivery_fee = 0
          AND l.taxable = o.taxable_supply AND l.taxable = 17300
          AND l.vat = o.tax_amount AND l.vat = 1730
          AND l.exempt = o.exempt_supply AND l.exempt = 8200
          AND l.gross + o.delivery_fee = o.known_total AND o.known_total = 27230) IS TRUE AS order_ok,
         (SELECT count(*) FROM candidates) AS document_count,
         d.status AS document_status, d.total_amount AS document_won,
         (d.taxable_supply_amount = l.taxable AND d.tax_amount = l.vat
          AND d.exempt_supply_amount = l.exempt AND d.total_amount = o.known_total) AS document_ok,
         g.ledger_count, g.sale_won, g.sale_ok, a.allocation_count, a.allocated,
         CASE WHEN d.status = 'confirmed' THEN greatest(0, d.total_amount - a.allocated)
              ELSE o.known_total END AS calculated_guide_won
  FROM target o CROSS JOIN lines l LEFT JOIN sale d ON true
  CROSS JOIN ledger g CROSS JOIN allocations a
)
SELECT order_status, order_won, line_count, lines_and_fee_won, order_ok,
       document_count, document_status, document_won, document_ok,
       ledger_count, sale_won, allocation_count, allocated, calculated_guide_won,
       $5::bigint = calculated_guide_won AS guide_matches,
       CASE
         WHEN order_status = 'cancelled' OR NOT order_ok THEN '주문 확인 필요'
         WHEN document_count > 1 OR (document_count = 1 AND document_status IS NULL) THEN '전표 연결 확인 필요'
         WHEN allocation_count > 0 THEN '기존 배분 있음 · 중단'
         WHEN $5::bigint <> calculated_guide_won THEN '안내 불일치'
         WHEN document_count = 0 OR document_status = 'draft' THEN '확정 대기'
         WHEN document_status <> 'confirmed' OR document_ok IS NOT TRUE THEN '전표 확인 필요'
         WHEN order_status NOT IN ('in_delivery', 'delivered') OR ledger_count <> 1
           OR sale_ok IS NOT TRUE OR sale_won IS DISTINCT FROM document_won THEN '출고·원장 확인 필요'
         WHEN $5::bigint IS NULL THEN '안내 확인 대기'
         ELSE '금액 대조 일치'
       END AS result
FROM comparison;
```

## 판정과 인계

- **0행**이면 대상 또는 조회 권한부터 확인한다. 주문 명세와 헤더가 일치해도 확정 전표가 없으면 안내만 대조할 수 있다. 작성 중 전표의 수치는 참고용이다.
- **금액 대조 일치**는 주문 명세·헤더·실제 안내·동일 주문의 확정 매출전표 1건·매출 원장 1건이 27,230원으로 같고 기존 배분이 0건일 때만 나온다. 출고 확정은 [주문 연결 계약](../sql-drafts/2026-11-18-CX-66-order-dispatch.sql), 원장 증가는 [전표 확정 계약](../sql-drafts/erp-phase-1-documents-ledger.sql)을 따른다.
- 배분이 있으면 중단해 관제에 건수와 판정만 전달한다. 전표별 미배분액과 거래처 전체 미수잔액은 구분한다. 배분 0건으로 실제 입금 여부를 판정할 수 없다.
- **T8 준비까지만** 기록한다. 테스트 주문을 실입금 실적으로 세지 않는다. 수납 등록·배분·취소·출고·전표 확정은 이 점검에서 수행하지 않는다. 실제 입금 근거와 대표의 별도 지시가 있어야 실수납 대조로 넘어간다.
