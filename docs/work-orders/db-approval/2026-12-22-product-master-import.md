# ERP 품목 마스터 SQL 승인 요청

상태: **승인 대기 · 운영 미적용**

- SQL: `docs/sql-drafts/20261222-product-master-import.sql` · 되돌리기 `docs/sql-drafts/20261222-product-master-import.down.sql`
- 시험: `tests/sql/product-master-import.pg17.test.sql` (`Product master import PG17`)
- 기능 플래그: `FEATURE_PRODUCT_MASTER_IMPORT_COMPANY_IDS` (기본 OFF)

## 바뀌는 것

| 대상 | 내용 |
|---|---|
| `product_catalog` | `default_supplier_id`(기본 구매처), `auto_activate`(매입하면 켜기) 열 추가. 기존 값은 그대로 |
| 품목코드 잠금 | 자동 번호(`P-000001`) → ERP 코드 한 번만 허용. ERP 코드는 계속 변경 불가 |
| `purchase_receipt_lines` | 매입 이력이 들어오면 `auto_activate` 상품을 판매중으로 바꾸는 트리거. 반품만 있는 상품과 사람이 숨긴 상품은 제외 |
| `product_master_imports` | 반영 이력과 이전 값(되돌리기용) |
| 함수 | `apply_product_master`, `restore_product_master_import` — 서버만 실행 |

SQL 적용만으로 상품 데이터는 바뀌지 않는다. 대표·관리자가 화면에서 미리보기를 확인하고 저장할 때 바뀐다.

## 적용 순서

1. 승인 → SQL 적용 → 읽기 검증 2. 코드 배포 3. 대표 회사에만 플래그 켜기 4. 화면에서 파일 확인 후 저장 5. 개수 검증

되돌리기: 가장 최근 반영은 `restore_product_master_import`로 되돌린다. 이미 매입했거나 사람이 켠 상품은 지우지 않는다. 구조까지 되돌릴 때는 그다음 down SQL.
