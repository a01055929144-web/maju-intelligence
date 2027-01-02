# ERP-16 홈택스 매출 열 매핑 초안

대표 양식 수령 전 원천 필드 확인용이다. 아래 항목은 내부 의미별로 묶었다. 홈택스의 실제 열 제목·위치·필수 여부·서식은 양식 수령 후 대조한다.

## 원천과 연결 기준

ERP-39의 회사 범위와 조회 월에 속하는 확정 매출(sale, confirmed)을 기준으로 한다. 공급자 정보는 같은 회사의 설정에서 읽는다. 공급받는 자는 전표에 저장한 거래 당시 정보를 사용한다. 품목은 같은 company_id와 document_id로 연결하고 sort_order 순으로 읽는다.

| 의미 | 원천 | 매핑 기준 |
|---|---|---|
| 공급자 상호·사업자번호 | getCompanySettings → name, businessRegistrationNumber | 사업자번호는 앞자리 0을 유지하는 문자열 |
| 공급자 대표자·주소 | ownerName, originAddress | 전표 인쇄 화면과 같은 값 |
| 공급받는 자 상호·사업자번호 | business_documents.partner_name_snapshot, partner_business_number_snapshot | 사업자번호 누락 시 확인 대상 |
| 공급받는 자 대표자·주소 | partner_representative_snapshot, partner_address_snapshot | 누락 시 현재 거래처 정보로 자동 대체하지 않음 |
| 거래일 후보 | document_date | 작성일과 동일하게 쓸지 대표 확인 필요 |
| 과세 공급가액·세액 | taxable_supply_amount, tax_amount | 저장 금액 그대로 사용. 세액 재계산 금지 |
| 면세 공급가액 | exempt_supply_amount | 과세 합산에서 제외하고 계산서 대상으로 분리 |
| 품목명·규격·단위 | business_document_lines.product_name_snapshot, specification_snapshot, unit_snapshot | 양식의 품목 행 수 확인 후 배치 |
| 수량·단가 | quantity, unit_price | 저장 정밀도 유지 |
| 품목 과세 구분·공급가액·세액 | tax_type_snapshot, supply_amount, tax_amount | 혼합 전표는 과세·면세 구분별로 검산 |

## 양식 수령 후 확인할 항목

- 수신 이메일은 별도 확인한다. partner_contact_snapshot은 연락처로만 사용한다.
- 작성일, 발행 구분, 영수·청구, 수정 발행, 월 합산 단위와 품목 초과 처리 기준은 미정이다.
- company_id, customer_id, id, document_number, tax_invoice_locked_at은 내부 대조용이다. 이미 잠긴 전표는 별도로 구분한다.
- 합성 대조 예시로 과세 공급가 10,000원, 세액 1,000원, 면세 3,000원이면 과세 합계 11,000원과 면세 3,000원으로 구분한다. 전표 총액 14,000원을 과세 합계에 넣지 않는다.

근거: lib/business-documents.ts, lib/partner-ledger-tax-summary.ts, app/operations/documents/[id]/print/page.tsx.
