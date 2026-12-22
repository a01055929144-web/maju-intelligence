# ERP 품목 마스터 SQL 운영 적용 기록

상태: **운영 적용 완료 (2026-12-22 21:2x KST)** · 원문 SHA-256 `2685e692b02475cf0ac111940a0de987b6641fb0c7f1ea4f706b6799e2bbcd0d`

- 승인: 대표 21:20 "SQL(20261222-product-master-import.sql)을 적용 품목 코드 맞추기 기능 켜" → 첫 실행은 Supabase 확인 시간 초과로 미적용 → 21:24 "다시 적용"
- 적용: Claude Code. 원문(begin/commit 포함)을 1회 실행. Supabase migration 기록은 만들지 않았다.
- 읽기 검증: 상품 950개·매입 이력 6,736행 그대로, 상품 코드·상태·매입가·기준일 해시 적용 전후 일치, 새 열에 값이 들어간 상품 0개, 반영 이력 0건, RLS 켜짐, anon·authenticated 표·함수 권한 없음, 트리거 4개 켜짐.
- 기능 플래그: `FEATURE_PRODUCT_MASTER_IMPORT_COMPANY_IDS`에 제이에스리테일만 등록(Production). 다음 배포부터 적용.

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

## 화면 저장 결과 (2026-12-22 22:29 KST, 대표가 화면에서 저장)

- 코드·구매처 반영 914개, 숨김 등록 1,259개, 반영 이력 1건.
- 읽기 검증: ERP 코드 2,173개가 모두 마스터 파일에 있고 중복 없음. 기본 구매처 불일치 0. 자동 연결 885개의 코드가 사전 계산과 모두 일치. 판매중 상품 935개와 매입 이력 6,736행 그대로.
- 판매중 22개는 아직 자동 번호(P-)다.
