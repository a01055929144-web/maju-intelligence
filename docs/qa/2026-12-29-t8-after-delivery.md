# CX-R6 · 12/29 배송 후 27,230원 한 건의 입금 안내 → 배분 → 미수 실행표

03 ERP · [배송 전 준비표 #2394](2026-12-28-t8-test-order.md)의 동일 테스트 주문만 사용한다. **읽기 전용**이다. 배송·수령은 입금 증빙이 아니다. 이 문서로 실입금 기록, 배분, 취소, 상태 전환 또는 설정 변경을 승인하지 않는다.

## 화면 순서와 중단선

| 순서 | 담당 · 화면에서 읽을 위치 | 확인하고 멈출 조건 |
| --- | --- | --- |
| 1. 배송·수령 | 관제 → 12/29 배송 완료 근거 → [매장 주문 내역](../../components/store-member-views.tsx) → 해당 주문의 전표 | 배송 완료와 같은 매장의 **현행 확정 전표 버전**에 ‘이상 없음 확인됨’이 모두 필요하다. 이전 버전 수령·이의 제기·다른 주문이면 중단한다. 수령 버튼을 대신 누르지 않는다. |
| 2. 입금 안내 | 매장 **주문 내역 → 후결제 현황 → 주문별 결제 상태 → 전표 보기** | 결제 대기·남은 금액 **27,230원**을 배분 전에 직접 관측한다. 주문의 과세 공급가 17,300원 + 세액 1,730원 + 면세 공급가 8,200원 + 배송비 0원과 전표를 대조한다. 월 합계나 신화면의 미결제 요약만 보이면 안내 미확인으로 보류한다. |
| 3. 기배분 확인 | 고객사 **매출처 → 해당 거래처 상세 → 원장(거래원장) → 시작일·종료일 → 조회 → 연결 전표** | 주문 접수일 이전부터 입금 대조일까지 조회한다. 기존 입금·미배분·선입금·취소·미완료 요청을 먼저 확인한다. 전표 일자와 화면 번호를 비공개로 대조하고 **전표 총액 27,230원 · 배분 완료 0원 · 남은 금액 27,230원**을 확인한다. 아래 SELECT를 사전 조건으로 실행한다. |
| 4. 승인 관문 | 대표 전용 별도 절차 · 같은 매출처 원장의 **입출금 날짜 → 입출금 수단 → 입출금 금액 → 연결 전표 → 전표 배분** | 실입금 증빙과 대표의 별도 지시가 모두 있어야 한다. 실제 일자·수단·전액과 같은 전표를 지정할 때만 ‘이번 배분 27,230원 · 배분 후 잔액 0원’이다. **이번 점검은 ‘입금 등록’ 직전에서 종료한다.** 연결 전표 없음·선택 불가·권한 없음·기배분·응답 유실은 중단한다. |
| 5. 사후 대조 | 이미 승인 처리된 기록이 있을 때만 **매출처 원장 재조회 → 입금 행 → 전표 관리의 거래처원장 → 매출처·해당 거래처·기간 → 원장 조회 → 배분 전표 열기** | 처음 고정한 전표와 같은 버전인지 확인한다. 매출 +27,230원, 입금 −27,230원, 배분 +27,230원 각 1건을 아래 사후 조건으로 대조한다. 원장 조회 화면의 독립 ‘입금 등록’은 사용하지 않는다. |
| 6. 미수 | 같은 전표의 잔액 → 매장 주문 내역 새로고침 → 주문별 결제 상태 → 거래처원장 기초·기말 | 배분 전 27,230원 → 전액 배분 후 **전표 미수 0원**과 ‘입금 확인’을 함께 확인한다. 매장에 남은 금액이 숨겨져도 0원으로 추정하지 않는다. 기간 기말 미수는 기초 + 기간의 부호 있는 원장 증감 합계다. 다른 거래가 있으면 전체 미수는 0원이 아닐 수 있다. |

[매장 화면](../../components/store-payment-status-panel.tsx) · [거래처 원장과 연결 전표](../../components/partners/partner-directory.tsx) · [배분 전표 열기](../../components/business-document-workspace.tsx) · [입금과 배분의 연결 계약](../sql-drafts/2026-11-17-CX-69-partner-payments-offset.sql)

## 같은 SELECT로 사전·사후 대조

관제의 승인된 읽기 전용 연결에서 아래 한 문장만 비공개 바인딩한다. 식별자는 화면과 승인된 내부 문맥에서만 연결한다. 같은 금액이나 배송일로 다른 주문을 대신 고르지 않는다. 0행·미조회·조회 오류는 모두 중단한다. 아래 결과는 한 시점의 관측이며 중복 쓰기를 잠그는 기능은 없다.

| 매개변수 | 사전 | 사후 |
| --- | --- | --- |
| `$1…$4` (각 UUID) | 회사·매출처·매장 계정·주문 순서. 12/28 KST 접수, 12/29 배송 | 사전과 동일 |
| `$5` UUID · `$6` 정수 | 해당 주문의 확정 매출전표와 수령한 전표 버전 | 사전 값을 유지한다. 전표 교체·수정 시 중단 |
| `$7` 원 단위 정수 | 화면에서 관측한 **배분 전** 안내액. 미확인이면 `NULL` | 사전 관측값 유지. 사후 0원으로 바꾸지 않는다 |
| `$8…$11` | 모두 `NULL` | 이미 기록된 입금 원장 행(UUID) · 독립 입금 근거 금액(양수 원) · 실제 입금일(KST 날짜) · 수단(`bank`, `cash`, `card`). 하나라도 없으면 완료 보류 |

```sql
WITH target AS (
  SELECT o.id, o.company_id, o.customer_id, o.store_account_id, o.delivery_date, o.status, o.known_total,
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
  SELECT * FROM candidates WHERE linked AND id = $5::uuid AND revision = $6::integer
    AND (SELECT count(*) FROM candidates) = 1
), ledger AS (
  SELECT count(*) AS ledger_count, sum(e.amount) AS sale_won,
         bool_and(e.entry_type = 'sale' AND e.supply_amount = 25500 AND e.tax_amount = 1730) AS sale_ok
  FROM sale d JOIN public.partner_ledger_entries e
    ON e.company_id = d.company_id AND e.source_document_id = d.id
   AND e.partner_type = 'customer' AND e.customer_id = d.customer_id
), allocations AS (
  SELECT count(*) AS allocation_count, coalesce(sum(a.allocated_amount), 0) AS allocated,
         count(*) FILTER (WHERE a.ledger_entry_id = $8::uuid AND a.allocated_amount = 27230
           AND NOT EXISTS (
             SELECT 1 FROM public.business_document_payment_allocations other
             WHERE other.company_id = a.company_id AND other.ledger_entry_id = a.ledger_entry_id
               AND other.document_id <> a.document_id
           )) AS exact_links
  FROM sale d JOIN public.business_document_payment_allocations a
    ON a.company_id = d.company_id AND a.document_id = d.id
), receipts AS (
  SELECT count(*) AS receipt_candidates,
         count(*) FILTER (WHERE e.id = $8::uuid AND e.amount = -27230 AND $9::bigint = 27230
           AND e.entry_date = $10::date AND e.entry_date >= o.delivery_date
           AND e.payment_method = $11::text AND e.payment_method IN ('bank','cash','card')
           AND NOT EXISTS (
             SELECT 1 FROM public.partner_ledger_entries r
             WHERE r.company_id = e.company_id AND r.reverses_entry_id = e.id
           )) AS verified_receipts,
         sum(e.amount) FILTER (WHERE e.id = $8::uuid) AS receipt_won
  FROM target o JOIN public.partner_ledger_entries e
    ON e.company_id = o.company_id AND e.partner_type = 'customer' AND e.customer_id = o.customer_id
   AND e.entry_type = 'receipt'
   AND (e.id = $8::uuid OR (e.entry_date >= date '2026-12-28' AND e.amount = -27230))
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
         p.receipt_candidates, p.verified_receipts, p.receipt_won,
         EXISTS (SELECT 1 FROM public.business_document_receipts b
                 WHERE b.company_id = o.company_id AND b.document_id = d.id
                   AND b.store_account_id = o.store_account_id AND b.revision = d.revision
                   AND b.status = 'confirmed') AS received_current_revision,
         d.total_amount - a.allocated AS unpaid_won
  FROM target o CROSS JOIN lines l LEFT JOIN sale d ON true
  CROSS JOIN ledger g CROSS JOIN allocations a CROSS JOIN receipts p
)
SELECT order_ok, document_count, document_ok, ledger_count, received_current_revision,
       order_won, document_won, sale_won, receipt_candidates, verified_receipts,
       allocation_count, exact_links, allocated, unpaid_won,
       CASE
         WHEN NOT order_ok OR order_status <> 'delivered' THEN '주문·배송 대기'
         WHEN document_count <> 1 OR document_status IS DISTINCT FROM 'confirmed'
           OR document_ok IS NOT TRUE THEN '동일 확정 전표 확인 필요'
         WHEN NOT received_current_revision THEN '현행 전표 수령 확인 필요'
         WHEN ledger_count <> 1 OR sale_ok IS NOT TRUE OR sale_won IS DISTINCT FROM document_won
           THEN '매출 원장 확인 필요'
         WHEN $7::bigint IS DISTINCT FROM document_won THEN '배분 전 안내 확인 필요'
         WHEN allocation_count = 0 AND (receipt_candidates > 0 OR $8::uuid IS NOT NULL
           OR $9::bigint IS NOT NULL OR $10::date IS NOT NULL OR $11::text IS NOT NULL)
           THEN '기존 입금 확인 · 등록 중단'
         WHEN allocation_count = 0 THEN '사전 일치 · 승인 별도'
         WHEN allocation_count = 1 AND exact_links = 1 AND allocated = 27230
           AND receipt_candidates = 1 AND verified_receipts = 1
           AND sale_won + receipt_won = 0 AND unpaid_won = 0 THEN '사후 일치 · 재등록 금지'
         ELSE '기배분·중복·취소 확인 · 재등록 금지'
       END AS result
FROM comparison;
```

## 결과를 읽는 기준

- **0행·오류·미확인**은 보류다. 동일 회사·매출처의 주문 출처와 연결 키를 모두 만족하는 전표가 정확히 한 건이어야 한다. 매장 수령은 해당 매장 계정과 전표의 현재 버전을 대조한다.
- **사전 일치**는 화면 대조까지만 허용한다. 접수일 이후 같은 매출처의 동액 입금과 지정한 입금을 후보로 세므로, 무관한 동액도 자동 연결하지 않는다. 더 이른 선입금이나 다른 금액의 미배분 가능성은 증빙과 원장을 별도 확인한다. 후보 0건은 입금 등록 허가가 아니다.
- **배분이 이미 한 건이라도 있으면 무조건 신규 등록 중단**이다. 분할·부분·중복·취소·다른 전표 배분·응답 유실 시 등록이나 재시도 버튼을 누르지 않는다. 전표 목록에서 사라져도 원장과 연결 근거를 먼저 확인한다.
- **사후 일치**는 지정한 입금 원장 행과 같은 전표의 배분이 직접 연결되고 금액·입금일·수단이 증빙과 일치하며 취소가 없을 때만 인정한다. 전표 미수는 확정액 − 배분액이다. [매장 화면](../../domains/order/store-payment-status.ts)은 초과 배분도 0원으로 표시할 수 있어 SELECT는 음수까지 유지한다. [원장 잔액](../../lib/business-documents.ts)에서는 입금만 차감하고 배분은 다시 빼지 않는다.
- 관제에 단계·판정·건수·동일 전표 잔액 일치 여부만 전달한다. 실제 식별자·연락처·주소·증빙·키·메모를 기록하지 않는다. 합성 통과나 테스트 주문을 실입금 실적으로 집계하지 않는다.
