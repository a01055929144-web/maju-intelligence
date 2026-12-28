# CX-Q6 · CX-R6 · 12/29 배송 테스트 주문의 입금 안내 → 전표 배분 → 미수 대조

[7차 지시서 #2385 · CX-Q6](../dispatch/2026-12-28-r7-codex-next.md) · 03 ERP · T8 준비. 12/28 KST에 접수한 주문 `44a6a64f…` 한 건만 확인한다. **과세 공급가 17,300원 + 부가세 1,730원 + 면세 공급가 8,200원 + 배송비 0원 = 27,230원**이다. 12/22 리허설 주문과 구분한다.

## 배송 전후 화면 순서

1. **대상 고정** — [첫 주문 확인표 Q4](2026-12-27-first-order-live-check.sql)와 동일한 회사·거래처·매장 계정·주문을 쓴다. 12/29 배송 완료와 매장의 같은 확정 전표 최신 버전 수령 확인이 필요하다. 수령 확인은 실입금 근거가 아니다.
2. **안내** — 매장 **후결제 현황 → 주문별 결제 상태**에서 배분 전 남은 금액을 직접 읽는다. 확정 전은 주문 합계, 확정 후는 해당 전표 합계에서 배분액을 뺀 금액이다. 월 합계로 대체하지 않는다. [안내 계산](../../domains/order/store-payment-status.ts) · [화면](../../components/store-payment-status-panel.tsx)
3. **배분 전** — 고객사 **매출처 → 해당 거래처 → 원장(거래원장)** 에서 시작일을 주문 접수일 이전까지 넓혀 기존 입금·취소·미배분·미완료 요청부터 확인한다. **연결 전표**에서 해당 매출전표의 총액 27,230원·배분 완료 0원·남은 금액 27,230원을 대조한다. 전표 없음·기능 비활성·금액 불일치·기존 수납 의심 시 중단한다. 같은 금액만으로 대상을 정하지 않는다. [화면 계약](../../components/partners/partner-directory.tsx) · [배분 조회](../../lib/partner-payment-allocations.ts)
4. **별도 승인 관문** — 이번 점검은 읽기만 한다. 실입금 증빙과 대표 지시가 모두 있을 때만 대표가 실제 입금일·수단·금액과 **동일 전표**를 지정해 한 번 등록하는 절차다. 입금과 배분은 [한 요청](../sql-drafts/2026-11-17-CX-69-partner-payments-offset.sql)에서 함께 처리된다. 연결 전표 없음·새 요청 재등록은 금지한다. 응답이 불명확하면 재조회하고 기존 요청과 대사할 때까지 중단한다.
5. **기존 배분 대조** — 등록된 경우에만 같은 조회를 다시 읽는다. 매출 원장 +27,230원·입금 원장 −27,230원·전표 배분 +27,230원 각 1건, 해당 전표 미수 0원, 매장 **입금 확인**을 대조한다. 입금은 미수를 줄이고 배분은 그 입금을 전표에 연결한다. 원장 금액에서 배분을 다시 차감하지 않는다. [원장 계산](../../lib/business-documents.ts)에서 거래처 전체 미수는 기초잔액과 기간 내 모든 증감의 합이다. 다른 거래가 있으면 전체 미수가 남을 수 있다.

## 읽기 전용 대조 SELECT

관제의 승인된 읽기 전용 연결에서 매개변수로만 전달한다. 원문·전체 식별자·요청 키·계좌·명세·화면 캡처를 출력하거나 공유 기록에 남기지 않는다.

- `$1` 회사, `$2` 거래처, `$3` 매장 계정, `$4` 주문은 비공개 UUID다. `$5`는 배분 **전** 직접 확인한 안내 금액(원)이다. 관측 근거가 없으면 `NULL`이다. 사후 화면의 0원이나 기대값으로 채우지 않는다.
- `$6` 기존 수납 원장 행 식별자(UUID), `$7` 독립 입금 근거의 금액(원), `$8` 입금일(KST 날짜), `$9` 수단(`bank`·`cash`·`card`)은 사후 대조용이다. 사전에는 네 값 모두 `NULL`이다. 근거 없는 값을 만들어 넣지 않는다.

```sql
WITH target AS (
  SELECT o.id, o.company_id, o.customer_id, o.store_account_id, o.status, o.known_total,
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
  SELECT d.id, d.company_id, d.customer_id, d.status, d.revision, d.taxable_supply_amount,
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
  SELECT count(*) AS allocation_count, coalesce(sum(a.allocated_amount), 0) AS allocated,
         count(*) FILTER (WHERE a.ledger_entry_id = $6::uuid AND a.allocated_amount = 27230
           AND NOT EXISTS (
             SELECT 1 FROM public.business_document_payment_allocations other
             WHERE other.company_id = a.company_id AND other.ledger_entry_id = a.ledger_entry_id
               AND other.document_id <> a.document_id
           )) AS exact_links
  FROM sale d JOIN public.business_document_payment_allocations a
    ON a.company_id = d.company_id AND a.document_id = d.id
), receipts AS (
  SELECT count(*) AS receipt_candidates,
         count(*) FILTER (WHERE e.id = $6::uuid AND e.amount = -27230 AND $7::bigint = 27230
           AND e.entry_date = $8::date AND e.payment_method = $9::text
           AND NOT EXISTS (
             SELECT 1 FROM public.partner_ledger_entries r
             WHERE r.company_id = e.company_id AND r.reverses_entry_id = e.id
           )) AS verified_receipts
  FROM target o JOIN public.partner_ledger_entries e
    ON e.company_id = o.company_id AND e.partner_type = 'customer' AND e.customer_id = o.customer_id
   AND e.entry_type = 'receipt'
   AND (e.id = $6::uuid OR (e.entry_date >= date '2026-12-28' AND e.amount = -27230))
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
         g.ledger_count, g.sale_won, g.sale_ok, a.allocation_count, a.allocated, a.exact_links,
         p.receipt_candidates, p.verified_receipts,
         EXISTS (SELECT 1 FROM public.business_document_receipts b
                 WHERE b.company_id = o.company_id AND b.document_id = d.id
                   AND b.store_account_id = o.store_account_id AND b.revision = d.revision
                   AND b.status = 'confirmed') AS received_current_revision,
         CASE WHEN d.status = 'confirmed' THEN d.total_amount - a.allocated END AS unpaid_won,
         CASE WHEN d.status = 'confirmed' THEN d.total_amount ELSE o.known_total END AS before_allocation_won
  FROM target o CROSS JOIN lines l LEFT JOIN sale d ON true
  CROSS JOIN ledger g CROSS JOIN allocations a CROSS JOIN receipts p
)
SELECT order_status, order_won, line_count, lines_and_fee_won, order_ok,
       document_count, document_status, document_won, document_ok, received_current_revision,
       ledger_count, sale_won, allocation_count, allocated, unpaid_won,
       receipt_candidates, verified_receipts, exact_links, before_allocation_won,
       $5::bigint = before_allocation_won AS guide_matches,
       CASE
         WHEN order_status = 'cancelled' OR NOT order_ok THEN '주문 확인 필요'
         WHEN document_count > 1 OR (document_count = 1 AND document_status IS NULL) THEN '전표 연결 확인 필요'
         WHEN allocation_count > 0 AND (allocation_count <> 1 OR allocated <> 27230 OR exact_links <> 1
           OR receipt_candidates <> 1 OR verified_receipts <> 1) THEN '기배분 확인 · 재등록 금지'
         WHEN allocation_count = 0 AND (receipt_candidates > 0 OR $6::uuid IS NOT NULL)
           THEN '기존 입금 확인 · 재등록 금지'
         WHEN $5::bigint <> before_allocation_won THEN '안내 불일치'
         WHEN document_count = 0 OR document_status = 'draft' THEN '확정 대기'
         WHEN document_status <> 'confirmed' OR document_ok IS NOT TRUE THEN '전표 확인 필요'
         WHEN order_status NOT IN ('in_delivery', 'delivered') OR ledger_count <> 1
           OR sale_ok IS NOT TRUE OR sale_won IS DISTINCT FROM document_won THEN '출고·원장 확인 필요'
         WHEN $5::bigint IS NULL THEN '안내 확인 대기'
         WHEN order_status <> 'delivered' OR NOT received_current_revision THEN '배송·수령 대기'
         WHEN allocation_count = 1 AND unpaid_won = 0 THEN '전액 배분 일치 · 재등록 금지'
         ELSE '배분 전 대조 일치 · 실입금 별도 확인'
       END AS result
FROM comparison;
```

## 판정과 인계

- 0행이면 대상·접근 범위를 다시 확인한다. 확정 전표가 없으면 안내만 대조한다. [출고 계약](../sql-drafts/2026-11-18-CX-66-order-dispatch.sql)과 [전표 확정 계약](../sql-drafts/erp-phase-1-documents-ledger.sql)에 따라 회사·거래처·주문 출처와 연결 키가 모두 일치하는 전표 한 건과 해당 매출 원장 한 건만 인정한다.
- `receipt_candidates`는 같은 회사·매출처에서 접수일 이후 같은 금액의 입금 및 지정한 입금 행을 한 번씩 센다. 동액의 다른 거래도 포함될 수 있어 자동 연결하지 않는다. 과거 선입금·미배분·응답 유실은 원장과 실제 근거로 별도 확인한다. 후보 0건은 새 입금 등록 허가가 아니다.
- 기배분·부분 배분·다른 전표와 분할·취소·중복 의심·초과 배분은 추가 처리 없이 대조한다. 미수를 음수까지 그대로 계산해 초과를 숨기지 않는다. 배분 전에는 **27,230원 미수**, 전액 일치 후에는 **0원**이다. 기존 배분이 있으면 판정과 관계없이 재등록하지 않는다.
- 관제 보고는 단계·일치 여부·건수·차단만 남긴다. 테스트 주문은 실입금 실적에 포함하지 않는다. 실수납·배분·취소·상태 변경·기능 활성화는 이 문서의 실행 범위 밖이다.
